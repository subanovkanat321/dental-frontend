import { addDays, dateOf, shortDate, timeOf, todayIn } from '../lib/time'

/**
 * Когда пришло уведомление — коротко, по Бишкеку: «только что», «5 мин назад», «2 ч назад» (до 6 часов), дальше —
 * «сегодня в 9:30», «вчера в 18:30», «12 ноя, 14:05».
 */
export function ago(instant: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(instant).getTime()) / 60_000)
  if (minutes < 1) return 'только что'
  if (minutes < 60) return `${minutes} мин назад`
  if (minutes < 6 * 60) return `${Math.floor(minutes / 60)} ч назад`
  const day = dateOf(instant)
  const today = todayIn(now)
  if (day === today) return `сегодня в ${timeOf(instant)}`
  if (day === addDays(today, -1)) return `вчера в ${timeOf(instant)}`
  return shortDate(instant, true)
}
