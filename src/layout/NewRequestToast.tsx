import { useEffect, useRef, useState } from 'react'

import { setRequestsOpen } from '../schedule/requestsOpen'

/** Сколько держать тост: прочитать и успеть нажать «Посмотреть» (как «Записано: …» — schedule/BookedToast). */
const SHOW_MS = 10_000

/**
 * «🆕 Новая заявка на запись — Посмотреть» внизу экрана, когда заявок стало больше, пока CRM открыта (число опрашивается
 * раз в минуту — patients/requestCount.ts). Без звука. Первое число после входа — не «новое»: о нём говорят плашка в
 * «Расписании», красное число и заголовок вкладки. «Посмотреть» — в «Расписание», список заявок под плашкой раскрыт.
 */
export function NewRequestToast({ count, onOpen }: { count: number | undefined; onOpen: () => void }) {
  const previous = useRef<number | undefined>(undefined)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (count === undefined) return
    if (previous.current !== undefined && count > previous.current) setShown(count - previous.current)
    else if (count === 0) setShown(0)
    previous.current = count
  }, [count])
  useEffect(() => {
    if (!shown) return
    const t = window.setTimeout(() => setShown(0), SHOW_MS)
    return () => window.clearTimeout(t)
  }, [shown])
  if (!shown) return null
  return (
    <div className="booked-toast new-request-toast" role="status">
      <span className="booked-toast-text">🆕 {shown > 1 ? `Новые заявки на запись: ${shown}` : 'Новая заявка на запись'}</span>
      <button type="button" className="link" onClick={() => { setShown(0); setRequestsOpen(true); onOpen() }}>Посмотреть</button>
      <button type="button" className="btn ghost small" aria-label="Скрыть" onClick={() => setShown(0)}>✕</button>
    </div>
  )
}
