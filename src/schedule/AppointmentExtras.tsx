import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { dateOf, earliestTime, minutesOf, PAST_START_TEXT, slotInstant, somText, startInPast, timeOf, todayIn } from '../lib/time'
import { DurationField } from './DurationField'
import { TimePicker } from './TimePicker'
import { ChairTimeHint } from './ChairTimeHint'
import { ChairSelect } from './ChairSelect'
import { useChairChoice } from './chairChoice'
import { isChairError } from './chairTime'
import { useAppointmentAction } from './useAppointmentAction'
import { canEditServices, editableDoctors } from '../lib/roles'
import { openServiceLater } from '../lib/openService'
import { openSupplyLater } from '../lib/openSupply'
import { DateInput } from '../layout/DateInput'
import { useFreeDays } from '../lib/freeDays'
import { Fold } from '../layout/Fold'
import { Select } from '../layout/Select'
import { expired, usePromoCodes } from '../lib/promo'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']


function errorText(e: ApiError | null): string | null {
  if (!e) return null
  return Object.values(e.fieldErrors)[0] ?? e.message
}

/**
 * «Перенести»: день, длительность, врач и время из сетки свободного (старое время приёма в ней
 * свободно). Тот же врач — /reschedule, другой — /transfer (как «Передать другому врачу»):
 * новому врачу придёт уведомление, пациенту из бота — сообщение. Занятое время не пустит база.
 */
export function Reschedule({ appointment: a, me, onDone }: { appointment: Appointment; me: Me; onDone: (text?: string) => void }) {
  const action = useAppointmentAction(a)
  // Передать можно только врачу, чьё расписание мне можно менять (ассистенту — его врачи)
  const doctors = editableDoctors(me, (me.doctors ?? []).filter((d) => d.active !== false))
  const minutes = (minutesOf(a.endAt) - minutesOf(a.startAt) + 24 * 60) % (24 * 60) || 30
  const [date, setDate] = useState(dateOf(a.startAt))
  const [time, setTime] = useState(timeOf(a.startAt))
  const [duration, setDuration] = useState(minutes)
  const [doctorId, setDoctorId] = useState(a.doctorId)
  const [calMonth, setCalMonth] = useState((a.startAt ? dateOf(a.startAt) : todayIn()).slice(0, 7))
  const freeDays = useFreeDays(doctorId, calMonth, duration)
  const [problem, setProblem] = useState('')
  // Кресло (V210): у того же врача — кресло приёма (выбранное вручную остаётся), у другого — его кресло
  const newStart = /^\d{2}:\d{2}$/.test(time) ? slotInstant(date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) : null
  const chair = useChairChoice(doctorId, doctorId === a.doctorId ? a.chairId ?? null : undefined, `${newStart ?? ''}|${duration}`)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!time) {
      setProblem('Выберите время')
      return
    }
    setProblem('')
    const [h, m] = time.split(':').map(Number)
    const startAt = slotInstant(date, (h ?? 0) * 60 + (m ?? 0))
    // Перенести в прошлое нельзя (как на сервере); время то же — правят длительность или врача прошедшего приёма, можно
    if (Date.parse(startAt) !== Date.parse(a.startAt) && startInPast(startAt)) {
      setProblem(PAST_START_TEXT)
      return
    }
    const body = { version: a.version, startAt, durationMinutes: duration, chairId: chair.picked }
    const other = doctors.find((d) => d.id === doctorId)
    if (doctorId === a.doctorId) action.mutate({ kind: 'reschedule', body }, { onSuccess: () => onDone('Время изменилось — напомните пациенту заново') })
    else action.mutate({ kind: 'transfer', body: { ...body, doctorId } }, { onSuccess: () => onDone(`Приём передан: ${other?.fullName ?? 'другой врач'}`) })
  }

  return (
    <form className="form sub-form" aria-label="Перенос записи" onSubmit={submit}>
      {doctors.length > 1 && (
        <div className="field"><span>Врач</span>
          <div className="segments wrap" role="group" aria-label="Врач">
            {doctors.map((d) => (
              <button key={d.id} type="button" aria-pressed={d.id === doctorId} onClick={() => { if (d.id !== doctorId) setTime(''); setDoctorId(d.id) }}>
                {d.fullName}{d.id === a.doctorId ? ' (сейчас)' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="row">
        <label className="field"><span>День</span>
          <DateInput weekday value={date} required marks={freeDays} onMonthView={setCalMonth} min={todayIn()}
            onChange={(e) => { setDate(e.target.value); setTime('') }} />
        </label>
        {/* Другая длительность — выбранное время могло перестать помещаться: выбрать заново */}
        <DurationField value={duration} onChange={(d) => { if (d !== duration) setTime(''); setDuration(d) }} />
      </div>
      <TimePicker key={`${date}-${doctorId}`} date={date} doctorId={doctorId} duration={duration} exclude={doctorId === a.doctorId ? a.id : undefined}
        notBefore={earliestTime(date)}
        value={time} onChange={(t) => { setTime(t); setProblem('') }} error={problem || errorText(action.error)} />
      {/* Новое время — кресло занято (приёмом или часами коллеги): сказать до «Перенести» и предложить свободные */}
      {newStart && (
        <ChairTimeHint doctorId={doctorId} startAt={newStart} duration={duration} chairId={chair.checkId}
          appointmentId={doctorId === a.doctorId ? a.id : undefined} multi={chair.multi} picked={chair.picked}
          onPickChair={chair.pick} onReset={chair.reset}
          action={doctorId === a.doctorId ? 'Перенести' : 'Передать'} hidden={isChairError(action.error)} />
      )}
      {doctorId !== a.doctorId && <p className="hint small">Новому врачу придёт уведомление, а пациенту, если он записан через бота, — сообщение с именем врача и временем.</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={action.isPending}>{doctorId === a.doctorId ? 'Перенести' : 'Передать'}</button>
        <button type="button" className="btn ghost" onClick={() => onDone()}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * Кресло приёма (V210) в карточке — только у приёма не в кресле врача (chair_manual): поле «Кресло»; время то же. Кресло врача — снова «по креслу
 * врача». Занято — сервер ответит 409 с предложением свободного (withChairConfirm спросит «записать туда?»).
 */
export function ChairEdit({ appointment: a, onDone }: { appointment: Appointment; onDone: () => void }) {
  const action = useAppointmentAction(a)
  const chair = useChairChoice(a.doctorId, a.chairId ?? null)
  const duration = a.startAt && a.endAt ? Math.round((Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000) : 30
  return (
    <form className="form sub-form" aria-label="Кресло приёма" onSubmit={(e) => {
      e.preventDefault()
      action.mutate({ kind: 'chair', body: { version: a.version, chairId: chair.chosen } }, { onSuccess: onDone })
    }}>
      <ChairSelect doctorId={a.doctorId} startAt={a.startAt} duration={duration} appointmentId={a.id} value={chair.chosen} onChange={chair.pick} />
      {/* Кресло сменили — что ответит сервер (занято, часы коллеги, «врачу кресла придёт уведомление») */}
      {a.startAt && chair.chosen !== (a.chairId ?? undefined) && (
        <ChairTimeHint doctorId={a.doctorId} startAt={a.startAt} duration={duration} chairId={chair.chosen} appointmentId={a.id}
          action="Сохранить" multi onPickChair={chair.pick} hidden={isChairError(action.error)} />
      )}
      {action.error && <p className="error" role="alert">{errorText(action.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={action.isPending}>Сохранить</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

/** Комментарий к записи: пустой — убрать. */
export function CommentEdit({ appointment: a, onDone }: { appointment: Appointment; onDone: () => void }) {
  const action = useAppointmentAction(a)
  const [comment, setComment] = useState(a.comment ?? '')
  return (
    <form className="form sub-form" aria-label="Комментарий к записи" onSubmit={(e) => {
      e.preventDefault()
      action.mutate({ kind: 'comment', body: { comment: comment.trim() } }, { onSuccess: onDone })
    }}>
      <label className="field"><span>Комментарий</span>
        <textarea rows={2} maxLength={500} value={comment} autoFocus onChange={(e) => setComment(e.target.value)} />
      </label>
      {action.error && <p className="error" role="alert">{errorText(action.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={action.isPending}>Сохранить</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * Промокод записи: пациент назвал его по телефону или на приёме. Выбор из кодов клиники —
 * действующих и того, что уже стоит; «Без промокода» — убрать.
 */
export function PromoEdit({ appointment: a, onDone }: { appointment: Appointment; onDone: () => void }) {
  const action = useAppointmentAction(a)
  const codes = usePromoCodes()
  const [code, setCode] = useState(a.promoCode ?? '')
  const offered = (codes.data ?? []).filter((p) => p.code === a.promoCode || (p.active !== false && !expired(p, todayIn())))
  return (
    <form className="form sub-form" aria-label="Промокод записи" onSubmit={(e) => {
      e.preventDefault()
      action.mutate({ kind: 'promo', body: { promoCode: code } }, { onSuccess: onDone })
    }}>
      <label className="field"><span>Промокод</span>
        <Select value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="">Без промокода</option>
          {offered.map((p) => <option key={p.id} value={p.code}>{`🎟 ${p.code}${p.description ? ` · ${p.description}` : ''}`}</option>)}
        </Select>
      </label>
      {codes.data?.length === 0 && <p className="hint small">Промокодов нет — их заводят в «Настройки → Привлечение пациентов → Промокоды».</p>}
      {action.error && <p className="error" role="alert">{errorText(action.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={action.isPending}>Сохранить</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * Материалы на приёме: что списано и «−1» со склада врача приёма (и общего); «вернуть» — если
 * списали по ошибке. Остаток на складе меняет сервер.
 */
export function Supplies({ appointment: a, me }: { appointment: Appointment; me: Me }) {
  const client = useQueryClient()
  const used = useQuery({
    queryKey: ['appointment-supplies', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/supplies', { params: { path: { id: a.id } } })),
  })
  const stock = useQuery({
    queryKey: ['supplies', a.doctorId],
    queryFn: () => unwrap(api.GET('/api/supplies', { params: { query: { doctorId: a.doctorId } } })),
  })
  const [pick, setPick] = useState<number | ''>('')
  // Ничего не предложено: подсказать, где задать «Обычно уходит» для услуги приёма
  const suggested = useQuery({
    queryKey: ['appointment-supplies-suggested', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/supplies/suggested', { params: { path: { id: a.id } } })),
    enabled: !!a.serviceName && canEditServices(me),
  })
  const services = useQuery({
    queryKey: ['service-types'],
    queryFn: () => unwrap(api.GET('/api/service-types')),
    staleTime: 5 * 60_000,
    enabled: !!a.serviceName && canEditServices(me),
  })
  const serviceId = services.data?.find((s) => s.name === a.serviceName)?.id
  const move = useMutation<Schemas['SupplyControllerSpent'], ApiError, { supplyId: number; delta: number }>({
    mutationFn: ({ supplyId, delta }) => unwrap(api.POST('/api/appointments/{id}/supplies/{supplyId}', {
      params: { path: { id: a.id, supplyId } }, body: { delta },
    })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['appointment-supplies', a.id] })
      void client.invalidateQueries({ queryKey: ['supplies'] })
    },
  })
  const list = used.data ?? []
  // «Списать всё» не хватило — что и сколько; ссылка «Внести остаток?» открывает материал на складе
  const [short, setShort] = useState<Short[]>([])
  const autoSpent = list.some((u) => (u.auto ?? 0) > 0)
  // Во сколько обошлось — сервер отдаёт только тем, кто видит деньги этого приёма (seesMoneyOf), по средней цене покупки
  const costed = list.filter((u) => u.costSom != null)
  const costTotal = costed.reduce((s, u) => s + (u.costSom ?? 0), 0)
  return (
    <Fold title="Материалы" label="Материалы на приёме" meta={list.length ? String(list.length) : 'не списаны'}>
    <div className="supplies-box">
      {/* Ничего ещё не списали — предложить материалы услуги; списывает врач сам, кнопкой */}
      {used.isSuccess && list.length === 0 && <SuggestedSupplies appointment={a} onShort={setShort} />}
      <ShortLine short={short} />
      {autoSpent && <AutoSpentLine appointment={a} />}
      {used.isSuccess && list.length === 0 && suggested.isSuccess && suggested.data.length === 0 && serviceId != null && (
        <p className="hint small supplies-setup">Готового списка у услуги нет —{' '}
          <a href="#/clinic/services" onClick={() => openServiceLater(serviceId)}>настроить материалы услуги</a></p>
      )}
      {list.length > 0 && (
        <ul className="visits">
          {list.map((u) => (
            <li key={u.supplyId} className="spent">
              <span>{u.name} — <b className="num">{u.used}</b> {u.unit}
                {u.costSom != null && <span className="hint small num"> · ≈ {somText(u.costSom)}</span>}</span>
              <span className="actions">
                <button type="button" className="btn small" disabled={move.isPending} aria-label={`Списать ещё 1: ${u.name}`}
                  onClick={() => move.mutate({ supplyId: u.supplyId, delta: -1 })}>−1</button>
                <button type="button" className="btn small ghost" disabled={move.isPending} aria-label={`Вернуть 1: ${u.name}`}
                  onClick={() => move.mutate({ supplyId: u.supplyId, delta: 1 })}>вернуть</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {costed.length > 0 && (
        <p className="hint small" aria-label="Материалы в деньгах">≈ {somText(costTotal)} по средней цене покупки
          {costed.length < list.length ? ` · без цены: ${list.length - costed.length}` : ''}</p>
      )}
      <div className="row add-supply">
        <Select aria-label="Материал со склада" value={pick} onChange={(e) => setPick(e.target.value === '' ? '' : Number(e.target.value))}>
          <option value="">Материал со склада…</option>
          {stock.data?.filter((x) => x.quantity > 0).map((x) => (
            <option key={x.id} value={x.id}>{x.name} · осталось {x.quantity} {x.unit}</option>
          ))}
        </Select>
        <button type="button" className="btn" disabled={pick === '' || move.isPending}
          onClick={() => pick !== '' && move.mutate({ supplyId: pick, delta: -1 }, { onSuccess: () => setPick('') })}>Списать 1</button>
      </div>
      {move.error && <p className="error" role="alert">{errorText(move.error)}</p>}
    </div>
    </Fold>
  )
}

type SuggestedRow = { supplyId: number; name: string; unit: string; quantity: string; inStock: number }
type Short = Schemas['ServiceSuppliesShort']

/** «Списать всё» / «Списать по норме» — что есть; не хватило — серверу не ошибка, а список shortages. */
function useSpendAll(a: Appointment, onShort: (short: Short[]) => void) {
  const client = useQueryClient()
  return useMutation<Schemas['ServiceSuppliesSpent'], ApiError, { supplyId: number; quantity: number }[]>({
    mutationFn: (items) => unwrap(api.POST('/api/appointments/{id}/supplies', { params: { path: { id: a.id } }, body: { items } })),
    onSuccess: (spent) => {
      client.setQueryData(['appointment-supplies', a.id], spent.used ?? [])
      onShort(spent.shortages ?? [])
      void client.invalidateQueries({ queryKey: ['appointment-supplies', a.id] })
      void client.invalidateQueries({ queryKey: ['appointment-supplies-suggested', a.id] })
      void client.invalidateQueries({ queryKey: ['supplies'] })
    },
  })
}

/**
 * «Не хватило: Аппликаторы — на складе 0. Внести остаток?» — списали, сколько было; ссылка открывает материал на
 * складе (поставка или пересчёт). Склад уходит в минус никогда.
 */
function ShortLine({ short }: { short: Short[] }) {
  if (!short.length) return null
  return (
    <div className="supply-short" role="status">
      {short.map((x) => (
        <p key={x.supplyId} className="small">Не хватило: {x.name}{x.spent > 0 ? ` — списано ${x.spent} из ${x.wanted} ${x.unit}` : ''}, на складе 0.{' '}
          <a href="#/stock" onClick={() => openSupplyLater(x.supplyId)}>Внести остаток?</a></p>
      ))}
    </div>
  )
}

/** «Списано по норме · Отменить» — списалось само при «Приём состоялся» (Настройки склада). */
function AutoSpentLine({ appointment: a }: { appointment: Appointment }) {
  const client = useQueryClient()
  const undo = useMutation<Schemas['SupplyQueryUsed'][], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/supplies/auto/undo', { params: { path: { id: a.id } } })),
    onSuccess: (used) => {
      client.setQueryData(['appointment-supplies', a.id], used)
      void client.invalidateQueries({ queryKey: ['supplies'] })
    },
  })
  return (
    <p className="hint small" role="status">Списано по норме ·{' '}
      <button type="button" className="link" disabled={undo.isPending} onClick={() => undo.mutate()}>Отменить</button>
      {undo.error && <span className="error"> {undo.error.message}</span>}</p>
  )
}

/**
 * После «Приём состоялся»: у услуг есть нормы, а на приёме ничего не списано — одна строка «Списать по норме: анестетик
 * 1, перчатки 1 пар… [✓ Списать] [Не сейчас]». Списалось само (Настройки склада) — «Списано по норме · Отменить».
 * Не хватает — спишется, сколько есть, и строка «Не хватило: …». «Не сейчас» — до следующего открытия карточки.
 */
export function NormSpendPrompt({ appointment: a }: { appointment: Appointment }) {
  // Строка появляется сразу после «Приём состоялся», а «Материалы» карточки уже прочли списанное ДО него (кэш свежий
  // 30 с): по старому пустому списку вышло бы «✓ Списать», хотя сервер уже списал сам, — второе нажатие списало бы
  // дважды (QA 2026-12-03). Поэтому перечитываем при появлении и решаем только по свежему ответу
  const used = useQuery({
    queryKey: ['appointment-supplies', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/supplies', { params: { path: { id: a.id } } })),
    refetchOnMount: 'always',
  })
  const suggested = useQuery({
    queryKey: ['appointment-supplies-suggested', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/supplies/suggested', { params: { path: { id: a.id } } })),
  })
  const [short, setShort] = useState<Short[]>([])
  const [later, setLater] = useState(false)
  const [edit, setEdit] = useState(false)
  const spend = useSpendAll(a, setShort)
  const list = used.data ?? []
  if (!used.isSuccess || !used.isFetchedAfterMount || used.isRefetching) return null
  if (list.some((u) => (u.auto ?? 0) > 0)) {
    return <div className="norm-spend"><AutoSpentLine appointment={a} /></div>
  }
  const items = (suggested.data ?? []).filter((i) => i.quantity > 0)
  if (short.length) return <ShortLine short={short} />
  if (later || list.length > 0 || !items.length) return null
  // «Изменить»: на этот приём — списком с количеством и ✕ («Обычно уходит»); сами нормы — у услуги
  if (edit) return <SuggestedSupplies appointment={a} onShort={setShort} onClose={() => setLater(true)} />
  return (
    <div className="norm-spend" role="group" aria-label="Списать по норме">
      <span>Списать по норме: {items.map((i) => `${i.name} ${i.quantity}${i.unit ? ` ${i.unit}` : ''}`).join(', ')}</span>
      <button type="button" className="btn small primary" disabled={spend.isPending}
        onClick={() => spend.mutate(items.map((i) => ({ supplyId: i.supplyId, quantity: Math.min(i.quantity, 1000) })))}>✓ Списать</button>
      <button type="button" className="btn small ghost" onClick={() => setEdit(true)}>✎ Изменить</button>
      <button type="button" className="btn small ghost" onClick={() => setLater(true)}>Не сейчас</button>
      {spend.error && <p className="error" role="alert">{errorText(spend.error)}</p>}
    </div>
  )
}

/**
 * «Обычно уходит»: материалы по умолчанию услуги приёма (Клиника → Услуги и цены), готовым списком.
 * Врач правит количество, убирает лишнее и нажимает «Списать всё» — что есть на складе (не хватает — списываем
 * остаток и пишем «Не хватило: …»), как «−1» по каждому (остатки, «заканчивается», «вернуть»). «Не нужно» — скрыть до следующего открытия.
 */
function SuggestedSupplies({ appointment: a, onShort, onClose }: { appointment: Appointment; onShort: (short: Short[]) => void; onClose?: () => void }) {
  const suggested = useQuery({
    queryKey: ['appointment-supplies-suggested', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/supplies/suggested', { params: { path: { id: a.id } } })),
  })
  const [draft, setDraft] = useState<SuggestedRow[] | null>(null)
  const [hidden, setHidden] = useState(false)
  const rows = draft ?? (suggested.data ?? []).map((i) => ({
    supplyId: i.supplyId, name: i.name ?? '', unit: i.unit ?? '', quantity: String(i.quantity), inStock: i.inStock,
  }))
  const spend = useSpendAll(a, onShort)
  if (hidden || !suggested.data?.length) return null
  const invalid = rows.some((r) => !/^\d+$/.test(r.quantity) || Number(r.quantity) < 1 || Number(r.quantity) > 1000)
  const summary = (suggested.data ?? []).map((i) => `${i.name} ${i.quantity} ${i.unit}`).join(', ')
  return (
    <div className="suggested-supplies" aria-label="Обычно уходит">
      <p className="hint">Обычно уходит: {summary}</p>
      {onClose && <p className="hint small">Только на этот приём. Нормы для всех приёмов — «Клиника → Услуги и цены» → услуга → «Материалы по умолчанию».</p>}
      {rows.length > 0 && (
        <ul className="supply-rows">
          {rows.map((r, i) => (
            <li key={r.supplyId}>
              <span>{r.name}{Number(r.quantity) > r.inStock && <span className="tone-wait"> · на складе {r.inStock} {r.unit}</span>}</span>
              <span className="actions">
                <input type="number" min={1} max={1000} inputMode="numeric" aria-label={`Сколько списать: ${r.name}`} value={r.quantity}
                  onChange={(e) => setDraft(rows.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                <span className="hint">{r.unit}</span>
                <button type="button" className="btn small ghost" aria-label={`Не списывать: ${r.name}`}
                  onClick={() => setDraft(rows.filter((_, j) => j !== i))}>✕</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {invalid && <p className="error">Сколько — целое число от 1 до 1000</p>}
      {spend.error && <p className="error" role="alert">{errorText(spend.error)}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={!rows.length || invalid || spend.isPending} onClick={() => spend.mutate(rows.map((r) => ({ supplyId: r.supplyId, quantity: Number(r.quantity) })))}>Списать всё</button>
        <button type="button" className="btn ghost" onClick={() => { setHidden(true); onClose?.() }}>Не нужно</button>
      </div>
    </div>
  )
}

export { VisitNote } from './VisitNote'
