import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { canShareExpenses, seesAllMoney } from '../lib/roles'
import { addDays, somText, todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import { MATERIALS, MATERIALS_HINT, SPLIT_KEYS, ownerDoctorId, refreshExpenses, useCategories, useExpenseOwner } from './expenses'
import { Select } from '../layout/Select'

type Me = Schemas['BookingViewsMe']

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/**
 * Статья расхода: список готовых и своих + «Другое — своя статья». Одна для «Касса → Расходы», «＋ Расход»
 * в «Деньгах» и расходов по пациенту — статьи не расходятся на «лаборатория» и «Лаборатория».
 */
export function CategoryPick({ value, other, without, onChange, onOther }: {
  value: string
  other: string
  /** Статья, которой здесь не место */
  without?: string
  onChange: (v: string) => void
  onOther: (v: string) => void
}) {
  const categories = useCategories()
  const cats = [...(categories.data?.standard ?? []), ...(categories.data?.own ?? [])].filter((c) => c !== without)
  return (
    <>
      <Select aria-label="Статья" required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>Статья…</option>
        {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        <option value="*">Другое — своя статья</option>
      </Select>
      {value === '*' && <input aria-label="Своя статья" placeholder="Например: реклама" required maxLength={40} value={other} onChange={(e) => onOther(e.target.value)} />}
      {value === MATERIALS && <p className="hint small expense-hint" role="note">{MATERIALS_HINT}</p>}
    </>
  )
}

/**
 * «Чей расход» у обычного (не общего) расхода — чтобы было видно, куда он запишется. Кто видит деньги всех —
 * выбирает: «Клиника» (расход без врача) или работающий врач. Врач без этого права — строка «Запишется на
 * вас»: сервер всё равно записывает его расход на него (ExpenseController.add).
 */
export function ExpenseOwner({ me, value, onChange }: { me: Me; value: string; onChange: (v: string) => void }) {
  if (!seesAllMoney(me)) {
    if (me.doctorId == null) return null
    const name = me.doctors?.find((d) => d.id === me.doctorId)?.fullName ?? me.fullName ?? 'вас'
    return <p className="expense-owner small" aria-label="Чей расход">Запишется на вас: <b>{name}</b></p>
  }
  const independent = Boolean(me.clinic?.independentDoctors)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false || String(d.id) === value)
  return (
    <div className="expense-owner">
      <span className="hint small" aria-hidden="true">Чей расход</span>
      <Select aria-label="Чей расход" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{independent ? 'Клиника · руководитель' : 'Клиника'}</option>
        {doctors.map((d) => <option key={d.id} value={String(d.id)}>{d.fullName}</option>)}
      </Select>
      <p className="hint small">
        {independent
          ? 'Клиника — расход руководителя: между врачами не делится и в их «Чистыми» не попадает. Врач — вычтется из его «Чистыми за месяц».'
          : 'Клиника — расход клиники без врача, вычтется из прибыли. Врач — ещё и из его «Чистыми за месяц».'}
      </p>
    </div>
  )
}

/**
 * Новый расход: дата, сумма, статья, комментарий, пациент (необязательно). Кому можно — «Общий расход
 * клиники» (аренда кабинета, коммуналка): как делить и «повторять каждый месяц»; у «Вручную» — суммы
 * по врачам с остатком. У обычного — «Чей расход» ({@link ExpenseOwner}): по умолчанию врач из фильтра кассы,
 * иначе клиника. Доли и права считает сервер.
 */
export function ExpenseForm({ me, doctorId, patientPick, shared: sharedDefault = false, fromCash: cashDefault = false, day, onDone }: {
  me: Me
  /** Админ смотрит кассу одного врача — «Чей расход» по умолчанию он */
  doctorId?: number | null
  /** Поле «Пациент — необязательно» (в «Расходах»), в окне «＋ Расход» не нужно */
  patientPick?: (value: { id: number; fullName: string } | null, onChange: (p: { id: number; fullName: string } | null) => void) => React.ReactNode
  shared?: boolean
  /** «Из кассы наличными» сразу отмечено — «＋ Расход из кассы» в «Кассе дня» */
  fromCash?: boolean
  /** Дата расхода по умолчанию — день, открытый в «Кассе дня» */
  day?: string
  onDone?: () => void
}) {
  const client = useQueryClient()
  const canShare = canShareExpenses(me)
  const [form, setForm] = useState({ spentOn: day ?? todayIn(), amount: '', category: '', other: '', comment: '' })
  const [fromCash, setFromCash] = useState(cashDefault)
  const [patient, setPatient] = useState<{ id: number; fullName: string } | null>(null)
  const [owner, setOwner] = useExpenseOwner(doctorId)
  const [shared, setShared] = useState(canShare && sharedDefault)
  const [splitKey, setSplitKey] = useState('CHAIRS')
  const [repeat, setRepeat] = useState(false)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const [manual, setManual] = useState<Record<number, string>>({})
  const amount = Number(form.amount) || 0
  const manualSum = doctors.reduce((s, d) => s + (Number(manual[d.id]) || 0), 0)

  const add = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/expenses', {
      body: {
        spentOn: form.spentOn, amountSom: amount, category: form.category === '*' ? form.other.trim() : form.category,
        comment: form.comment.trim() || undefined, fromCash,
        ...(shared
          ? {
            splitKey, repeatMonthly: repeat,
            shares: splitKey === 'MANUAL' ? doctors.map((d) => ({ doctorId: d.id, amountSom: Number(manual[d.id]) || 0 })) : undefined,
          }
          : { doctorId: ownerDoctorId(me, owner), patientId: patient?.id }),
      },
    })),
    onSuccess: () => {
      setForm({ ...form, amount: '', comment: '', other: '' })
      setPatient(null)
      setManual({})
      refreshExpenses(client)
      onDone?.()
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate()
  }

  return (
    <form className="expense-form" aria-label="Новый расход" onSubmit={submit}>
      {canShare && (
        <div className="segments expense-kind" role="group" aria-label="Вид расхода">
          <button type="button" aria-pressed={!shared} onClick={() => setShared(false)}>{seesAllMoney(me) ? 'Обычный расход' : 'Мой расход'}</button>
          <button type="button" aria-pressed={shared} onClick={() => setShared(true)}>Общий — делится между врачами</button>
        </div>
      )}
      <DateInput aria-label="Когда" value={form.spentOn} max={todayIn()} required onChange={(e) => setForm({ ...form, spentOn: e.target.value })} />
      <input type="number" aria-label="Сумма, сом" placeholder="Сумма, сом" min={1} inputMode="numeric" required value={form.amount}
        onChange={(e) => setForm({ ...form, amount: e.target.value })} />
      <CategoryPick value={form.category} other={form.other} onChange={(v) => setForm({ ...form, category: v })} onOther={(v) => setForm({ ...form, other: v })} />
      <input aria-label="Комментарий" placeholder="Комментарий — необязательно" maxLength={200} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
      {!shared && patientPick?.(patient, setPatient)}
      {!shared && <ExpenseOwner me={me} value={owner} onChange={setOwner} />}
      {shared && (
        <fieldset className="split-box">
          <legend>Как делить</legend>
          <Select aria-label="Как делить" value={splitKey} onChange={(e) => setSplitKey(e.target.value)}>
            {SPLIT_KEYS.map(([k, title]) => <option key={k} value={k}>{title}</option>)}
          </Select>
          <p className="hint small">{SPLIT_KEYS.find(([k]) => k === splitKey)?.[2]}. Доля каждого врача — в его «Чистыми за месяц».</p>
          {splitKey === 'MANUAL' && (
            <div className="split-manual">
              {doctors.map((d) => (
                <label key={d.id} className="field inline">
                  <span>{d.fullName}</span>
                  <input type="number" min={0} inputMode="numeric" aria-label={`Доля: ${d.fullName}`} value={manual[d.id] ?? ''}
                    onChange={(e) => setManual({ ...manual, [d.id]: e.target.value })} />
                </label>
              ))}
              <p className={`small ${manualSum === amount ? 'tone-ok' : 'tone-wait'}`} aria-label="Распределено">
                Распределено {somText(manualSum)} из {somText(amount)}{manualSum !== amount ? ` · осталось ${somText(amount - manualSum)}` : ''}
              </p>
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
            <span>Повторять каждый месяц <span className="hint small">— встанет сам 1-го числа (аренда)</span></span>
          </label>
        </fieldset>
      )}
      {/* Касса дня (V241): наличные из ящика вычитаются из остатка; перевод и карта — нет */}
      <label className="check">
        <input type="checkbox" checked={fromCash} onChange={(e) => setFromCash(e.target.checked)} />
        <span>Из кассы наличными <span className="hint small">— вычтется из остатка «Кассы дня»</span></span>
      </label>
      <button type="submit" className="btn primary" disabled={add.isPending || (shared && splitKey === 'MANUAL' && manualSum !== amount)}>
        {shared ? 'Записать общий расход' : 'Добавить'}
      </button>
      {add.error && <p className="error" role="alert">{errorText(add.error)}</p>}
    </form>
  )
}

/** Подсказки «На что» всегда: частые статьи врача. */
const QUICK_BASE = ['Техник', 'Материалы', 'Лаборатория']

/**
 * «＋ Мой расход» (врач) или «＋ Расход врача» (руководитель): три поля — сумма, «На что» своими словами (это и есть
 * статья расхода) с подсказками из его прошлых статей и комментариев, и дата (сегодня). Расход записывается на этого
 * врача через тот же POST /api/expenses: у врача сервер всё равно ставит его самого. Вычтется из его «Чистыми за месяц».
 */
export function QuickExpenseForm({ me, doctorId, day, onDone }: { me: Me; doctorId: number; day?: string; onDone?: () => void }) {
  const client = useQueryClient()
  const [amount, setAmount] = useState('')
  const [what, setWhat] = useState('')
  const [spentOn, setSpentOn] = useState(day ?? todayIn())
  // Прошлые расходы этого врача за полгода — подсказки «На что»
  const from = addDays(todayIn(), -183)
  const past = useQuery({
    queryKey: ['expenses', 'quick', doctorId, from],
    queryFn: () => unwrap(api.GET('/api/expenses', { params: { query: { from, to: todayIn(), doctorId } } })),
    staleTime: 60_000,
  })
  const own = (past.data ?? []).filter((x) => x.doctorId === doctorId && !x.splitKey)
  const chips = [...new Set([...own.map((x) => x.category ?? ''), ...own.map((x) => x.comment ?? ''), ...QUICK_BASE]
    .map((x) => x.trim()).filter((x) => x && x.length <= 40))].slice(0, 10)
  const add = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/expenses', {
      body: { spentOn, amountSom: Number(amount), category: what.trim(), fromCash: false, doctorId: seesAllMoney(me) ? doctorId : me.doctorId ?? undefined },
    })),
    onSuccess: () => {
      refreshExpenses(client)
      onDone?.()
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate()
  }
  return (
    <form className="expense-form quick-expense" aria-label="Мой расход" onSubmit={submit}>
      <label className="field"><span>Сумма, сом</span>
        <input type="number" min={1} inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="field"><span>На что</span>
        <input required maxLength={40} placeholder="Например: техник, коронка" value={what} onChange={(e) => setWhat(e.target.value)} /></label>
      <div className="day-quick wrap" role="group" aria-label="Подсказки: на что">
        {chips.map((c) => <button key={c} type="button" className="chip" aria-pressed={what.trim() === c} onClick={() => setWhat(c)}>{c}</button>)}
      </div>
      {what.trim() === MATERIALS && <p className="hint small expense-hint" role="note">{MATERIALS_HINT}</p>}
      <label className="field"><span>Дата</span>
        <DateInput value={spentOn} max={todayIn()} required onChange={(e) => setSpentOn(e.target.value)} /></label>
      <button type="submit" className="btn primary" disabled={add.isPending}>Записать расход</button>
      {add.error && <p className="error" role="alert">{errorText(add.error)}</p>}
    </form>
  )
}
