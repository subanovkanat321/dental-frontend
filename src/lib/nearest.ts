import { addDays, dateOf, minutesOf, shortDay, timeOf, todayIn } from './time'

/**
 * «Ближайшее: завтра 11:30» (2026-12-09) — свободное время, которое сервер нашёл строке «Задач» или «Листа ожидания»:
 * «сегодня 11:30», «завтра 11:30», «пт 12 дек, 11:30».
 */
export function nearestText(at: string, now = new Date()): string {
  const day = dateOf(at)
  const today = todayIn(now)
  if (day === today) return `сегодня ${timeOf(at)}`
  if (day === addDays(today, 1)) return `завтра ${timeOf(at)}`
  return `${shortDay(day)}, ${timeOf(at)}`
}

/** День и минуты по Бишкеку для «Новой записи» (BookPreset) из времени UTC. */
export function presetAt(at: string): { date: string; minutes: number } {
  return { date: dateOf(at), minutes: minutesOf(at) }
}
