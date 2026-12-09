import { addDays, dateOf, shortDate, slotInstant, todayIn } from '../lib/time'
import { DAY_LATE_MS, isLate } from '../lib/late'
import type { Lead, LeadStatus } from '../patients/leadsApi'

/**
 * «Не записался» (2026-11-30, владелец: «Обращения можно убрать… записывать их тоже на главной странице — просто без
 * даты, с пометкой, что позвонили, спросили, но не записались»). Обращение — та же воронка на сервере (lead), но
 * заводят его прямо в «Новой записи», а «кому перезвонить» видно строкой внизу дня в расписании.
 */

/** Что ответил человек: в «Новой записи» — первые четыре, в списке «📞 Перезвонить» ещё «Не дозвонились». */
export type Reason = 'price' | 'thinking' | 'callback' | 'later' | 'refused' | 'noanswer'

export const REASON_TITLE: Record<Reason, string> = {
  price: 'Спросил цену', thinking: 'Думает', callback: 'Перезвонить', later: 'Записать позже', refused: 'Отказался', noanswer: 'Не дозвонились',
}

/** «Записать позже» (бэкенд V383): к какому врачу, на какую услугу и примерно когда — в списке и при «Записать». */
export const NEW_LEAD_REASONS: Reason[] = ['price', 'thinking', 'callback', 'later', 'refused']
export const CALL_REASONS: Reason[] = ['noanswer', 'thinking', 'callback', 'refused']

/** «Перезвонить» без времени — в 10:00 по Бишкеку (начало рабочего дня: напоминание придёт ответственному). */
export const CALLBACK_MINUTES = 10 * 60

/** День «перезвонить» по умолчанию — завтра. */
export function defaultCallbackDay(today = todayIn()): string {
  return addDays(today, 1)
}

/**
 * Что уйдёт на сервер: статус, «перезвонить» и пояснение. «Спросил цену» — «Думает» с пометкой (в ленте пациента:
 * «Звонил 30 нояб: спросил цену, думает»); «Отказался» — комментарий становится причиной.
 */
export function outcome(reason: Reason, day: string, comment: string): { status: LeadStatus; callbackAt?: string; wish?: string; reason?: string } {
  const note = comment.trim()
  switch (reason) {
    case 'price': return { status: 'THINKING', wish: note ? `Спросил цену: ${note}` : 'Спросил цену' }
    case 'thinking': return { status: 'THINKING', wish: note || undefined }
    case 'callback': return { status: 'THINKING', callbackAt: slotInstant(day, CALLBACK_MINUTES), wish: note || undefined }
    // «Записать позже»: напомнить в примерный день, в 10:00 — позвонить и записать
    case 'later': return { status: 'THINKING', callbackAt: slotInstant(day, CALLBACK_MINUTES), wish: note || undefined }
    case 'noanswer': return { status: 'NO_ANSWER', callbackAt: slotInstant(day, CALLBACK_MINUTES) }
    case 'refused': return { status: 'REFUSED', reason: note || undefined }
  }
}

/** «завтра», «сегодня», «3 дек» — день «перезвонить» словами. */
export function dayWords(day: string, today = todayIn()): string {
  if (day === today) return 'сегодня'
  if (day === addDays(today, 1)) return 'завтра'
  if (day === addDays(today, 2)) return 'послезавтра'
  return shortDate(slotInstant(day, CALLBACK_MINUTES)).replace(/,.*$/, '')
}

/** Тост после сохранения: «Сохранено: перезвонить завтра», «Сохранено: спросил цену». */
export function savedText(reason: Reason, day: string, today = todayIn()): string {
  if (reason === 'callback' || reason === 'noanswer') return `Сохранено: перезвонить ${dayWords(day, today)}`
  if (reason === 'later') return `Сохранено: записать позже, напомним ${dayWords(day, today)}`
  return `Сохранено: ${REASON_TITLE[reason].toLowerCase()}`
}

const OPEN: ReadonlySet<LeadStatus> = new Set(['NEW', 'NO_ANSWER', 'THINKING'])

/**
 * Кому перезвонить в этот день расписания. Сегодня — «перезвонить» сегодня и просроченные (due от сервера) и новые без
 * «перезвонить» (раньше их считало число у «Обращений»); другой будущий день — открытые с «перезвонить» на него.
 * Прошлые дни — никого: просроченное уже в «сегодня». Сначала просроченные, дальше по времени.
 */
export function callbacksOn(leads: readonly Lead[], day: string, today = todayIn()): Lead[] {
  if (day < today) return []
  const list = leads.filter((l) => OPEN.has(l.status) && (day === today
    ? l.due || (l.status === 'NEW' && !l.callbackAt)
    : l.callbackAt != null && dateOf(l.callbackAt) === day))
  return list.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.callbackAt ?? '9').localeCompare(b.callbackAt ?? '9'))
}

/**
 * Обращение давно ждёт (lib/late.ts): «перезвонить» уже прошло или новое без итога больше суток — в списке тонкая красная
 * полоска, строка «📞 Перезвонить» внизу дня — красная.
 */
export function leadLate(l: Lead, now = Date.now()): boolean {
  return l.overdue || (l.status === 'NEW' && !l.callbackAt && isLate(l.createdAt, DAY_LATE_MS, now))
}

/** Кто это в строке: имя карточки, имя из обращения, номер. */
export function leadName(l: Lead, phone: (p: string) => string): string {
  return l.patientName ?? l.fullName ?? (l.phone ? phone(l.phone) : 'Без имени')
}

/** «Записать позже: Асанов Б. · Чистка · ~15 дек, после 18:00» — что пожелал; ничего не указано — null. */
export function laterText(l: Pick<Lead, 'wantDoctorName' | 'wantServiceName' | 'wantOn' | 'wantTime'>, today = todayIn()): string | null {
  const when = [l.wantOn ? `~${dayWords(l.wantOn, today)}` : null, l.wantTime].filter(Boolean).join(', ')
  const parts = [l.wantDoctorName, l.wantServiceName, when].filter(Boolean)
  return parts.length ? `Записать позже: ${parts.join(' · ')}` : null
}
