import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { ask } from '../lib/confirm'
import { useCallback, useState } from 'react'

import { changeOf, previousRange } from '../lib/compare'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SortTh } from '../layout/SortTh'
import { useSort } from '../lib/useSort'
import { PaymentsTable } from './PaymentsTable'
import { monthRange, shortDate, somText, todayIn } from '../lib/time'
import { MonthPicker } from '../layout/MonthPicker'
import { HeadTools } from '../layout/PageHead'
import { Select } from '../layout/Select'
import { NetMonthTable } from './NetMonthTable'
import { ClinicProfitCard } from './ClinicProfit'
import { DoctorNetLine } from './DoctorNetLine'
import { rentHint } from './rentHint'
import { ExpenseForm } from './ExpenseForm'
import { SharedExpenses } from './SharedExpenses'
import { canShareExpenses } from '../lib/roles'
import { positions } from '../earnings/earnings'
import { Donut } from '../lib/Donut'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { rowOpen } from '../lib/rowClick'
import { usePatientSearch } from '../patients/patientSearch'

type Me = Schemas['BookingViewsMe']
type Expense = Schemas['ExpensesExpense']
type ExpenseKey = 'when' | 'category' | 'sum'

function monthTitle(month: string): string {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00Z`)).replace(' г.', '')
}

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

const scope = (doctorId: number | null) => (doctorId == null ? {} : { doctorId })


/**
 * Прибыль клиники: выручка + аренда кресла, полученная от врачей, − материалы по списанию (по средней цене
 * покупки) − потери и пересчёт − расходы. Закупки склада — справочно: деньги ушли, а материал ещё на полке.
 */
const profitOf = (s: Schemas['SpendingView']) => (s.revenueSom ?? 0) + (s.rentSom ?? 0) - s.usedSom - (s.lossesSom ?? 0) - (s.expensesSom ?? 0)

/**
 * «Расходы»: аренда, зарплаты, техник, свои статьи — за месяц, по статьям; добавить и удалить. Общие
 * расходы с ключом деления — отдельным блоком с долями врачей (кому можно — canShareExpenses).
 * Админу (видит всю клинику) — «прибыль»: выручка за приёмы плюс аренда кресла от врачей минус материалы
 * по списанию, потери и расходы; закупки склада — справочно. Аренда частного врача обычно уже вычтена из его выплаты («Зарплата» меньше);
 * отдельно она приходит, только когда врач должен клинике и принёс разницу.
 * <p>
 * Клиника «врачи работают независимо» (2026-12-06): оплаты пациентов — деньги врачей, поэтому руководителю первой картой —
 * «Деньги клиники» (ClinicProfitCard: доход от врачей, расходы и склад клиники, прибыль клиники), а «Итого» ниже — просто
 * все записанные расходы, клиники и врачей. Выбран один врач — взгляд с его стороны: его «Чистыми» (DoctorNetLine).
 */
export function ExpensesTab({ me, doctorId, seesAll }: { me: Me; doctorId: number | null; seesAll: boolean }) {
  const client = useQueryClient()
  const [month, setMonth] = useState(todayIn().slice(0, 7))
  const range = monthRange(month)
  const list = useQuery({
    queryKey: ['expenses', month, doctorId],
    queryFn: () => unwrap(api.GET('/api/expenses', { params: { query: { ...range, ...scope(doctorId) } } })),
  })
  // Аренда кресла выбранного врача — из его строки «Зарплаты» (тот же запрос, что у вкладки): руководителю — любой
  // врач, врачу — только он сам; остальным сервер отвечает 403, и подсказки просто нет
  const salaryVisible = doctorId != null && (seesAll || doctorId === me.doctorId)
  const salaries = useQuery({
    queryKey: ['salaries', month],
    queryFn: () => unwrap(api.GET('/api/salaries', { params: { query: { month } } })),
    enabled: salaryVisible,
    retry: false,
  })
  const rent = salaryVisible ? rentHint(salaries.data?.find((r) => r.doctorId === doctorId), Boolean(me.clinic?.independentDoctors), !seesAll && doctorId === me.doctorId) : null
  const independent = Boolean(me.clinic?.independentDoctors)
  // Руководитель независимой клиники смотрит на всю клинику — деньги самой клиники вместо «прибыли всех врачей вместе»
  const clinicView = independent && seesAll && doctorId == null
  const spending = useQuery({
    queryKey: ['spending', month],
    queryFn: () => unwrap(api.GET('/api/supplies/spending', { params: { query: range } })),
    enabled: seesAll && doctorId == null,
  })
  // Сравнение прибыли: текущий месяц — с теми же числами прошлого, прошедший — с прошлым целиком
  const current = month === todayIn().slice(0, 7)
  const before = previousRange('month', current ? { from: range.from, to: todayIn() } : range)
  const spendingBefore = useQuery({
    queryKey: ['spending', 'before', before.from, before.to],
    queryFn: () => unwrap(api.GET('/api/supplies/spending', { params: { query: { from: before.from, to: before.to } } })),
    enabled: seesAll && doctorId == null && !independent,
  })
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['expenses'] })
    void client.invalidateQueries({ queryKey: ['spending'] })
  }
  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/expenses/{id}', { params: { path: { id } } })),
    onSuccess: refresh,
  })
  const [category, setCategory] = useState('')
  // Ошиблись суммой или статьёй — «✎»: форма исправления под строкой
  const [editing, setEditing] = useState<number | null>(null)
  const expenseValue = useCallback((x: Expense, key: ExpenseKey) => ({ when: x.spentOn, category: x.category, sum: x.amountSom })[key], [])
  // Общие расходы с долями — своим блоком ниже; в общем списке — личные и расходы клиники без ключа
  const sharedShown = canShareExpenses(me)
  const own = (list.data ?? []).filter((x) => !(sharedShown && x.splitKey))
  const visible = own.filter((x) => !category || x.category === category)
  const { sorted, sort, toggle } = useSort<Expense, ExpenseKey>(visible, expenseValue, { key: 'when', desc: true })
  const total = (list.data ?? []).reduce((s, x) => s + x.amountSom, 0)
  const byCategory = Object.entries((list.data ?? []).reduce<Record<string, number>>((acc, x) => ({ ...acc, [x.category ?? '—']: (acc[x.category ?? '—'] ?? 0) + x.amountSom }), {}))
    .sort((a, b) => b[1] - a[1])
  const sp = spending.data
  const profit = sp && !independent ? profitOf(sp) : null
  const clinicTotal = (list.data ?? []).filter((x) => x.doctorId == null && !x.splitKey).reduce((s, x) => s + x.amountSom, 0)

  return (
    <>
      <HeadTools>
        <MonthPicker label="Месяц" value={month} max={todayIn().slice(0, 7)} onChange={setMonth} />
      </HeadTools>
      {clinicView && <ClinicProfitCard month={month} title={monthTitle(month)} purchasedSom={sp?.purchasedSom} />}
      <section className="card-block" aria-label={`Расходы · ${monthTitle(month)}`}>
        <h2>{clinicView ? `Все записанные расходы за ${monthTitle(month)}` : `Итого за ${monthTitle(month)}`}</h2>
        <p className="total" aria-label="Расходы за месяц">{somText(total)}</p>
        {clinicView && (
          <p className="hint small" aria-label="Чьи расходы">Клиники и врачей вместе: расходы клиники без врача — {somText(clinicTotal)}, остальное — врачей и
            общие с долями. В прибыль клиники выше входят только её.</p>
        )}
        {rent && <p className="hint small" role="note" aria-label="Аренда кресла">{rent}</p>}
        {independent && seesAll && doctorId != null && <DoctorNetLine month={month} doctorId={doctorId} />}
        {/* Структура расходов месяца — бублик: целое (итог месяца) на статьи с одного взгляда. До 6
            статей — каждая своим цветом, больше — мелкие в «Другое» (их список — в подсказке строки
            и в фильтре «Статья расходов» ниже). Нажатие на статью — фильтр списка, ещё раз — все. */}
        {byCategory.length > 0 && (
          <div className="expense-chart">
            <Donut parts={byCategory.map(([name, value]) => ({ key: name, name, value }))} label="Расходы по статьям" format={somText}
              center={somText(total)} caption="итог месяца" picked={category || undefined} onPick={(c) => setCategory(category === c ? '' : c)} />
            {byCategory.length > 1 && <p className="hint small">{category ? `В списке — только «${category}». Нажмите ещё раз — все статьи.` : 'Нажмите статью — в списке останется только она.'}</p>}
          </div>
        )}
        {profit != null && sp && (
          <>
            <div className="methods profit" aria-label="Прибыль за месяц">
              <div>Выручка за приёмы месяца<b>{somText(sp.revenueSom ?? 0)}</b></div>
              {(sp.rentSom ?? 0) > 0 && <div>Аренда от врачей<b>{somText(sp.rentSom ?? 0)}</b></div>}
              <div>Материалы по списанию<b>≈ {somText(sp.usedSom)}</b></div>
              {(sp.lossesSom ?? 0) > 0 && <div>Потери и пересчёт<b>≈ {somText(sp.lossesSom)}</b></div>}
              <div>Расходы<b>{somText(sp.expensesSom ?? 0)}</b></div>
              <div className={profit < 0 ? 'tone-bad' : 'tone-ok'}>Прибыль<b>{somText(profit)}</b></div>
            </div>
            <p className="hint small" aria-label="Закуплено на склад">
              Закуплено на склад за месяц: {somText(sp.purchasedSom)} — справочно, в прибыль не входит: материалы считаем по
              списанию (по средней цене покупки). Выручка — оплаты за приёмы этого месяца, а не касса.
            </p>
            {sp.unpricedUsed > 0 && <p className="tone-wait small">Без цены: {sp.unpricedUsed} {positions(sp.unpricedUsed)} — их не посчитали, укажите сумму поставки на «Складе».</p>}
          </>
        )}
        {profit != null && spendingBefore.data && (() => {
          const b = spendingBefore.data
          const was = profitOf(b)
          const c = changeOf(profit, was)
          return (
            <p className="compare" aria-label="Сравнение прибыли">
              Прибыль <b className={`tone-${c.tone}`}>{c.text}</b> {current ? before.label : 'к прошлому месяцу'}
              <span className="hint"> · было: выручка {somText(b.revenueSom ?? 0)}, прибыль {somText(was)}</span>
            </p>
          )
        })()}
        {clinicView && (sp?.unpricedUsed ?? 0) > 0 && <p className="tone-wait small">Без цены: {sp!.unpricedUsed} {positions(sp!.unpricedUsed)} — их не посчитали, укажите сумму поставки на «Складе».</p>}
        {(sp?.unpricedDeliveries ?? 0) > 0 && <p className="tone-wait small">Поставок без суммы: {sp!.unpricedDeliveries} — средняя цена материалов может быть неточной.</p>}
      </section>

      {seesAll && doctorId == null && <NetMonthTable month={month} />}

      <section className="card-block">
        <h2>Добавить расход</h2>
        <ExpenseForm me={me} doctorId={doctorId} patientPick={(value, onChange) => <PatientPick value={value} onChange={onChange} />} />
      </section>

      {sharedShown && <SharedExpenses month={month} me={me} />}

      {/* Расходов за месяц нет — пустое состояние на фоне страницы, без пустой карточки */}
      {list.isSuccess && !own.length ? <EmptyState fill title={`Расходов за ${monthTitle(month)} нет`} /> : (
      <section className="card-block">
        {byCategory.length > 1 && (
          <div className="filters">
            <Select aria-label="Статья расходов" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Все статьи</option>
              {byCategory.map(([c]) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
        )}
        {list.isPending ? <Loading /> : own.length ? (
          <table className="table" aria-label="Расходы">
            <thead><tr>
              <SortTh k="when" title="Дата" sort={sort} onSort={toggle} desc />
              <SortTh k="category" title="Статья" sort={sort} onSort={toggle} />
              <th>Комментарий</th>{seesAll && (me.doctors?.length ?? 0) > 1 && <th>Врач</th>}
              <SortTh k="sum" title="Сумма" sort={sort} onSort={toggle} desc right /><th />
            </tr></thead>
            <tbody>
              {sorted.map((x) => (
                <tr key={x.id} {...rowOpen(() => setEditing(x.id), editing === x.id && 'active')}>
                  <td className="nowrap">{x.spentOn ? shortDate(`${x.spentOn}T12:00:00Z`) : ''}</td>
                  <td>{x.category}</td>
                  <td className="hint">{[x.comment, x.patient ? `пациент: ${x.patient}` : null].filter(Boolean).join(' · ') || '—'}</td>
                  {seesAll && (me.doctors?.length ?? 0) > 1 && <td>{x.doctor ?? 'клиника'}</td>}
                  <td className="r nowrap num strong">{somText(x.amountSom)}</td>
                  <td className="r nowrap">
                    <button type="button" className="btn small ghost" aria-label={`Исправить расход: ${x.category} ${x.amountSom}`}
                      onClick={() => setEditing(editing === x.id ? null : x.id)}>✎</button>
                    <button type="button" className="btn small ghost" aria-label={`Удалить расход: ${x.category} ${x.amountSom}`}
                      disabled={remove.isPending} onClick={() => void ask('Удалить расход?').then((ok) => ok && remove.mutate(x.id))}>✕</button></td>
                </tr>
              )).flatMap((row, i) => {
                const x = sorted[i]!
                return editing === x.id ? [row, (
                  <tr key={`edit-${x.id}`}><td colSpan={seesAll && (me.doctors?.length ?? 0) > 1 ? 6 : 5}>
                    <ExpenseEdit expense={x} onDone={() => setEditing(null)} />
                  </td></tr>
                )] : [row]
              })}
            </tbody>
          </table>
        ) : null}
        {remove.error && <p className="error">{errorText(remove.error)}</p>}
      </section>
      )}
    </>
  )
}

/**
 * «Приёмы за месяц» (до 2026-12-06 вкладка называлась «Отчёт» и путалась с «Отчётом за месяц»; адрес прежний —
 * #/cash/report): все приёмы с оплатой и долгами — таблицей; «Отправить через бот» — файл придёт в Telegram (как в
 * приложении), удобно переслать бухгалтеру.
 */
export function ReportTab({ doctorId, doctors, onOpen, active }: {
  doctorId: number | null
  /** Врачи клиники — цвет и фото в выборе врача таблицы */
  doctors?: Schemas['DoctorView'][]
  onOpen?: (id: number) => void
  active?: number | null
}) {
  const [month, setMonth] = useState(todayIn().slice(0, 7))
  const rows = useQuery({
    queryKey: ['report', month, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/report', { params: { query: { month, ...scope(doctorId) } } })),
  })
  const send = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/report', { body: { month, ...scope(doctorId) } })),
  })
  const range = monthRange(month)
  const sums = useQuery({
    queryKey: ['revenue', range.from, range.to, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { ...range, ...scope(doctorId) } } })),
  })
  return (
    <>
      <HeadTools>
        <MonthPicker label="Месяц" value={month} max={todayIn().slice(0, 7)} onChange={setMonth} />
        <button type="button" className="btn" disabled={send.isPending} onClick={() => send.mutate()}>Отправить через бот</button>
      </HeadTools>
      {sums.data && (
        <div className="card-block money-pair" aria-label="Итоги месяца">
          <p className="money-cell"><span>Касса: <b className="num">{somText(sums.data.cash?.totalSom ?? 0)}</b></span>
            <span className="hint small">деньги, полученные за месяц (по дню оплаты)</span></p>
          <p className="money-cell"><span>Выручка: <b className="num">{somText(sums.data.totalSom)}</b></span>
            <span className="hint small">оплачено за состоявшиеся приёмы месяца (по дню приёма) — сумма строк таблицы</span></p>
        </div>
      )}
      {send.isSuccess && <p className="tone-ok" role="status">Приёмы за месяц отправлены в Telegram</p>}
      {send.error && <p className="error" role="alert">{errorText(send.error)}</p>}
      {rows.error && <p className="error">{rows.error.message}</p>}
      {rows.data?.length ? <section className="card-block"><PaymentsTable rows={rows.data} doctors={doctors} label="Приёмы за месяц" withStatus onOpen={onOpen} active={active} days={monthRange(month)} /></section>
        : rows.isSuccess ? <EmptyState fill title={`Приёмов за ${monthTitle(month)} нет`} /> : null}
    </>
  )
}

/** Пациент расхода — необязательно: найти по имени или номеру, выбрать; «✕» — без пациента. */
function PatientPick({ value, onChange }: { value: { id: number; fullName: string } | null; onChange: (p: { id: number; fullName: string } | null) => void }) {
  const [query, setQuery] = useState('')
  const { found } = usePatientSearch(query, !value)
  if (value) {
    return (
      <span className="chip picked-patient">Пациент: {value.fullName}
        <button type="button" className="link" aria-label="Без пациента" onClick={() => onChange(null)}>✕</button></span>
    )
  }
  return (
    <div className="patient-pick">
      <input type="search" aria-label="Пациент — необязательно" placeholder="Пациент — необязательно" value={query} onChange={(e) => setQuery(e.target.value)} />
      {found.data && found.data.length > 0 && (
        <ul className="found">
          {found.data.slice(0, 6).map((p) => (
            <li key={p.id}><button type="button" onClick={() => { onChange({ id: p.id, fullName: p.fullName }); setQuery('') }}>{p.fullName}</button></li>
          ))}
        </ul>
      )}
    </div>
  )
}
