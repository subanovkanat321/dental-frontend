import { describe, expect, it } from 'vitest'

import { spreadLabels, type LabelBox } from './labels'

/** Плашки пересекаются (с зазором gap)? */
function overlap(a: { x: number; y: number }, b: { x: number; y: number }, wa: number, ha: number, wb: number, hb: number, gap: number) {
  return Math.abs(a.x - b.x) < (wa + wb) / 2 + gap - 0.01 && Math.abs(a.y - b.y) < (ha + hb) / 2 + gap - 0.01
}

describe('spreadLabels — метки без наложения', () => {
  const dot = (x: number, y: number, visible = true, w = 34, h = 34): LabelBox => ({ x, y, w, h, visible })

  it('далёкие метки остаются на своих точках, без выносок', () => {
    const out = spreadLabels([dot(100, 100), dot(300, 100), dot(200, 300)], 800, 600)
    expect(out).toEqual([{ x: 100, y: 100, moved: false }, { x: 300, y: 100, moved: false }, { x: 200, y: 300, moved: false }])
  })

  it('кучка меток (как на скриншоте владельца: 1–4 на пятачке) расходится без наложений; сдвинутые — с выноской', () => {
    const items = [dot(735, 290), dot(822, 250), dot(802, 282), dot(720, 322), dot(722, 300, true, 70, 30)]
    const out = spreadLabels(items, 1300, 720, 6)
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        expect(overlap(out[i]!, out[j]!, items[i]!.w, items[i]!.h, items[j]!.w, items[j]!.h, 6), `${i} и ${j}`).toBe(false)
      }
    }
    expect(out.some((p) => p.moved)).toBe(true)
    // Далеко не уходят: метка остаётся рядом со своей частью
    for (const [i, p] of out.entries()) expect(Math.hypot(p.x - items[i]!.x, p.y - items[i]!.y)).toBeLessThan(90)
  })

  it('метки в одной точке тоже расходятся; ответ один и тот же (метки не дрожат)', () => {
    const items = [dot(200, 200), dot(200, 200), dot(200, 200), dot(200, 200)]
    const a = spreadLabels(items, 800, 600), b = spreadLabels(items, 800, 600)
    expect(a).toEqual(b)
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(overlap(a[i]!, a[j]!, 34, 34, 34, 34, 6)).toBe(false)
  })

  it('у края кадра метки не вылезают наружу; скрытые не мешают', () => {
    const items = [dot(5, 5), dot(10, 8), dot(12, 12, false)]
    const out = spreadLabels(items, 400, 300)
    for (const p of out.slice(0, 2)) {
      expect(p.x).toBeGreaterThanOrEqual(17)
      expect(p.y).toBeGreaterThanOrEqual(17)
    }
    expect(overlap(out[0]!, out[1]!, 34, 34, 34, 34, 6)).toBe(false)
    expect(out[2]!.moved).toBe(false)
  })
})
