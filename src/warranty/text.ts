import { plural } from '../lib/plural'
import type { Warranty } from './api'

/** '2027-03-12' → «12.03.2027». День уже по Бишкеку — его считает сервер. */
export function dayText(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}

/** Срок гарантии словами: 12 → «1 год», 24 → «2 года», 60 → «5 лет», 6 → «6 мес.», 18 → «1 год 6 мес.». */
export function termText(months: number): string {
  const years = Math.floor(months / 12)
  const rest = months % 12
  return [years > 0 ? `${years} ${plural(years, 'год', 'года', 'лет')}` : '', rest > 0 ? `${rest} мес.` : ''].filter(Boolean).join(' ')
}

/**
 * Сколько осталось: 0 — «сегодня последний день», до двух месяцев — днями («ещё 12 дней»), дальше — месяцами и годами
 * («ещё 1 год 2 мес.»; месяц — примерно 30,4 дня: точная дата стоит рядом).
 */
export function leftText(daysLeft: number): string {
  if (daysLeft <= 0) return 'сегодня последний день'
  if (daysLeft < 60) return `ещё ${daysLeft} ${plural(daysLeft, 'день', 'дня', 'дней')}`
  return `ещё ${termText(Math.floor(daysLeft / 30.44))}`
}

/** Гарантия скоро закончится (меньше месяца) — строка жёлтая: пациента стоит позвать на осмотр до конца срока. */
export function endsSoon(w: Pick<Warranty, 'status' | 'daysLeft'>): boolean {
  return w.status === 'ACTIVE' && (w.daysLeft ?? 0) < 30
}

/** «Пломба · зуб 36» — что за работа, одной строкой. */
export function workTitle(w: Pick<Warranty, 'serviceName' | 'tooth'>): string {
  return w.tooth != null ? `${w.serviceName} · зуб ${w.tooth}` : w.serviceName
}

/** Варианты срока гарантии у услуги (в месяцах): полгода, год … десять лет. */
export const TERM_CHOICES = [3, 6, 12, 18, 24, 36, 60, 120]

/** Варианты с текущим значением: срок, заданный не из списка (через API), не пропадёт. */
export function termChoices(current?: number | null): number[] {
  return current == null || TERM_CHOICES.includes(current) ? TERM_CHOICES : [...TERM_CHOICES, current].sort((a, b) => a - b)
}
