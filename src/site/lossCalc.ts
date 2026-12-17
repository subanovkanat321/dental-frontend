/** Недель в месяце в среднем: 52 недели / 12 месяцев. */
const WEEKS_PER_MONTH = 52 / 12

/**
 * Потери клиники в месяц: (неявки + обращения без ответа в неделю) × средний чек × недель в месяце, округлено до сотни сом.
 * Отрицательное и пустое считаем нулём. Только деньги клиники — цен Tish здесь нет и не будет (правило маркетинга).
 */
export function monthlyLoss(noShowsPerWeek: number, missedPerWeek: number, averageCheck: number): number {
  const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)
  return Math.round(((n(noShowsPerWeek) + n(missedPerWeek)) * n(averageCheck) * WEEKS_PER_MONTH) / 100) * 100
}

/** Числа по умолчанию — примерные, клиника вводит свои. */
export const LOSS_DEFAULTS = { noShows: 3, missed: 5, check: 2500 } as const
