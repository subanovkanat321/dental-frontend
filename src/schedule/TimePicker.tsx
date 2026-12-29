import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { api, unwrap } from '../api/client'
import { timeOf, workHours } from '../lib/time'
import { TimeInput } from '../layout/TimeInput'

/** Части дня в сетке времени: до обеда, после обеда, после работы. */
const PARTS = [
  { name: 'Утро', from: '00:00', to: '12:00' },
  { name: 'День', from: '12:00', to: '17:00' },
  { name: 'Вечер', from: '17:00', to: '24:00' },
]

function endText(time: string, duration: number): string {
  const [h, m] = time.split(':').map(Number)
  const end = (h ?? 0) * 60 + (m ?? 0) + duration
  return `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
}

/**
 * Время приёма — одно маленькое поле (владелец 2026-11-30: «сделай маленький дропдаун для времени с возможностью
 * вручную поменять» — лента чипов уходила вправо). Нажали — панель TimeInput: сверху «Свободно» (начала из
 * /api/slots под длительность), ниже часы врача в этот день и минуты; на компьютере время можно и набрать цифрами
 * («1530»). Под полем — сколько свободного или «Свободного времени нет»/выходной. При переносе старое время самого
 * приёма считается свободным (exclude). «Время занято» (error) — свободное перечитывается.
 * {@code notBefore} — раньше нельзя (2026-11-30: запись и перенос в прошлое — нет, earliestTime): прошедшие начала не
 * предлагаем; '24:00' — день прошёл, выбрать нечего.
 */
export function TimePicker({ date, doctorId, duration, exclude, value, onChange, error, notBefore, grid = false }: {
  date: string
  doctorId: number
  duration: number
  exclude?: number
  value: string
  onChange: (time: string) => void
  error?: string | null
  /** 'HH:MM' — раньше выбрать нельзя; '24:00' — день уже прошёл */
  notBefore?: string
  /** Свободное время сразу кнопками по частям дня — «Новая запись» на компьютере, где есть место (2026-12-28) */
  grid?: boolean
}) {
  const slots = useQuery({
    queryKey: ['slots', date, doctorId, duration, exclude ?? null],
    queryFn: () => unwrap(api.GET('/api/slots', { params: { query: { date, doctorId, duration, exclude } } })),
    enabled: Boolean(date),
  })
  const { refetch } = slots
  useEffect(() => {
    if (error) void refetch()
  }, [error, refetch])
  const starts = (slots.data?.starts ?? []).map(timeOf).filter((t) => !notBefore || t >= notBefore)
  const dayPast = notBefore === '24:00'
  const dayOff = slots.data?.workingDay === false

  return (
    <div className="field time-field">
      <span>Время</span>
      {error && <p className="error" role="alert">{error}</p>}
      {dayPast ? <p className="hint past-day">День уже прошёл — выберите сегодня или позже</p> : (
        <TimeInput aria-label="Время" value={value} onChange={onChange} min={notBefore} className="time-small"
          hours={dayOff ? undefined : workHours(slots.data?.workStart, slots.data?.workEnd)} free={starts} />
      )}
      {grid && !dayPast && starts.length > 0 && (
        <div className="time-grid">
          <p className="hint small time-free">Свободно: выберите время</p>
          {PARTS.map(({ name, from, to }) => ({ name, times: starts.filter((t) => t >= from && t < to) })).filter((p) => p.times.length).map((p) => (
            <div key={p.name}>
              <span id={`tg-${p.name}`}>{p.name}</span>
              <div role="group" aria-labelledby={`tg-${p.name}`}>
                {p.times.map((t) => <button key={t} type="button" className="chip num" aria-pressed={t === value} onClick={() => onChange(t)}>{t}</button>)}
              </div>
            </div>
          ))}
        </div>
      )}
      {!dayPast && !(grid && starts.length > 0) && (
        slots.isPending ? null
          : slots.error ? <p className="error">{slots.error.message}</p>
            : <p className="hint small time-free">{starts.length > 0
              ? `Свободно: ${starts[0]}${starts.length > 1 ? ` … ${starts[starts.length - 1]}` : ''} — нажмите на время`
              : dayOff ? `${slots.data?.dayOff?.title ?? 'Выходной'} — время можно поставить вручную` : 'Свободного времени нет — можно поставить вручную'}</p>
      )}
      {value && <p className="hint appt-end">Приём: {value}–{endText(value, duration)}</p>}
    </div>
  )
}
