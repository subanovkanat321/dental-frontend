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
