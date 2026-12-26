import type { Schemas } from '../api/client'
import { nextMonth } from '../lib/time'

/**
 * Месяцы, когда действуют условия зарплаты: новые — с выбранного месяца, прошлые месяцы остаются при прежних. Границы считает
 * сервер (`termsFrom` / `termsUntil` в строке «Зарплаты», 'YYYY-MM'; нет — действуют всегда), здесь — только слова.
 */

type Period = Pick<Schemas['SalaryControllerSalaryRow'], 'termsFrom' | 'termsUntil'>

const MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const firstDay = (month: string) => new Date(`${month}-01T00:00:00Z`)

/** «ноябрь 2026» — «за», «по». */
export const monthTitle = (month: string) => MONTH.format(firstDay(month)).replace(' г.', '')

/** «ноября 2026» — «с», «до». Родительный падеж Intl даёт только рядом с числом: число отрезаем. */
export const monthOf = (month: string) => `${DAY_MONTH.format(firstDay(month)).replace(/^\d+\s/, '')} ${month.slice(0, 4)}`

/** «с декабря 2026» / «по ноябрь 2026» / «за ноябрь 2026» / «с сентября по ноябрь 2026»; без границ — ''. */
export function periodText({ termsFrom: from, termsUntil: until }: Period): string {
  if (from && until) {
    if (from === until) return `за ${monthTitle(from)}`
    const start = monthOf(from)
    return `с ${from.slice(0, 4) === until.slice(0, 4) ? start.slice(0, -5) : start} по ${monthTitle(until)}`
  }
  return from ? `с ${monthOf(from)}` : until ? `по ${monthTitle(until)}` : ''
}

/** Месяц, с которого действуют уже следующие условия: «с декабря 2026». */
export const nextTerms = (until: string) => `с ${monthOf(nextMonth(until))}`
