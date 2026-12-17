import { slotInstant, todayIn } from '../lib/time'
import { useTasks, type Task } from '../tasks/api'

/** Зуб «под наблюдением» (ToothWatch.tsx): данные и формулы без интерфейса. */

/** Открытые задачи пациента про зубы: номер зуба → задача (у зуба одна — самая ранняя по сроку). */
export function useToothWatches(patientId: number): Map<number, Task> {
  const tasks = useTasks({ patientId })
  const out = new Map<number, Task>()
  for (const t of tasks.data ?? []) if (t.tooth != null && !out.has(t.tooth)) out.set(t.tooth, t)
  return out
}

export const WATCH_REASONS = ['Начальный кариес', 'Трещина эмали', 'Стираемость', 'Подвижность', 'Скол', 'После лечения'] as const
export const WATCH_PERIODS = [{ months: 1, text: '1 мес' }, { months: 3, text: '3 мес' }, { months: 6, text: '6 мес' }, { months: 12, text: '1 год' }] as const

/** Срок пересмотра: через months месяцев от сегодня (по Бишкеку), в 9:00. */
export function watchDue(months: number, today = todayIn()): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const total = m - 1 + months
  const year = y + Math.floor(total / 12), month = (total % 12) + 1
  // 31 января + 1 мес — последнее число февраля, а не 3 марта
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const date = `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
  return slotInstant(date, 9 * 60)
}

/** Название задачи: «Пересмотреть зуб 36: начальный кариес». */
export function watchTitle(number: number, reason: string): string {
  const r = reason.trim()
  return r ? `Пересмотреть зуб ${number}: ${r.charAt(0).toLowerCase()}${r.slice(1)}` : `Пересмотреть зуб ${number}`
}

/** Причина из названия задачи (то, что после двоеточия). */
export function watchReason(t: Task): string {
  const i = t.title.indexOf(': ')
  return i >= 0 ? t.title.slice(i + 2) : ''
}
