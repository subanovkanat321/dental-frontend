import { useEffect } from 'react'

import type { Schemas } from '../api/client'
import { shortName } from '../lab/text'
import { dateOf, shortDay, timeOf } from '../lib/time'
import { useAppointmentAction } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']

/** Сколько держать тост: прочитать и успеть нажать «Открыть». */
const SHOW_MS = 8000

/** «Записано: пт 20 нояб, 13:00 · Бакыт Т.» — день по Бишкеку, пациент коротко. */
function bookedText(a: Appointment): string {
  const who = a.patient?.fullName ? ` · ${shortName(a.patient.fullName)}` : ''
  return `Записано: ${shortDay(dateOf(a.startAt))}, ${timeOf(a.startAt)}${who}`
}

/**
 * После «Записать» форма закрывается, а внизу — тост «Записано: пт 20 нояб, 13:00 · Бакыт Т. — Открыть» (UX-аудит
 * 2026-11-20): сетка снова на виду, а карточка записи — одним нажатием. Сам исчезает через 8 секунд.
 */
export function BookedToast({ appointment, onOpen, onClose }: { appointment: Appointment; onOpen: () => void; onClose: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onClose, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [appointment, onClose])
  return (
    <div className="booked-toast" role="status">
      <span className="booked-toast-text">{bookedText(appointment)}</span>
      <button type="button" className="link" onClick={onOpen}>Открыть</button>
      <button type="button" className="btn ghost small" aria-label="Скрыть" onClick={onClose}>✕</button>
    </div>
  )
}

/** Тот же тост без записи: «Сохранено: перезвонить завтра» после «Не записался» в «Новой записи». */
export function NoteToast({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onClose, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [text, onClose])
  return (
    <div className="booked-toast" role="status">
      <span className="booked-toast-text">{text}</span>
      <button type="button" className="btn ghost small" aria-label="Скрыть" onClick={onClose}>✕</button>
    </div>
  )
}

/** Что отметили из меню сетки: свежий приём (версия — для «Вернуть») и прежний статус. */
export type Marked = { appointment: Appointment; text: string; previous: Appointment['status'] }

/**
 * Отметили из меню «⋯» прямо в сетке (карточка закрыта) — тост «Приём состоялся · Бакыт Т. — Вернуть»: ошиблись блоком —
 * одно нажатие, без карточки. То же «Вернуть», что в карточке и в «Списке» (2026-12-28).
 */
export function MarkedToast({ marked, onClose }: { marked: Marked; onClose: () => void }) {
  const a = marked.appointment
  const action = useAppointmentAction(a)
  const failed = action.error != null
  useEffect(() => {
    // Не вышло вернуть — причину дают прочитать: закроют сами
    if (failed) return
    const t = window.setTimeout(onClose, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [marked, failed, onClose])
  return (
    <div className="booked-toast" role={failed ? 'alert' : 'status'}>
      <span className="booked-toast-text">{action.error?.message ?? `${marked.text}: ${timeOf(a.startAt)}${a.patient?.fullName ? ` · ${shortName(a.patient.fullName)}` : ''}`}</span>
      {!failed && (
        <button type="button" className="link" disabled={action.isPending}
          onClick={() => action.mutate({ kind: 'undo', body: { version: a.version, previousStatus: marked.previous } }, { onSuccess: onClose })}>Вернуть</button>
      )}
      <button type="button" className="btn ghost small" aria-label="Скрыть" onClick={onClose}>✕</button>
    </div>
  )
}
