import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { MoneyTermsHint } from '../help/MoneyTermsHint'
import { somText } from '../lib/time'
import { materialsWord, monthName, positions, seesEarningsOf, signedSom, useMySalary } from './earnings'

type Me = Schemas['BookingViewsMe']

/**
 * «Чистыми за месяц» в «Мой заработок» — только у частного врача (аренда кресла или «врачи работают
 * независимо»): выручка за приёмы − аренда − материалы по списанию − потери − мои расходы по статьям −
 * доля общих расходов. Врачу за клинику сервер отдаёт row: null — блока нет, маржа клиники не его деньги.
 * Считает сервер (GET /api/me/net-month); «Мои закупки» — справочно. doctorId — руководитель смотрит врача
 * («Заработок врачей»): тот же ответ сервера (?doctorId=), что видит сам врач.
 */
export function NetMonthBlock({ me, doctorId }: { me: Me; doctorId?: number | null }) {
  const whose = doctorId ?? me.doctorId
  const other = whose != null && whose !== me.doctorId
  const q = useQuery({
    queryKey: other ? ['net-month', 'doctor', whose] : ['net-month', 'me'],
    queryFn: () => unwrap(api.GET('/api/me/net-month', { params: { query: other ? { doctorId: whose } : {} } })),
    enabled: seesEarningsOf(me, whose),
    staleTime: 60_000,
  })
  // Аренда суммой с днём оплаты, а день ещё впереди: в «Чистыми» её пока нет — строкой «будет с 10 декабря»
  const salary = useMySalary(me, q.data?.month ?? '', Boolean(q.data?.row), whose)
  const r = q.data?.row
  if (!r) return null
  const minus = (som: number) => (som > 0 ? `−${somText(som)}` : somText(0))
  const revenue = r.revenueSom
  const earned = r.earnedSom
  const net = r.doctorNetSom ?? 0
  const unpriced = r.unpricedMaterials
  const expenses = q.data?.expenses ?? []
  const purchased = q.data?.purchasedSom ?? 0
  return (
    <section className="card-block net-month" aria-label="Чистыми за месяц">
      <h2>Чистыми за {monthName(q.data?.month)} <MoneyTermsHint only={['Выручка', 'Чистыми', 'Расходы', 'Заработок']} /></h2>
      {/* Аренда кресла в условиях «Зарплаты» и доля общего расхода «Аренда» — суммы не меняем, только предупреждаем */}
      {r.rentTwice && (
        <p className="tone-bad" role="alert">
          ⚠️ Аренда учтена дважды: в условиях врача и в общих расходах — уберите одно. Ниже вычтены обе.
        </p>
      )}
      <dl className="net-lines">
        <div><dt>Выручка за приёмы месяца</dt><dd className="num">{somText(revenue)}</dd></div>
        {earned !== revenue && <div><dt>Клинике по условиям (процент)</dt><dd className="num">{signedSom(earned - revenue)}</dd></div>}
        {r.rentSom > 0 && <div><dt>Аренда кресла</dt><dd className="num">−{somText(r.rentSom)}</dd></div>}
        {r.rentSom === 0 && salary?.rentWaiting && !!salary.rentFixedSom && !!salary.rentDay && (
          <div aria-label="Аренда позже"><dt>Аренда кресла <span className="hint small">· с {salary.rentDay}-го числа, ещё не вычтена</span></dt>
            <dd className="num hint">−{somText(salary.rentFixedSom)}</dd></div>
        )}
        <div><dt>Материалы по списанию ≈{unpriced > 0 && <span className="hint small tone-wait"> · без цены: {unpriced} {positions(unpriced)}</span>}</dt>
          <dd className="num">{minus(r.materialsSom)}</dd></div>
        {r.lossesSom > 0 && <div><dt>Потери и пересчёт ≈</dt><dd className="num">−{somText(r.lossesSom)}</dd></div>}
        <div><dt>Мои расходы</dt><dd className="num">{minus(r.expensesSom)}</dd></div>
        {expenses.map((x) => (
          <div key={x.category} className="net-sub"><dt>{x.category}</dt><dd className="num hint">−{somText(x.amountSom)}</dd></div>
        ))}
        {r.sharedExpensesSom > 0 && <div><dt>Доля общих расходов</dt><dd className="num">−{somText(r.sharedExpensesSom)}</dd></div>}
        <div className="net-total"><dt>Чистыми</dt>
          <dd className={`num strong${net < 0 ? ' tone-bad' : ''}`} aria-label="Чистыми">{signedSom(net)}</dd></div>
      </dl>
      <p className="hint small">
        С 1-го числа по сегодня. Чистыми — то, что остаётся вам после аренды и всех расходов. Выручка — оплаты за ваши приёмы этого месяца (по дню приёма). Материалы — списанное на ваших приёмах по средней
        цене покупки (оценка); мои расходы — ваши записи «＋ Мой расход» (они же в «Расходах»); доля общих расходов — аренда кабинета и другие общие
        расходы клиники, разделённые между врачами (список — «Касса» → «Расходы»).
        {unpriced > 0 && ` У ${materialsWord(unpriced)} не указана цена — впишите сумму поставки в «Склад → Материалы», иначе расход не посчитать.`}
        {purchased > 0 && ` Закуплено на ваш склад за месяц: ${somText(purchased)} — справочно, в «Чистыми» материалы по списанию.`}
      </p>
    </section>
  )
}
