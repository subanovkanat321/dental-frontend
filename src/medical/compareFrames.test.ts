import { describe, expect, it } from 'vitest'
import { compareFrames } from './beforeAfterDraw'

// Строку разметки проверяет бэкенд (CompareFrames.clean): рамки внутри картинки и одного размера
describe('compareFrames', () => {
  const parse = (s: string) => s.split(';').map((p) => p.split(',').map(Number))
  it.each([
    ['post', 'side'], ['portrait', 'side'], ['portrait', 'stack'], ['story', 'stack'],
  ] as const)('%s / %s: рамки равны и внутри картинки', (format, layout) => {
    for (const procedure of ['', 'Отбеливание']) {
      const s = compareFrames({ format, layout, procedure })
      expect(s).toMatch(/^\d{1,5},\d{1,5}(;\d{1,5},\d{1,5},\d{1,5},\d{1,5}){2}$/)
      const [[w, h], b, a] = parse(s) as [[number, number], number[], number[]]
      expect([b[2], b[3]]).toEqual([a[2], a[3]])
      for (const [x, y, bw, bh] of [b, a] as [number, number, number, number][]) {
        expect(x + bw).toBeLessThanOrEqual(w)
        expect(y + bh).toBeLessThanOrEqual(h)
      }
    }
  })
})
