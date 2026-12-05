import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { changeOf, previousRange } from '../lib/compare'
import { monthRange, somText, todayIn } from '../lib/time'
import { signedSom } from '../earnings/earnings'
import { Loading } from '../layout/Loading'
import { AllDoctorsNetLine } from './DoctorNetLine'

type Owed = Schemas['NetMonthOwed']

/** «Ещё 20 000 сом» / «✓ получено» / «аренда с 10-го» — строка врача в «Аренде от врачей». */
function owedText(d: Owed): { text: string; tone: string } {
  if (d.rentWaiting && d.dueSom <= 0) return { text: `аренда с ${d.rentDay}-го`, tone: 'hint' }
  if (d.dueSom <= 0) return { text: 'ничего не должен', tone: 'hint' }
  if (d.receivedSom >= d.dueSom) return { text: '✓ получено', tone: 'tone-ok' }
  return { text: `ещё ${somText(d.dueSom - d.receivedSom)}`, tone: 'tone-wait' }
}

/**
 * «Деньги клиники» в «Касса → Расходы» — руководителю клиники, где врачи работают независимо (2026-12-06). Оплаты пациентов
 * — деньги врачей, поэтому главные числа — деньги самой клиники: доход (аренда и доли от врачей по условиям «Зарплаты»,
 * сколько получено), её расходы (без врача и не поделённое между врачами), её склад (списанное без врача и потери) и прибыль
 * клиники. Материалы со склада клиники на приёмы врачей — расход врачей (в их «Чистыми»), здесь — справочной строкой. Деньги
 * врачей — строкой «Все врачи вместе» (сумма строк «Итога месяца по врачам», как у одного врача): видны, но не спорят с прибылью. Всё считает сервер (GET /api/finance/clinic-profit),
 * то же определение — в «Отчёте за месяц» и сводке в бот.
 */
export function ClinicProfitCard({ month, title, purchasedSom }: { month: string; title: string; purchasedSom?: number }) {
  const range = monthRange(month)
  const current = month === todayIn().slice(0, 7)
  const before = previousRange('month', current ? { from: range.from, to: todayIn() } : range)
  const q = useQuery({
    queryKey: ['clinic-profit', range.from, range.to],
    queryFn: () => unwrap(api.GET('/api/finance/clinic-profit', { params: { query: range } })),
  })
  const was = useQuery({
    queryKey: ['clinic-profit', before.from, before.to],
    queryFn: () => unwrap(api.GET('/api/finance/clinic-profit', { params: { query: { from: before.from, to: before.to } } })),
  })
  if (q.isPending) return <section className="card-block"><h2>Деньги клиники за {title}</h2><Loading /></section>
  if (q.error) return <section className="card-block"><h2>Деньги клиники за {title}</h2><p className="error">{q.error.message}</p></section>
  const c = q.data
  const stock = c.materialsSom + c.lossesSom
  const owed = (c.doctors ?? []).filter((d) => d.dueSom !== 0 || d.receivedSom > 0 || d.rentWaiting)
  const change = was.data ? changeOf(c.profitSom, was.data.profitSom) : null
  return (
    <section className="card-block clinic-profit" aria-label="Деньги клиники">
      <h2>Деньги клиники за {title}</h2>
      <div className="methods profit" aria-label="Прибыль клиники за месяц">
        <div>Доход клиники: аренда и доли от врачей<b>{somText(c.incomeSom)}</b>
          <span className="hint small">получено {somText(c.receivedSom)}{c.notReceivedSom > 0 && <> · <span className="tone-wait">ещё не получено {somText(c.notReceivedSom)}</span></>}</span></div>
        <div>Расходы клиники<b>−{somText(c.expensesSom)}</b>
          <span className="hint small">без врача{c.sharedSom > 0 ? `, в т.ч. не поделено между врачами ${somText(c.sharedSom)}` : ''}</span></div>
        <div>Склад клиники<b>≈ −{somText(stock)}</b>
          <span className="hint small">списано без врача{c.lossesSom > 0 ? ` и потери ${somText(c.lossesSom)}` : ''}</span></div>
        <div className={c.profitSom < 0 ? 'tone-bad' : 'tone-ok'}>Прибыль клиники<b>{signedSom(c.profitSom)}</b></div>
      </div>
      {change && was.data && (
        <p className="compare" aria-label="Сравнение прибыли клиники">
          Прибыль клиники <b className={`tone-${change.tone}`}>{change.text}</b> {current ? before.label : 'к прошлому месяцу'}
          <span className="hint"> · было: доход {somText(was.data.incomeSom)}, прибыль {signedSom(was.data.profitSom)}</span>
        </p>
      )}
      {owed.length > 0 && (
        <table className="table" aria-label="Аренда от врачей">
          <thead><tr><th>Врач</th><th className="r">Должен клинике</th><th className="r">Получено</th><th className="r"><span className="sr-only">Осталось</span></th></tr></thead>
          <tbody>
            {owed.map((d) => {
              const o = owedText(d)
              return (
                <tr key={d.doctorId}>
                  <td>{d.doctor}</td>
                  <td className="r nowrap num">{signedSom(d.dueSom)}</td>
                  <td className="r nowrap num">{somText(d.receivedSom)}</td>
                  <td className={`r nowrap small ${o.tone}`}>{o.text}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <AllDoctorsNetLine month={month} />
      {c.doctorsMaterialsSom > 0 && (
        <p className="hint small" aria-label="Материалы врачей со склада клиники">
          Материалы врачей со склада клиники: ≈ {somText(c.doctorsMaterialsSom)} (за счёт врачей) — уже в их «Чистыми», в прибыль
          клиники не входят.
        </p>
      )}
      <p className="hint small" aria-label="У врачей, справочно">
        Деньги врачей — справочно, это не деньги клиники. Получили аренду — отметьте «Касса → Зарплата → Получено от врача».
        {purchasedSom != null && ` Закуплено на склад клиники: ${somText(purchasedSom)} — справочно, склад считаем по списанию.`}
      </p>
    </section>
  )
}
