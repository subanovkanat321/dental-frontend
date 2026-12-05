import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { ask } from '../lib/confirm'
import { useCallback, useState } from 'react'

import { changeOf, previousRange } from '../lib/compare'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SortTh } from '../layout/SortTh'
import { useSort } from '../lib/useSort'
import { PaymentsTable } from './PaymentsTable'
import { monthRange, shortDate, somText, todayIn, weekLabel } from '../lib/time'
import { MonthPicker } from '../layout/MonthPicker'
import { HeadTools } from '../layout/PageHead'
import { Select } from '../layout/Select'
import { NetMonthTable } from './NetMonthTable'
import { rentHint } from './rentHint'
import { ExpenseForm } from './ExpenseForm'
import { SharedExpenses } from './SharedExpenses'
import { canShareExpenses } from '../lib/roles'
import { positions } from '../earnings/earnings'
import { Donut } from '../lib/Donut'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { rowOpen } from '../lib/rowClick'
import { subHref } from '../lib/sub'
import { AskForRatings } from '../patients/RatingsTab'
import { averageText } from '../patients/ratings'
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
  const rent = salaryVisible ? rentHint(salaries.data?.find((r) => r.doctorId === doctorId), Boolean(me.clinic?.independentDoctors)) : null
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
    enabled: seesAll && doctorId == null,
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
  const profit = sp ? profitOf(sp) : null

  return (
    <>
      <HeadTools>
        <MonthPicker label="Месяц" value={month} max={todayIn().slice(0, 7)} onChange={setMonth} />
      </HeadTools>
      <section className="card-block" aria-label={`Расходы · ${monthTitle(month)}`}>
        <h2>Итого за {monthTitle(month)}</h2>
        <p className="total" aria-label="Расходы за месяц">{somText(total)}</p>
        {rent && <p className="hint small" role="note" aria-label="Аренда кресла">{rent}</p>}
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
 * «Статистика»: неявки по неделям (ради этого проект: стало ли их меньше) и оценки пациентов за 90 дней.
 */
export function StatsTab({ doctorId }: { doctorId: number | null }) {
  const stats = useQuery({
    queryKey: ['stats', doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/stats', { params: { query: { weeks: 8, ...scope(doctorId) } } })),
  })
  const ratings = useQuery({
    queryKey: ['ratings', doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/ratings', { params: { query: { days: 90, ...scope(doctorId) } } })),
  })
  const weeks = stats.data ?? []
  // Среднее неявок — по прошедшим неделям, где были приёмы (текущая ещё идёт)
  const past = weeks.slice(1).filter((w) => w.booked > 0)
  const average = past.length ? past.reduce((s, w) => s + w.noShow, 0) / past.length : null
  const unmarked = weeks.reduce((s, w) => s + w.unmarked, 0)
  const r = ratings.data
  const max = Math.max(1, ...(r?.byStars ?? []))

  return (
    <>
      <section className="card-block">
        <h2>Неявки по неделям</h2>
        {stats.error && <p className="error">{stats.error.message}</p>}
        <p className="total" aria-label="Неявок в неделю">{average == null ? '—' : String(Math.round(average * 10) / 10).replace('.', ',')}
          <span className="hint small"> неявок в неделю в среднем</span></p>
        {unmarked > 0 && <p className="tone-wait">Не отмечено «явка / неявка»: {unmarked} — без отметок неявки не посчитать.</p>}
        {weeks.length > 0 && (
          <table className="table" aria-label="Неявки по неделям">
            <thead><tr><th>Неделя</th><th className="r">Приёмов</th><th className="r">Состоялось</th><th className="r">Неявки</th><th className="r">Отменено</th><th className="r">Напомнили</th></tr></thead>
            <tbody>
              {weeks.map((w, i) => (
                <tr key={w.weekStart}>
                  <td className="nowrap">{w.weekStart ? weekLabel(w.weekStart) : ''}{i === 0 && <span className="hint"> · эта неделя</span>}</td>
                  <td className="r num">{w.booked}</td>
                  <td className="r num">{w.done}</td>
                  <td className={`r num${w.noShow ? ' tone-bad strong' : ''}`}>{w.noShow}</td>
                  <td className="r num">{w.cancelled}</td>
                  <td className="r num">{w.reminded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card-block">
        <div className="block-head">
          <h2>Оценки пациентов · 90 дней</h2>
          <a className="link" href={subHref('patients', 'ratings')}>Все оценки →</a>
        </div>
        {r && r.count ? (
          <>
            <p className="total" aria-label="Средняя оценка">{averageText(r)}<span className="hint small"> из 5 · оценок: {r.count}{r.fromPage ? ` · по ссылке из WhatsApp: ${r.fromPage}` : ''}</span></p>
            <div className="stars" aria-label="Оценки по звёздам">
              {[5, 4, 3, 2, 1].map((stars) => (
                <div key={stars} className="stars-row">
                  <span className="num">{stars} ★</span>
                  <span className="stars-bar"><span style={{ width: `${((r.byStars?.[stars - 1] ?? 0) / max) * 100}%` }} /></span>
                  <span className="num hint">{r.byStars?.[stars - 1] ?? 0}</span>
                </div>
              ))}
            </div>
          </>
        ) : <EmptyState title="Оценок пока нет"><AskForRatings /></EmptyState>}
      </section>
    </>
  )
}

/**
 * «Отчёт за месяц»: все приёмы с оплатой и долгами — таблицей; «Отправить в бот» — файл
 * придёт в Telegram (как в приложении), удобно переслать бухгалтеру.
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
        <MonthPicker label="Месяц отчёта" value={month} max={todayIn().slice(0, 7)} onChange={setMonth} />
        <button type="button" className="btn" disabled={send.isPending} onClick={() => send.mutate()}>Отправить в бот</button>
      </HeadTools>
      {sums.data && (
        <div className="card-block money-pair" aria-label="Итоги месяца">
          <p className="money-cell"><span>Касса: <b className="num">{somText(sums.data.cash?.totalSom ?? 0)}</b></span>
            <span className="hint small">деньги, полученные за период</span></p>
          <p className="money-cell"><span>По приёмам: <b className="num">{somText(sums.data.totalSom)}</b></span>
            <span className="hint small">оплачено за состоявшиеся приёмы периода (по дате приёма)</span></p>
        </div>
      )}
      {send.isSuccess && <p className="tone-ok" role="status">Отчёт отправлен в Telegram</p>}
      {send.error && <p className="error" role="alert">{errorText(send.error)}</p>}
      {rows.error && <p className="error">{rows.error.message}</p>}
      {rows.data?.length ? <section className="card-block"><PaymentsTable rows={rows.data} doctors={doctors} label="Отчёт за месяц" withStatus onOpen={onOpen} active={active} days={monthRange(month)} /></section>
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
