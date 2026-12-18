import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'

type Row = Schemas['BirthdaysRow']

export const BIRTHDAYS_KEY = ['birthdays']

/** Именинники сегодня (по Бишкеку): действующие пациенты с датой рождения в карточке. Считает сервер. */
export function useBirthdays(enabled = true) {
  return useQuery({
    queryKey: BIRTHDAYS_KEY,
    queryFn: () => unwrap(api.GET('/api/birthdays/today')),
    enabled,
    staleTime: 5 * 60_000,
  })
}

/** Сколько ещё не поздравили. */
export function notGreeted(rows: Row[] | undefined): number {
  return (rows ?? []).filter((r) => !r.greetedAt).length
}

/** Именинники за период (по Бишкеку): «Неделя», «Месяц», «Скоро» (limit — ближайшие). В URL — только даты. */
export function useBirthdayRange(from: string, to: string, limit?: number) {
  return useQuery({
    queryKey: [...BIRTHDAYS_KEY, 'range', from, to, limit ?? null],
    queryFn: () => unwrap(api.GET('/api/birthdays', { params: { query: { from, to, limit } } })),
    staleTime: 5 * 60_000,
  })
}

/**
 * «Скоро» — бейдж у дней рождения в ближайшие столько дней: до 6 включительно, как вкладка «Неделя» (сегодня + 6;
 * 2026-12-18 — было 7, и «скоро · через 7 дней» не попадал в «Неделю»).
 */
export const SOON_DAYS = 6
/**
 * Когда: «сегодня», «завтра», «скоро · через 3 дня» (до {@link SOON_DAYS} дней), «через 12 дней»; прошедшие в этом месяце —
 * «вчера», «было 5 дней назад».
 */
export function whenText(days: number): { text: string; tone: 'today' | 'soon' | 'later' | 'past' } {
  const n = Math.abs(days)
  const dn = `${n} ${plural(n, 'день', 'дня', 'дней')}`
  if (days === 0) return { text: 'сегодня', tone: 'today' }
  if (days === 1) return { text: 'скоро · завтра', tone: 'soon' }
  if (days > 1 && days <= SOON_DAYS) return { text: `скоро · через ${dn}`, tone: 'soon' }
  if (days > SOON_DAYS) return { text: `через ${dn}`, tone: 'later' }
  if (days === -1) return { text: 'было вчера', tone: 'past' }
  return { text: `было ${dn} назад`, tone: 'past' }
}

/** Текущий месяц и 11 следующих: 'YYYY-MM'. Прошедшие месяцы этого года — уже следующего года (ближайший день рождения). */
export function monthsAhead(today: string): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number]
  return Array.from({ length: 12 }, (_, i) => {
    const total = y * 12 + (m - 1) + i
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
  })
}

/** «исполняется 30» сегодня, «исполнится 30» впереди, «исполнилось 30» — уже было. Число не отрывается от слова (неразрывный пробел). */
export function ageText(age: number, days = 0): string {
  return `${days > 0 ? 'исполнится' : days < 0 ? 'исполнилось' : 'исполняется'}\u00a0${age}`
}
