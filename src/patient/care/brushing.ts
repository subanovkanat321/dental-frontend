import { addDays, todayIn } from '../../lib/time'

/**
 * Привычка «чистить 2 минуты» (2026-12-02): 4 четверти по 30 секунд и дни, когда пациент дочистил до конца. Дни — только
 * в этом телефоне (localStorage): это не медданные и не нужны клинике; нет хранилища (приватный режим) — таймер
 * работает, серия просто не копится.
 */
export const QUARTER_MS = 30_000
export const QUARTERS = 4
export const TOTAL_MS = QUARTER_MS * QUARTERS

const KEY = 'tish.brush.days'
/** Сколько дней помним: на серию и неделю точками хватает с запасом. */
const KEEP = 60

/** «2026-12-02» → сколько раз дочистил в этот день (утром и вечером — 2). */
export type BrushDays = Record<string, number>

export function loadDays(): BrushDays {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object') return {}
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>)
      .filter(([d, n]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof n === 'number' && n > 0)) as BrushDays
  } catch {
    return {}
  }
}

/** Дочистил до конца: +1 к сегодня (не больше 3 — счётчик, а не соревнование), старше {@link KEEP} дней — забываем. */
export function recordBrush(days: BrushDays, today = todayIn()): BrushDays {
  const from = addDays(today, -KEEP)
  const next: BrushDays = Object.fromEntries(Object.entries(days).filter(([d]) => d > from))
  next[today] = Math.min(3, (next[today] ?? 0) + 1)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Нет хранилища — серия не копится, таймер работает
  }
  return next
}

/** Серия: сколько дней подряд чистил, считая сегодня или — если сегодня ещё нет — со вчера (серия не «сгорает» утром). */
export function streakOf(days: BrushDays, today = todayIn()): number {
  let day = days[today] ? today : addDays(today, -1)
  let n = 0
  while (days[day]) {
    n++
    day = addDays(day, -1)
  }
  return n
}

/** Последние 7 дней, сегодня — последним: для точек недели. */
export function weekOf(days: BrushDays, today = todayIn()): { date: string; count: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6)
    return { date, count: days[date] ?? 0 }
  })
}

/** Какая четверть сейчас (0–3) по прошедшему времени. */
export function quarterAt(elapsedMs: number): number {
  return Math.min(QUARTERS - 1, Math.floor(elapsedMs / QUARTER_MS))
}
