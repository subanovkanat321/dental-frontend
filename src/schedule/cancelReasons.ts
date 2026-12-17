import type { Schemas } from '../api/client'

export type CancelReason = NonNullable<Schemas['AppointmentView']['cancelReason']>

/**
 * Причины отмены и неявки (V235) — слова для карточки, листа выбора и «Аналитики». Пациентам их не показываем.
 * PATIENT ставит сервер сам, когда пациент отменяет в боте или Mini App; сотрудник его не выбирает.
 */
export const REASON_TEXT: Record<CancelReason, string> = {
  CHANGED_MIND: 'Передумал',
  DUPLICATE: 'Дубль записи',
  ILL: 'Заболел',
  OTHER_TIME: 'Перенёс на другое время',
  CLINIC: 'Клиника отменила',
  OTHER: 'Другое',
  PATIENT: 'Пациент отменил сам',
}

/** Что предлагать: у неявки «Клиника отменила» не бывает. */
export const CANCEL_CHOICES: CancelReason[] = ['CHANGED_MIND', 'DUPLICATE', 'ILL', 'OTHER_TIME', 'CLINIC', 'OTHER']
export const NO_SHOW_CHOICES: CancelReason[] = ['CHANGED_MIND', 'ILL', 'OTHER_TIME', 'DUPLICATE', 'OTHER']

/** «Отменён · дубль записи», «Неявка · заболел — уехал в Ош»; причины нет — null. */
export function reasonLine(a: Pick<Schemas['AppointmentView'], 'status' | 'cancelReason' | 'cancelNote'>): string | null {
  if (!a.cancelReason || (a.status !== 'CANCELLED' && a.status !== 'NO_SHOW')) return null
  const word = a.status === 'CANCELLED' ? 'Отменён' : 'Неявка'
  const reason = REASON_TEXT[a.cancelReason].toLowerCase()
  return `${word} · ${reason}${a.cancelNote ? ` — ${a.cancelNote}` : ''}`
}

export type NextStep = NonNullable<Schemas['AppointmentRequestsChangeStatus']['next']>

/**
 * Что дальше после отмены или неявки (2026-12-07) — в том же окне, что и причина. Делает сервер той же транзакцией:
 * задача «Перезвонить» через 7 дней в 10:00 или строка листа ожидания к тому же врачу.
 */
export const NEXT_STEP_TEXT: Record<NextStep, string> = {
  NONE: 'Ничего',
  CALL_BACK: 'Перезвонить через 7 дней',
  WAITLIST: 'В лист ожидания',
}

export const NEXT_STEPS: NextStep[] = ['NONE', 'CALL_BACK', 'WAITLIST']

/** Подпись под отменой: «Запись отменена · задача «Перезвонить» через 7 дней». */
export function withNextStep(label: string, next: NextStep): string {
  if (next === 'CALL_BACK') return `${label} · задача «Перезвонить» через 7 дней`
  if (next === 'WAITLIST') return `${label} · пациент в листе ожидания`
  return label
}

/**
 * Галочка «Сообщить пациенту» в окне отмены (2026-12-17): отменяют подтверждённую запись, а не заявку (о ней бот
 * пишет сам) и не неявку, и приём ещё впереди. Решает и сервер — эта проверка только прячет лишнюю галочку.
 */
export function notifiesPatient(a: { status: string; startAt: string }, kind: 'CANCELLED' | 'NO_SHOW', now = Date.now()): boolean {
  return kind === 'CANCELLED' && a.status === 'SCHEDULED' && new Date(a.startAt).getTime() > now
}
