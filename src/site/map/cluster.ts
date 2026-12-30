/** Место на карте. tone — цвет метки: клиника Tish, другая стоматология, магазин, лаборатория или склад. */
export type Spot = { key: string; tone: 'tish' | 'other' | 'shop' | 'lab'; name: string; lat: number; lon: number }

export type Group<S> = { x: number; y: number; items: S[] }

/**
 * Метки, которые на экране налезли бы друг на друга, — в один кружок с числом. x и y — точки экрана при этом масштабе. Клиники
 * Tish идут первыми: кружок встаёт на первую из них, а не на случайного соседа.
 */
export function groups<S extends Spot>(spots: readonly S[], project: (s: S) => { x: number; y: number }, near: number): Group<S>[] {
  const out: Group<S>[] = []
  for (const s of [...spots].sort((a, b) => Number(b.tone === 'tish') - Number(a.tone === 'tish'))) {
    const { x, y } = project(s)
    const home = out.find((g) => Math.abs(g.x - x) < near && Math.abs(g.y - y) < near)
    if (home) home.items.push(s)
    else out.push({ x, y, items: [s] })
  }
  return out
}

/** Где открыть карту: там, где мест больше всего (≈ город), а не посередине страны между Бишкеком и Ошем. */
export function busiest<S extends Spot>(spots: readonly S[], reach = 0.25): S[] {
  let best: S[] = []
  for (const s of spots) {
    if (best.includes(s)) continue
    const around = spots.filter((o) => Math.abs(o.lat - s.lat) < reach && Math.abs(o.lon - s.lon) < reach)
    if (around.length > best.length) best = around
  }
  return best
}
