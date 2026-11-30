import { ZONE } from '../lib/time'

/** «Доброе утро» с 5 до 12, «Добрый день» до 17, «Добрый вечер» до 23, ночью — «Доброй ночи» (часы по Бишкеку). */
export function welcomeWord(now: Date): string {
  const h = Number(new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (h >= 5 && h < 12) return 'Доброе утро'
  if (h >= 12 && h < 17) return 'Добрый день'
  if (h >= 17 && h < 23) return 'Добрый вечер'
  return 'Доброй ночи'
}
