import { describe, expect, it } from 'vitest'

import { WISDOM } from '../content'
import { canalShift, molarStep, realWisdomAnchors, realWisdomPose, realWisdomRootGap, toWisdomLocal, wisdomCanalLine } from './realWisdom'
import { realTooth } from './realJaw'

describe('зуб мудрости на настоящей анатомии', () => {
  it('оси участка: 37 в начале, 36 спереди (x < 0), шаг моляров ~ 1 см', () => {
    expect(toWisdomLocal(realTooth(37)!.neck).map((v) => Math.abs(v)).every((v) => v < 1e-9)).toBe(true)
    expect(toWisdomLocal(realTooth(36)!.neck)[0]).toBeLessThan(0)
    expect(molarStep()).toBeGreaterThan(0.9)
    expect(molarStep()).toBeLessThan(1.4)
  })

  it('«близко к нерву» — корни касаются канала; остальные — не ближе 1,5 мм, канал на месте', () => {
    for (const { id } of WISDOM) {
      const gap = realWisdomRootGap(id)
      if (id === 'nerve') {
        expect(gap).toBeLessThan(0.05)
        expect(gap).toBeGreaterThan(-0.1)
      } else {
        expect(gap, id).toBeGreaterThanOrEqual(0.17)
        expect(canalShift(id)).toBe(0)
      }
    }
  })

  it('зуб мудрости — за 37 (x > 0); «в кости» — глубже прорезавшегося', () => {
    for (const { id } of WISDOM) expect(realWisdomPose(id).x).toBeGreaterThan(0.6)
    expect(realWisdomPose('impacted').y).toBeLessThan(realWisdomPose('vertical').y)
  })

  it('канал идёт от ветви вперёд, метка нерва — на нём', () => {
    const line = wisdomCanalLine()
    for (let i = 1; i < line.length; i++) expect(line[i]![0]).toBeLessThan(line[i - 1]![0])
    const a = realWisdomAnchors('vertical')
    expect(a.nerve[1]).toBeLessThan(a.bone[1] + 1)
    expect(a.w38[0]).toBeGreaterThan(a.w37[0])
  })
})
