import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { saveCsv } from '../lib/csv'
import { somText } from '../lib/time'
import { materialsWord, signedSom } from '../earnings/earnings'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { AsDoctorLink } from '../earnings/AsDoctorLink'

type Row = Schemas['NetMonthRow']

/** Как врач работает: сам (аренда кресла или «врачи работают независимо») или за клинику. */
function modeText(r: Row): string {
  if (!r.selfEmployed) return 'работает за клинику'
  return r.rentSom > 0 ? 'работает сам (аренда)' : 'работает сам'
}

/** «Зарплата / аренда»: врачу за клинику — его оклад + процент, частному — аренда кресла. */
const payOf = (r: Row) => (r.selfEmployed ? r.rentSom : r.earnedSom)

const dash = (v?: number | null) => (v == null ? '—' : signedSom(v))

/**
 * «Итог месяца по врачам» в «Касса → Расходы» — только тому, кто видит деньги всей клиники (сервер
 * отвечает 403 остальным). Каждый врач — по своим условиям: частному — «врачу чистыми», клинике от него
 * аренда; врачу за клинику — «клинике остаётся» после зарплаты, материалов и техника. Ниже —
 * сверка с «Прибылью»: итог по врачам − общие расходы ± склад ± выплаты = прибыль; в клинике «врачи работают независимо» —
 * с «Прибылью клиники»: клинике от врачей − расходы клиники − склад клиники. Считает сервер
 * (GET /api/finance/net-month).
 */
export function NetMonthTable({ month }: { month: string }) {
  const q = useQuery({
    queryKey: ['net-month', 'clinic', month],
    queryFn: () => unwrap(api.GET('/api/finance/net-month', { params: { query: { month } } })),
  })
  if (q.isPending) return <section className="card-block"><h2>Итог месяца по врачам</h2><Loading /></section>
  if (q.error) return <section className="card-block"><h2>Итог месяца по врачам</h2><p className="error">{q.error.message}</p></section>
  const d = q.data
  const rows = d.rows ?? []
  const anySelf = rows.some((r) => r.selfEmployed)
  // «Итого»: зарплаты врачей за клинику и аренды частных — сумма по строкам, а не одно поле итога
  const pay = (r: Row) => (r.doctorId == null ? rows.reduce((s, x) => s + payOf(x), 0) : payOf(r))
  // «Врачи работают независимо»: сверка — в деньгах клиники (сервер): клинике от врачей − её расходы − её склад
  const own = d.clinic != null
  // «С долей общих расходов» — оценка для обычной клиники (сколько врач за клинику приносит после общих расходов). В независимой
  // клинике общие расходы с ключом — уже доли врачей в их «Чистыми», остальные — расходы клиники: колонку не показываем
  const anyShared = !own && d.total?.clinicAfterSharedSom != null && d.generalExpensesSom !== 0
  const csv = () => saveCsv(`итог-месяца-${month}`, [
    ['Врач', 'Как работает', 'Выручка', 'Зарплата / аренда', 'Материалы по списанию', 'Потери', 'Расходы врача', 'Доля общих (независимо)', 'Врачу чистыми', 'Клинике остаётся', ...(own ? [] : ['С долей общих расходов'])],
    ...[...rows, ...(d.total ? [d.total] : [])].map((r) => [r.doctor ?? '', r.doctorId == null ? '' : modeText(r), r.revenueSom, pay(r),
      r.materialsSom, r.lossesSom, r.expensesSom, r.sharedExpensesSom, r.doctorNetSom ?? '', r.clinicSom, ...(own ? [] : [r.clinicAfterSharedSom ?? ''])]),
    [],
    ['Общие расходы клиники', '', '', '', '', '', '', -d.generalExpensesSom],
    [own ? 'Склад клиники (списано без врача и потери; материалы на приёмы врачей — в их строках)' : 'Склад вне строк врачей за клинику (материалы частных врачей, потери общего склада)', '', '', '', '', '', '', d.supplySom],
    ['Закуплено на склад (справочно)', '', '', '', '', '', '', d.purchasedSom],
    ['Расходы частных врачей в «Расходах»', '', '', '', '', '', '', -d.selfEmployedExpensesSom],
    ['Врачам: начислено − выплачено', '', '', '', '', '', '', d.payoutsSom],
    ...(d.otherSom ? [['Прочее', '', '', '', '', '', '', d.otherSom]] : []),
    ['Прибыль клиники', '', '', '', '', '', '', d.profitSom],
  ])
  // Аренда кресла в условиях «Зарплаты» и доля общего расхода «Аренда» — одна аренда дважды (сервер, rentTwice)
  const twice = rows.filter((r) => r.rentTwice)
  const supply = d.supplySom
  const doctorsMaterials = d.clinic?.doctorsMaterialsSom ?? 0
  const payouts = d.payoutsSom
  return (
    <section className="card-block net-month" aria-label="Итог месяца по врачам">
      <div className="block-head">
        <h2>Итог месяца по врачам</h2>
        {rows.length > 0 && <button type="button" className="btn ghost small" onClick={csv}>CSV</button>}
      </div>
      {twice.length > 0 && (
        <p className="tone-bad" role="alert">
          ⚠️ Аренда учтена дважды: в условиях врача и в общих расходах — уберите одно ({twice.map((r) => r.doctor).join(', ')}).
          Суммы ниже посчитаны с обеими.
        </p>
      )}
      {rows.length === 0 ? <EmptyState compact title="Врачей в этом месяце нет" /> : (
        <div className="table-scroll">
          <table className="table" aria-label="Итог месяца по врачам">
            <thead><tr>
              <th>Врач</th>
              <th className="r">Выручка</th>
              <th className="r">Зарплата / аренда</th>
              <th className="r">Материалы ≈</th>
              <th className="r">Расходы врача</th>
              {anySelf && <th className="r">Врачу чистыми</th>}
              <th className="r">Клинике остаётся</th>
              {anyShared && <th className="r">С долей общих расходов</th>}
            </tr></thead>
            <tbody>
              {[...rows, ...(d.total ? [d.total] : [])].map((r) => {
                const total = r.doctorId == null
                return (
                  <tr key={r.doctorId ?? 'total'} className={total ? 'strong' : undefined}>
                    <td>{r.doctor}{!total && <div className="hint small">{modeText(r)}{r.rentTwice && <span className="tone-bad"> · аренда учтена дважды</span>}</div>}
                      {!total && r.doctorId != null && <AsDoctorLink doctorId={r.doctorId} />}</td>
                    <td className="r nowrap num">{somText(r.revenueSom)}</td>
                    <td className="r nowrap num">{total ? '' : `${r.selfEmployed ? 'аренда' : 'зарплата'} `}{somText(pay(r))}</td>
                    <td className="r nowrap num">
                      {somText(r.materialsSom)}
                      {r.lossesSom > 0 && <div className="hint small">потери {somText(r.lossesSom)}</div>}
                      {r.unpricedMaterials > 0 && <div className="hint small tone-wait">без цены: {r.unpricedMaterials}</div>}
                    </td>
                    <td className="r nowrap num">{somText(r.expensesSom)}</td>
                    {anySelf && <td className="r nowrap num">{dash(r.doctorNetSom)}</td>}
                    <td className={`r nowrap num strong${r.clinicSom < 0 ? ' tone-bad' : ''}`}>{signedSom(r.clinicSom)}</td>
                    {anyShared && <td className={`r nowrap num${(r.clinicAfterSharedSom ?? 0) < 0 ? ' tone-bad' : ''}`}>{dash(r.clinicAfterSharedSom)}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <dl className="net-lines" aria-label="Сверка с прибылью">
        <div><dt>Клинике от врачей</dt><dd className="num">{signedSom(d.total?.clinicSom ?? 0)}</dd></div>
        <div><dt>{own ? 'Расходы клиники (без врача; доли врачей в общих — их)' : 'Общие расходы клиники (без врача)'}</dt><dd className="num">−{somText(d.generalExpensesSom)}</dd></div>
        {supply !== 0 && (
          <div><dt>{own ? 'Склад клиники' : 'Склад вне строк врачей за клинику'}
            <span className="hint small">{own ? ` (списано без врача ≈ ${somText(d.usedSom)}${d.lossesSom > 0 ? `, потери ≈ ${somText(d.lossesSom)}` : ''}; на приёмы врачей и личные склады — их)`
              : ` (списано всего ≈ ${somText(d.usedSom)}${d.lossesSom > 0 ? `, потери ≈ ${somText(d.lossesSom)}` : ''}, из них в строках врачей за клинику ≈ ${somText(d.clinicMaterialsSom)})`}</span></dt>
          <dd className="num">{signedSom(supply)}</dd></div>
        )}
        {own && doctorsMaterials > 0 && (
          <div className="hint small" aria-label="Материалы врачей со склада клиники"><dt>Материалы врачей со склада клиники: ≈ {somText(doctorsMaterials)} (за счёт врачей, уже в «Материалах» их строк)</dt><dd className="num">справочно</dd></div>
        )}
        {d.selfEmployedExpensesSom > 0 && (
          <div><dt>Расходы частных врачей, записанные в «Расходы»</dt><dd className="num">−{somText(d.selfEmployedExpensesSom)}</dd></div>
        )}
        {payouts !== 0 && (
          <div><dt>Врачам: {payouts > 0 ? 'начислено больше, чем выплачено' : 'выплачено больше, чем начислено'}
            <span className="hint small"> (начислено {signedSom(d.accruedSom)}, выплачено {somText(d.paidSom)}
              {d.rentReceivedSom > 0 ? `, получено от врачей ${somText(d.rentReceivedSom)}` : ''})</span></dt>
          <dd className="num">{signedSom(payouts)}</dd></div>
        )}
        {d.otherSom !== 0 && <div><dt>Прочее</dt><dd className="num">{signedSom(d.otherSom)}</dd></div>}
        <div className="net-total"><dt>Прибыль клиники</dt>
          <dd className={`num strong ${d.profitSom < 0 ? 'tone-bad' : 'tone-ok'}`} aria-label="Прибыль клиники по врачам">{signedSom(d.profitSom)}</dd></div>
      </dl>
      <p className="hint small">
        Материалы — списанное на приёмах по средней цене покупки (оценка), так же и в прибыли; закуплено на склад за месяц —
        {' '}{somText(d.purchasedSom)}, справочно. Зарплата — начисленная за месяц по условиям «Зарплаты», в прибыли — выплаты
        по дате. {anyShared && 'Доля общих расходов: записанные с ключом деления (по креслам, поровну…) — по ключу, остальные — оценкой по выручке.'}
        {(d.total?.unpricedMaterials ?? 0) > 0 && ` У ${materialsWord(d.total?.unpricedMaterials ?? 0)} не указана цена — впишите сумму поставки в «Склад → Материалы», иначе расход не посчитать.`}
      </p>
    </section>
  )
}
