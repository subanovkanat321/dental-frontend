import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { waitingText } from './waiting'

type Appointment = Schemas['AppointmentView']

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
