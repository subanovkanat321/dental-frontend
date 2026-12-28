import { dateOf, timeOf, todayIn } from '../../lib/time'
import { plural } from '../../lib/plural'
import type { T } from '../i18n'

/** «в 11:00» — время приёма. */
export const atTime = (t: T, startAt: string) => t('paAt', { time: timeOf(startAt) })

/** Сколько дней до приёма (0 — сегодня). */
export function daysUntil(startAt: string, today = todayIn()): number {
  return Math.round((Date.parse(`${dateOf(startAt)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

/** «3 дня» — «3 күн». */
export const daysText = (t: T, n: number) => t(plural(n, 'paDay1', 'paDay2', 'paDay5'), { n })

/** «В среду, 30 декабря» посреди фразы — со строчной. */
export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
