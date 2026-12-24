import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import { TimeInput } from '../layout/TimeInput'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { Select } from '../layout/Select'
import { WEEK, type Weekday } from './texts'
import { DAYS, onWeekday } from './dayOffHours'
import type { Chair } from './chairs'
import { BLOCK_KINDS, BREAK_KINDS, DAY_OFF_KINDS, LEAVE_KINDS, OTHER, PATTERNS, titleFor, toRanges, worksOn, type Kind } from './timeOffTexts'

type Me = Schemas['BookingViewsMe']
type Body = Schemas['TimeOffControllerRequest']

/** Что показать после сохранения и закрыть форму. */
type Done = (message: string) => void

/**
 * Сохранить несколько записей подряд: «обед пн–пт» — пять еженедельных записей (у API один день недели
 * на запись), праздник на несколько дат — по записи на каждый период. Сервер отдельной «пачки» не
 * знает: упадёт на третьей — первые две останутся, список всё равно обновим.
 */
function useCreate(onSaved: (count: number, skipped: number) => void) {
  const client = useQueryClient()
  return useMutation<[number, number], ApiError, Body[]>({
    mutationFn: async (bodies) => {
      // Такой день уже есть (сервер: 409 duplicate-time-off) — пропускаем его, остальные сохраняем;
      // все уже есть — показываем ответ сервера («Уже есть: …»)
      let saved = 0
      let duplicate: ApiError | null = null
      for (const body of bodies) {
        try {
          await unwrap(api.POST('/api/time-off', { body }))
          saved++
        } catch (e) {
          if (e instanceof ApiError && e.problem.code === 'duplicate-time-off') duplicate = e
          else throw e
        }
      }
      if (!saved && duplicate) throw duplicate
      return [saved, bodies.length - saved]
    },
    onSuccess: ([saved, skipped]) => onSaved(saved, skipped),
    onSettled: () => client.invalidateQueries({ queryKey: ['time-off'] }),
  })
}

/** Для кого: врач — себе; регистратура — любому врачу; админ ещё и всем сразу (null). */
function useWho(me: Me) {
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const choices: [number | null, string][] = [...(me.admin ? [[null, 'Все врачи'] as [null, string]] : []),
    ...(me.admin || me.reception ? doctors.map((d) => [d.id, d.fullName ?? ''] as [number, string]) : [])]
  const initial = me.reception ? doctors[0]?.id ?? null : !me.admin ? me.doctorId ?? null
    : doctors.length > 1 ? me.doctorId ?? doctors[0]?.id ?? null : null
  // Врач один — «Все врачи» и он сам одно и то же: выбирать не из чего (снимок владельца 2026-12-24)
  const pickable = doctors.length > 1 && choices.length > 1
  const [who, setWho] = useState<number | null>(initial)
  const field = pickable && (
    <div className="field"><span>Для кого</span>
      <DoctorFilter label="Для кого" variant="card" className="timeoff-who" options={doctorOptions(doctors, { me })} value={who} onChange={setWho}
        all={me.admin ? { sub: 'вся клиника' } : false} />
    </div>
  )
  const name = who == null ? null : doctors.find((d) => d.id === who)?.fullName ?? 'врач'
  return { doctorId: who ?? undefined, name, field }
}

/**
 * Рабочие дни по часам: у врача — его (свои или клиники, сервер отдаёт итоговые), у «Все врачи» —
 * клиники. Пока не загрузились — null: ничего не запрещаем, сервер всё равно примет.
 */
function useWorkDays(doctorId: number | undefined): Set<Weekday> | null {
  const hours = useQuery({
    queryKey: ['doctor-hours', doctorId], enabled: doctorId != null,
    queryFn: () => unwrap(api.GET('/api/doctors/{id}/hours', { params: { path: { id: doctorId! } } })),
  })
  const clinic = useQuery({ queryKey: ['clinic'], queryFn: () => unwrap(api.GET('/api/clinic')), enabled: doctorId == null })
  if (doctorId != null) return hours.data ? new Set((hours.data.days ?? []).map((d) => d.weekday!)) : null
  return clinic.data ? new Set(clinic.data.workDays ?? DAYS) : null
}

/** Тип чипами (🍽️ Обед, 🕌 Намаз…): задаёт название и значок. */
function KindChips({ label, kinds, kind, onKind }: { label: string; kinds: Kind[]; kind: Kind; onKind: (k: Kind) => void }) {
  return (
    <div className="field"><span>{label}</span>
      <div className="chips-pick" role="group" aria-label={label}>
        {kinds.map((k) => (
          <button key={k.title} type="button" className="chip" aria-pressed={k.title === kind.title} onClick={() => onKind(k)}>
            <span aria-hidden="true">{k.emoji}</span> {k.title}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Своё название — необязательно: пусто — название типа (у «Другое» — запасное). */
function TitleField({ kind, own, onOwn, fallback }: { kind: Kind; own: string; onOwn: (v: string) => void; fallback: string }) {
  const other = kind.title === OTHER
  return (
    <>
      <label className="field"><span>{other ? 'Своё название' : 'Название — можно не менять'}</span>
        <input value={own} maxLength={60} placeholder={other ? fallback : kind.title} onChange={(e) => onOwn(e.target.value)} />
      </label>
      <p className="hint">Пациенты видят в боте: {kind.emoji} {titleFor(kind, own, fallback)}</p>
    </>
  )
}

/** Дни недели — можно несколько. */
function Weekdays({ value, onChange }: { value: Weekday[]; onChange: (days: Weekday[]) => void }) {
  return (
    <div className="field"><span>Дни недели</span>
      <div className="weekdays" role="group" aria-label="Дни недели">
        {WEEK.map(([code, name, short]) => (
          <button key={code} type="button" className="day" aria-label={name} aria-pressed={value.includes(code)}
            onClick={() => onChange(value.includes(code) ? value.filter((d) => d !== code) : [...value, code])}>{short}</button>
        ))}
      </div>
    </div>
  )
}

function FormCard({ title, onSubmit, onCancel, error, pending, submit, children }: {
  title: string; onSubmit: () => void; onCancel: () => void; error: string | null; pending: boolean; submit: string; children: ReactNode
}) {
  return (
    <section className="card-block timeoff-form">
      <h2>{title}</h2>
      <form className="form narrow" aria-label={title} onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit() }}>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" className="btn primary" disabled={pending}>{submit}</button>
          <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
        </div>
      </form>
    </section>
  )
}

const errorText = (e: ApiError | null) => (e ? Object.values(e.fieldErrors)[0] ?? e.message : null)

/** «＋ Перерыв»: каждую неделю в выбранные дни с–до — обед, намаз, кофе. */
export function NewBreak({ me, onDone, onCancel }: { me: Me; onDone: Done; onCancel: () => void }) {
  const who = useWho(me)
  const [kind, setKind] = useState(BREAK_KINDS[0]!)
  const [own, setOwn] = useState('')
  const [days, setDays] = useState<Weekday[]>(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'])
  const [startTime, setStartTime] = useState('13:00')
  const [endTime, setEndTime] = useState('14:00')
  const [error, setError] = useState<string | null>(null)
  const save = useCreate((n, skipped) => onDone((n > 1 ? `Перерыв добавлен на ${n} дн.` : 'Перерыв добавлен')
    + (skipped ? ` Уже были — пропустили: ${skipped}.` : '')))
  const submit = () => {
    if (!days.length) return setError('Выберите хотя бы один день')
    if (endTime <= startTime) return setError('Конец — позже начала')
    setError(null)
    const title = titleFor(kind, own, 'Перерыв')
    save.mutate(days.map((weekday) => ({ doctorId: who.doctorId, weekday, startTime, endTime, title, emoji: kind.emoji })))
  }
  return (
    <FormCard title="Новый перерыв" submit="Добавить перерыв" onSubmit={submit} onCancel={onCancel}
      error={error ?? errorText(save.error)} pending={save.isPending}>
      {who.field}
      <KindChips label="Какой перерыв" kinds={BREAK_KINDS} kind={kind} onKind={setKind} />
      <Weekdays value={days} onChange={setDays} />
      <div className="row">
        <label className="field"><span>С</span><TimeInput step={15} value={startTime} required onChange={setStartTime} /></label>
        <label className="field"><span>До</span><TimeInput step={15} value={endTime} required onChange={setEndTime} /></label>
      </div>
      <TitleField kind={kind} own={own} onOwn={setOwn} fallback="Перерыв" />
    </FormCard>
  )
}

type Pattern = NonNullable<Schemas['TimeOffView']['pattern']>

/** На сколько дней вперёд шаблон графика по умолчанию: три месяца — дальше график обычно пересматривают. */
const PATTERN_DAYS = 90

/** «10, 12, 14 дек…» — первые рабочие дни по шаблону: проверить глазами, что график тот. */
function firstWorkDays(pattern: Pattern, from: string, to: string): string {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 5; d = addDays(d, 1)) {
    if (worksOn(pattern, d, from)) out.push(d)
  }
  const fmt = (d: string, month: boolean) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', ...(month ? { month: 'short' } : {}) })
    .format(new Date(`${d}T00:00:00Z`))
  const text = out.map((d, i) => fmt(d, i === out.length - 1 || d.slice(5, 7) !== out[i + 1]!.slice(5, 7))).join(', ')
  return out.length === 5 ? `${text.replace(/\.$/, '')}…` : text
}

/**
 * «Через день / чёт-нечет» (V361 бэкенда): врач работает по шаблону с–по, остальные дни — выходные одной строкой списка
 * (сервер создаёт их разом, уже закрытые дни пропускает; удаляются тоже разом).
 */
function DayOffPattern({ doctorId, onDone, onCancel, segments }: { doctorId?: number; onDone: Done; onCancel: () => void; segments: ReactNode }) {
  const client = useQueryClient()
  const [pattern, setPattern] = useState<Pattern>('EVERY_OTHER')
  const [from, setFrom] = useState(todayIn())
  const [to, setTo] = useState(addDays(todayIn(), PATTERN_DAYS))
  const [error, setError] = useState<string | null>(null)
  const save = useMutation<Schemas['TimeOffView'][], ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/time-off/pattern', { body: { doctorId: doctorId!, pattern, firstDay: from, lastDay: to } })),
    onSuccess: (list) => onDone(`График сохранён: ${list.length} выходных до ${new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })
      .format(new Date(`${to}T00:00:00Z`))}`),
    onSettled: () => client.invalidateQueries({ queryKey: ['time-off'] }),
  })
  const submit = () => {
    if (doctorId == null) return setError('График — у одного врача: выберите, для кого')
    if (to < from) return setError('«По» — не раньше «с»')
    setError(null)
    save.mutate()
  }
  return (
    <FormCard title="Новый выходной день" submit="Сохранить график" onSubmit={submit} onCancel={onCancel}
      error={error ?? errorText(save.error)} pending={save.isPending}>
      {segments}
      <div className="field"><span>Работает</span>
        <div className="chips-pick" role="group" aria-label="График">
          {PATTERNS.map(([p, name]) => (
            <button key={p} type="button" className="chip" aria-pressed={p === pattern} onClick={() => setPattern(p)}>{name}</button>
          ))}
        </div>
      </div>
      <div className="row">
        <label className="field"><span>С</span>
          <DateInput weekday value={from} required onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(addDays(e.target.value, PATTERN_DAYS)) }} /></label>
        <label className="field"><span>По</span><DateInput weekday value={to} min={from} required onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <p className="hint" role="note">Рабочие дни: {firstWorkDays(pattern, from, to)} — остальные выходные («🗓️ Не по графику»). Часы в рабочие дни — из «Часов работы».</p>
    </FormCard>
  )
}

/** «＋ Выходной день»: весь день — каждую неделю (каждое воскресенье), в выбранные даты (праздник) или по графику через день. */
export function NewDayOff({ me, onDone, onCancel }: { me: Me; onDone: Done; onCancel: () => void }) {
  const who = useWho(me)
  const [byPattern, setByPattern] = useState(false)
  const [weekly, setWeekly] = useState(true)
  const [days, setDays] = useState<Weekday[]>(['SUNDAY'])
  const [dates, setDates] = useState<string[]>([todayIn()])
  const [kind, setKind] = useState(DAY_OFF_KINDS[0]!)
  const [own, setOwn] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useCreate((_n, skipped) => onDone(`Выходной добавлен${skipped ? `. Уже были — пропустили: ${skipped}` : ''}`))
  // Еженедельный выходной на день, который и так не рабочий по часам, — дубль: его не создаём
  const workDays = useWorkDays(who.doctorId)
  const idle = weekly && workDays ? DAYS.filter((d) => days.includes(d) && !workDays.has(d)) : []
  const useful = weekly ? days.filter((d) => !idle.includes(d)) : days
  const submit = () => {
    const title = titleFor(kind, own, 'Выходной')
    const base = { doctorId: who.doctorId, title, emoji: kind.emoji }
    if (weekly && days.length && !useful.length) return setError('Эти дни и так не рабочие по часам — выходной не нужен')
    const bodies: Body[] = weekly ? useful.map((weekday) => ({ ...base, weekday }))
      : toRanges(dates).map(([firstDay, lastDay]) => ({ ...base, firstDay, lastDay }))
    if (!bodies.length) return setError(weekly ? 'Выберите хотя бы один день' : 'Выберите дату')
    setError(null)
    save.mutate(bodies)
  }
  const segments = (
    <>
      {who.field}
      <div className="segments" role="group" aria-label="Когда">
        <button type="button" aria-pressed={weekly && !byPattern} onClick={() => { setByPattern(false); setWeekly(true) }}>Каждую неделю</button>
        <button type="button" aria-pressed={!weekly && !byPattern} onClick={() => { setByPattern(false); setWeekly(false); if (kind === DAY_OFF_KINDS[0]) setKind(DAY_OFF_KINDS[1]!) }}>Одна дата / праздник</button>
        <button type="button" aria-pressed={byPattern} onClick={() => setByPattern(true)}>Через день</button>
      </div>
    </>
  )
  if (byPattern) return <DayOffPattern doctorId={who.doctorId} onDone={onDone} onCancel={onCancel} segments={segments} />
  return (
    <FormCard title="Новый выходной день" submit="Добавить выходной" onSubmit={submit} onCancel={onCancel}
      error={error ?? errorText(save.error)} pending={save.isPending || (weekly && days.length > 0 && !useful.length)}>
      {segments}
      {weekly && <Weekdays value={days} onChange={(d) => { setError(null); setDays(d) }} />}
      {idle.map((d) => (
        <p key={d} className="hint" role="note">{onWeekday(d)} {who.name ?? 'клиника'} и так не работает ({who.name ? 'часы работы' : 'часы клиники'}){useful.length ? ' — этот день пропустим' : ''}</p>
      ))}
      {weekly ? null : (
        <div className="field"><span>Даты — весь день</span>
          <ul className="timeoff-dates">
            {dates.map((d, i) => (
              <li key={i}>
                <DateInput weekday value={d} aria-label={`Дата ${i + 1}`} onChange={(e) => setDates(dates.map((x, j) => (j === i ? e.target.value : x)))} />
                {dates.length > 1 && (
                  <button type="button" className="btn small ghost" aria-label={`Убрать дату ${i + 1}`} onClick={() => setDates(dates.filter((_, j) => j !== i))}>✕</button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn small" onClick={() => setDates([...dates, addDays(dates.at(-1) ?? todayIn(), 1)])}>＋ Ещё дата</button>
        </div>
      )}
      <KindChips label="Что за день" kinds={DAY_OFF_KINDS} kind={kind} onKind={setKind} />
      <TitleField kind={kind} own={own} onOwn={setOwn} fallback="Выходной" />
    </FormCard>
  )
}

/** «＋ Отпуск / больничный»: период дат с–по, весь день. */
export function NewLeave({ me, onDone, onCancel }: { me: Me; onDone: Done; onCancel: () => void }) {
  const who = useWho(me)
  const [firstDay, setFirstDay] = useState(todayIn())
  const [lastDay, setLastDay] = useState(todayIn())
  const [kind, setKind] = useState(LEAVE_KINDS[0]!)
  const [own, setOwn] = useState('')
  const save = useCreate(() => onDone(`${titleFor(kind, own, 'Отпуск')} — добавлено`))
  const submit = () => save.mutate([{ doctorId: who.doctorId, firstDay, lastDay, title: titleFor(kind, own, 'Отпуск'), emoji: kind.emoji }])
  return (
    <FormCard title="Отпуск или больничный" submit="Добавить" onSubmit={submit} onCancel={onCancel}
      error={errorText(save.error)} pending={save.isPending}>
      {who.field}
      <KindChips label="Что это" kinds={LEAVE_KINDS} kind={kind} onKind={setKind} />
      <div className="row timeoff-period">
        <label className="field"><span>С даты</span>
          <DateInput weekday value={firstDay} required onChange={(e) => { setFirstDay(e.target.value); if (lastDay < e.target.value) setLastDay(e.target.value) }} />
        </label>
        <label className="field"><span>По дату (включительно)</span>
          <DateInput weekday value={lastDay} min={firstDay} required onChange={(e) => setLastDay(e.target.value)} />
        </label>
      </div>
      <TitleField kind={kind} own={own} onOwn={setOwn} fallback="Отпуск" />
    </FormCard>
  )
}

/**
 * «＋ Занять время» (V352 бэкенда): один день, с–до, причина — собрание врача или ремонт кресла. В отличие от перерыва
 * поверх не запишет и сотрудник; если в это время уже есть записи — сервер ответит 409, их сначала переносят.
 * Кресло занимают руководитель и регистратура (кресло общее у врачей).
 */
export function NewBlock({ me, chairs, onDone, onCancel }: { me: Me; chairs: Chair[]; onDone: Done; onCancel: () => void }) {
  const client = useQueryClient()
  const who = useWho(me)
  const chairChoice = (me.admin || me.reception) && chairs.length > 0
  const [target, setTarget] = useState<'doctor' | 'chair'>('doctor')
  const [chairId, setChairId] = useState<number | null>(chairs[0]?.id ?? null)
  const [day, setDay] = useState(todayIn())
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('11:00')
  const [kind, setKind] = useState(BLOCK_KINDS[0]!)
  const [own, setOwn] = useState('')
  const [error, setError] = useState<string | null>(null)
  const onChair = chairChoice && target === 'chair'
  const save = useMutation<Schemas['TimeOffView'], ApiError, Schemas['TimeOffControllerBlockRequest']>({
    mutationFn: (body) => unwrap(api.POST('/api/time-off/block', { body })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['slots'] })
      onDone('Время занято — записать на него нельзя')
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['time-off'] }),
  })
  const submit = () => {
    if (endTime <= startTime) return setError('Конец — позже начала')
    setError(null)
    const title = titleFor(kind, own, 'Занято')
    save.mutate(onChair ? { chairId: chairId ?? chairs[0]?.id, day, startTime, endTime, title, emoji: kind.emoji }
      : { doctorId: who.doctorId, day, startTime, endTime, title, emoji: kind.emoji })
  }
  return (
    <FormCard title="Занять время" submit="Занять" onSubmit={submit} onCancel={onCancel}
      error={error ?? errorText(save.error)} pending={save.isPending}>
      {chairChoice && (
        <div className="segments" role="group" aria-label="Что занять">
          <button type="button" aria-pressed={target === 'doctor'} onClick={() => setTarget('doctor')}>Время врача</button>
          <button type="button" aria-pressed={target === 'chair'} onClick={() => setTarget('chair')}>Кресло</button>
        </div>
      )}
      {onChair ? (
        <label className="field"><span>Кресло</span>
          <Select value={chairId ?? chairs[0]?.id ?? ''} onChange={(e) => setChairId(Number(e.target.value))}>
            {chairs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </label>
      ) : who.field}
      <label className="field"><span>Дата</span>
        <DateInput weekday value={day} min={todayIn()} required onChange={(e) => setDay(e.target.value)} />
      </label>
      <div className="row">
        <label className="field"><span>С</span><TimeInput step={15} value={startTime} required onChange={setStartTime} /></label>
        <label className="field"><span>До</span><TimeInput step={15} value={endTime} required onChange={setEndTime} /></label>
      </div>
      <KindChips label="Причина" kinds={BLOCK_KINDS} kind={kind} onKind={setKind} />
      <label className="field"><span>{kind.title === OTHER ? 'Своя причина' : 'Причина — можно уточнить'}</span>
        <input value={own} maxLength={60} placeholder={kind.title === OTHER ? 'Занято' : kind.title} onChange={(e) => setOwn(e.target.value)} />
      </label>
      <p className="hint">{onChair ? 'У всех врачей этого кресла' : 'В расписании'} — штриховкой «{kind.emoji} {titleFor(kind, own, 'Занято')}». Поверх не запишет никто.</p>
    </FormCard>
  )
}
