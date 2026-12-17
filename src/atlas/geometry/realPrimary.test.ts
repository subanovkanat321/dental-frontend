import { describe, expect, it } from 'vitest'

import { primaryMatrix, primaryShape, primaryTooth, realTooth } from './realJaw'

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
const SLOTS = [1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5].map((n) => q * 10 + n))

/** Молочные зубы на 3D-карте ребёнка: своих моделей нет — уменьшенные постоянные аналоги на местах 1–5. */
describe('молочные зубы (уменьшенные постоянные)', () => {
  it('резцы и клык — тот же зуб меньше, молочные моляры — из «шестёрки» той же четверти; на местах 6–8 молочных нет', () => {
    expect(primaryShape(11)).toEqual({ from: 11, scale: 0.76 })
    expect(primaryShape(53)).toBeNull()
    expect(primaryShape(13)).toEqual({ from: 13, scale: 0.8 })
    expect(primaryShape(14)).toEqual({ from: 16, scale: 0.66 })
    expect(primaryShape(45)).toEqual({ from: 46, scale: 0.76 })
    expect(primaryShape(26)).toBeNull()
    expect(primaryShape(38)).toBeNull()
  })

  it('на каждом из 20 мест молочный зуб меньше постоянного и стоит на своём месте дуги, коронкой туда же', () => {
    for (const slot of SLOTS) {
      const own = realTooth(slot)!
      const kid = primaryTooth(slot)
      expect(kid, String(slot)).toBeTruthy()
      expect(primaryMatrix(slot)).toHaveLength(16)
      expect(Math.hypot(...kid!.axis)).toBeCloseTo(1, 5)
      // Шейка рядом со своим местом (меньше ширины зуба, 1 = 9 мм), а не у «шестёрки»
      expect(dist(kid!.neck, own.neck), String(slot)).toBeLessThan(0.45)
      // Ось — почти как у постоянного зуба на этом месте (верхние коронкой вниз, нижние вверх)
      const dot = kid!.axis[0] * own.axis[0] + kid!.axis[1] * own.axis[1] + kid!.axis[2] * own.axis[2]
      expect(dot, String(slot)).toBeGreaterThan(0.95)
      expect(kid!.crownH).toBeLessThan(own.crownH * (slot % 10 >= 4 ? 1.1 : 0.85))
      expect(kid!.rootLen).toBeLessThan(realTooth(primaryShape(slot)!.from)!.rootLen)
    }
  })

  it('молочный моляр уже «шестёрки»: 54 меньше 55', () => {
    const six = realTooth(16)!
    const width = (t: NonNullable<ReturnType<typeof primaryTooth>>) => t.crownH
    expect(width(primaryTooth(14)!)).toBeLessThan(width(primaryTooth(15)!))
    expect(primaryTooth(15)!.crownH).toBeCloseTo(six.crownH * 0.76, 5)
    // Каналы молочного моляра — три корня «шестёрки», перенесённые на место 55
    expect(primaryTooth(15)!.canals).toHaveLength(six.canals.length)
  })
})
