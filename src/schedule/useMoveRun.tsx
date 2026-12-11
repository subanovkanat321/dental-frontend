import { useState } from 'react'

import { dateOf, minutesOf, timeOf } from '../lib/time'
import { dayGridKey, useDayMove, type DayMove } from './useDayMove'

/** Что сказать после переноса: удачно — тихо, с «Вернуть как было»; отказ сервера — заметно (alert). */
type Notice = { tone: 'ok' | 'error'; text: string; undo?: DayMove; date?: string }

/**
 * Перенос мышью и ответ о нём — общий для сетки «Дня» (useDayDrag) и «Списка» (useListDrag): тот же /reschedule
 * или /transfer (useDayMove), та же строка «Перенесено на 11:30 (было: 10:00)» / «Передано: …» с «↩ Вернуть как было»;
 * 409 (занято, приём изменили) — блок возвращается, строка «Не перенесли: …» заметно (alert).
 */
export function useMoveRun({ date, doctors, keyOf = dayGridKey }: {
  date: string
  doctors: { id: number; fullName?: string }[]
  keyOf?: (date: string, doctorId: number) => readonly unknown[]
}) {
  const [current, setNotice] = useState<Notice | null>(null)
  // Ушли на другой день — ответ о переносе прошлого дня больше не показываем
  const notice = current && current.date === date ? current : null
  const move = useDayMove(date, keyOf)
  const nameOf = (id: number) => doctors.find((d) => d.id === id)?.fullName ?? 'другой врач'

  const run = (m: DayMove, back: boolean) => {
    setNotice(null)
    const was = m.appointment
    const show = (n: Notice) => setNotice({ ...n, date })
    move.mutate(m, {
      onSuccess: (a) => show(back
        ? { tone: 'ok', text: `Вернули как было: ${timeOf(a.startAt)}${a.doctorId !== was.doctorId ? `, ${nameOf(a.doctorId)}` : ''}` }
        : {
          tone: 'ok',
          text: a.doctorId !== was.doctorId
            ? `Передано: ${nameOf(a.doctorId)}, ${timeOf(a.startAt)} (было: ${nameOf(was.doctorId)}, ${timeOf(was.startAt)}) — напомните пациенту заново`
            : `Перенесено на ${timeOf(a.startAt)} (было: ${timeOf(was.startAt)}) — напомните пациенту заново`,
          undo: { appointment: a, date: dateOf(was.startAt), minutes: minutesOf(was.startAt), doctorId: was.doctorId },
        }),
      onError: (e) => show({ tone: 'error', text: `${back ? 'Не вернули' : 'Не перенесли'}: ${e.message}` }),
    })
  }

  const view = notice && (
    <p className={`week-notice day-drag-notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
      {notice.text}
      {notice.undo && (
        <button type="button" className="link week-undo" disabled={move.isPending} onClick={() => run(notice.undo!, true)}>↩ Вернуть как было</button>
      )}
      <button type="button" className="link day-drag-close" aria-label="Скрыть" onClick={() => setNotice(null)}>✕</button>
    </p>
  )
  const pendingId = move.isPending ? move.variables?.appointment.id : undefined
  return { run, notice: view, pendingId }
}
