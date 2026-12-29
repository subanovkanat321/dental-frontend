import { describe, expect, it } from 'vitest'

import { abutmentBody, implantBody } from '../../tooth3d/implantParts'
import { EVEN_TEETH } from './even.gen'

describe('Ровная челюсть «Зубов в 3D»', () => {
  const row = (q: number) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => EVEN_TEETH[q * 10 + n]!)

  it('правая сторона целиком — левую рисует зеркало', () => {
    expect(Object.keys(EVEN_TEETH).map(Number).sort()).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 41, 42, 43, 44, 45, 46, 47, 48])
    for (const t of Object.values(EVEN_TEETH)) expect(t.neck[0]).toBeLessThan(0)
  })

  it('дуга ровная: каждый следующий зуб дальше от середины и глубже (резцы — почти вровень), шейки соседей не ближе и не дальше зуба', () => {
    for (const teeth of [row(1), row(4)]) {
      teeth.slice(1).forEach((t, i) => {
        const p = teeth[i]!
        expect(t.neck[0]!).toBeLessThan(p.neck[0]! + 0.05)
        expect(t.neck[2]!).toBeLessThan(p.neck[2]! + 0.1)
        const gap = Math.hypot(t.neck[0]! - p.neck[0]!, t.neck[2]! - p.neck[2]!)
        expect(gap).toBeGreaterThan(0.4)
        expect(gap).toBeLessThan(1.4)
      })
    }
  })

  it('верхние зубы над смыканием, нижние — под ним', () => {
    for (const t of row(1)) expect(t.neck[1]).toBeGreaterThan(0)
    for (const t of row(4)) expect(t.neck[1]).toBeLessThan(0)
  })

  it('имплант — вниз от шейки, абатмент — вверх', () => {
    const body = implantBody(1.2, 0.24), top = abutmentBody(0.5, 0.24)
    body.computeBoundingBox()
    top.computeBoundingBox()
    expect(body.boundingBox!.min.y).toBeCloseTo(-1.2)
    expect(body.boundingBox!.max.y).toBeCloseTo(0)
    expect(top.boundingBox!.min.y).toBeGreaterThan(0)
  })
})
