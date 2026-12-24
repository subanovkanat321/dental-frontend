import { addDays, weekStart } from '../lib/time'

export type CalendarView = 'month' | 'year'

const UTC = 'UTC'
const DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: UTC, weekday: 'short', day: 'numeric', month: 'long' })
const MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: UTC, month: 'long', year: 'numeric' })
const SHORT = new Intl.DateTimeFormat('ru-RU', { timeZone: UTC, month: 'short' })
const at = (date: string) => new Date(`${date}T12:00:00Z`)

/** '2026-12-24' → «чт, 24 декабря». */
export const dayName = (date: string) => DAY.format(at(date))
/** '2026-12' → «декабрь 2026». */
export const monthTitle = (month: string) => MONTH.format(at(`${month}-01`)).replace(' г.', '')
export const monthOf = (date: string) => date.slice(0, 7)

export function moveMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const total = y * 12 + m - 1 + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Год по сегодня, с понедельника: 53 столбика-недели. */
export const yearFrom = (today: string) => weekStart(addDays(today, -364))

/** Подписи месяцев над неделями: столбик, где стоит 1-е число. */
export function yearMonths(from: string, today: string): { key: string; title: string; column: number }[] {
  const out: { key: string; title: string; column: number }[] = []
  for (let m = moveMonth(monthOf(from), 1); m <= monthOf(today); m = moveMonth(m, 1)) {
    const days = Math.round((at(`${m}-01`).getTime() - at(from).getTime()) / 86_400_000)
    out.push({ key: m, title: SHORT.format(at(`${m}-01`)).replace('.', ''), column: Math.floor(days / 7) + 1 })
  }
  return out
}
