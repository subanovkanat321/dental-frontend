import { describe, expect, it } from 'vitest'
import { realJawAnchors, realTooth, realToothTip } from './realJaw'

const ALL = [1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => q * 10 + n))

describe('настоящая челюсть (BodyParts3D)', () => {
  it('у каждого из 32 зубов есть ось, шейка и кончик; зубы мудрости — за седьмыми', () => {
    for (const fdi of ALL) {
      const t = realTooth(fdi)
      expect(t, String(fdi)).toBeTruthy()
      expect(Math.hypot(...t!.axis)).toBeCloseTo(1, 2)
    }
    for (const q of [1, 2, 3, 4]) {
      // восьмой зуб дальше седьмого от передних зубов (z — вперёд)
      expect(realTooth(q * 10 + 8)!.neck[2]).toBeLessThan(realTooth(q * 10 + 7)!.neck[2])
    }
  })

  it('верхние зубы смотрят коронкой вниз, нижние — вверх; левые зубы слева (x > 0)', () => {
    expect(realTooth(16)!.axis[1]).toBeLessThan(0)
    expect(realTooth(36)!.axis[1]).toBeGreaterThan(0)
    expect(realToothTip(26)[0]).toBeGreaterThan(0)
    expect(realToothTip(46)[0]).toBeLessThan(0)
  })

  it('метки нерва и кости — на нижней челюсти и не друг на друге, пазуха — над верхними зубами', () => {
    const a = realJawAnchors()
    expect(a.nerve[1]).toBeLessThan(0)
    expect(a.jawbone[1]).toBeLessThan(0)
    expect(Math.hypot(a.nerve[0] - a.jawbone[0], a.nerve[1] - a.jawbone[1], a.nerve[2] - a.jawbone[2])).toBeGreaterThan(1.5)
    expect(a.sinus[1]).toBeGreaterThan(realTooth(16)!.neck[1])
  })
})
