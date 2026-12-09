import type { Schemas } from '../api/client'

type Forecast = Schemas['MonthForecastView']

/** Подсказка цели: прошлый месяц + 10 %, вверх до 10 000 сом — чтобы не вводить с нуля. */
export function suggestedGoal(lastMonthSom: number): number | null {
  if (lastMonthSom <= 0) return null
  return Math.ceil((lastMonthSom * 11) / 100_000) * 10_000
}

/** Сколько нужно в среднем в оставшийся рабочий день, чтобы дойти до цели (без записанного вперёд); 0 — уже хватает. */
export function perDayNeeded(f: Pick<Forecast, 'goalSom' | 'soFarSom' | 'bookedSom' | 'workDaysLeft'>): number {
  if (f.goalSom == null) return 0
  const left = f.goalSom - f.soFarSom - f.bookedSom
  if (left <= 0) return 0
  return f.workDaysLeft > 0 ? Math.ceil(left / f.workDaysLeft) : left
}
