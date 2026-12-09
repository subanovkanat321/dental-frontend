import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'

type Appointment = Schemas['AppointmentView']

/**
 * Сколько пациент ждёт: отмечен «Пришёл», приём ещё не начат («В кресле» нет) — «ждёт 12 мин», с часа — «ждёт 1 ч 05 мин».
 * Меньше минуты — «только пришёл». Не ждёт (не пришёл, уже в кресле, приём не запланированный) — null.
 */
export function waitingText(a: Pick<Appointment, 'status' | 'arrivedAt' | 'inChairAt'>, now = Date.now()): string | null {
  if (a.status !== 'SCHEDULED' || !a.arrivedAt || a.inChairAt) return null
  const minutes = Math.max(0, Math.floor((now - Date.parse(a.arrivedAt)) / 60_000))
  if (minutes < 1) return 'только пришёл'
  if (minutes < 60) return `ждёт ${minutes} мин`
  return `ждёт ${Math.floor(minutes / 60)} ч ${String(minutes % 60).padStart(2, '0')} мин`
}

/**
 * «ждёт 12 мин» в блоке приёма «Дня». Свой таймер раз в минуту: блок приёма — memo и сам по часам не перерисовывается.
 * Долго (15 мин и больше) — янтарным, чтобы врач заметил.
 */
export function Waiting({ a }: { a: Pick<Appointment, 'status' | 'arrivedAt' | 'inChairAt'> }) {
  const [now, setNow] = useState(() => Date.now())
  const waiting = waitingText(a, now) != null
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [waiting])
  const text = waitingText(a, now)
  if (!text) return null
  const long = a.arrivedAt != null && now - Date.parse(a.arrivedAt) >= 15 * 60_000
  return <span className={`appt-waiting num${long ? ' long' : ''}`} title="С отметки «Пришёл»">{text}</span>
}
