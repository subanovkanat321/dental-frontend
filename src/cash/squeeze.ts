/** Больше стольких дней — складываем соседние: на плитке 150px столбик тоньше 3px не читается. */
const MAX_POINTS = 31

/** Ряд покороче: соседние дни складываются в равные группы (последняя может быть неполной). */
export function squeeze(values: number[]): number[] {
  const size = Math.ceil(values.length / MAX_POINTS)
  if (size <= 1) return values
  return Array.from({ length: Math.ceil(values.length / size) }, (_, k) => values.slice(k * size, (k + 1) * size).reduce((s, v) => s + v, 0))
}
