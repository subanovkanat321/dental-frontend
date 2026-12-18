import { describe, expect, it } from 'vitest'

import { calloutsAt, keyAt, movementAt, stairs } from './geometry/movementModel'
import { BRACES_STEPS, MOVE_CALLOUTS, MOVE_KEY } from './procedures'

/** «Как двигается зуб»: ход ролика по шагам — формулы, по которым рисует engine/movementScene.ts. */
describe('movementAt', () => {
  const frames = BRACES_STEPS.movement.flatMap((_, step) => [0, 0.25, 0.5, 0.75, 1].map((k) => ({ step, k, f: movementAt(step, k) })))

  it('шагов в ролике столько же, сколько подписей', () => {
    expect(BRACES_STEPS.movement).toHaveLength(5)
  })

  it('все величины — доли 0…1', () => {
    for (const { f } of frames) for (const v of Object.values(f)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
  })

  it('зуб едет только вперёд, пока стоят брекеты, и без скачков между шагами', () => {
    let last = 0
    for (const { step, k, f } of frames) {
      if (step < 4) expect(f.shift).toBeGreaterThanOrEqual(last - 1e-9)
      if (step < 4) last = f.shift
      if (k === 0 && step > 0) expect(Math.abs(f.shift - movementAt(step - 1, 1).shift)).toBeLessThan(1e-9)
    }
    expect(movementAt(0, 1).shift).toBe(0)
    expect(movementAt(3, 1).shift).toBeCloseTo(1)
  })

  it('кость перед зубом рассасывается раньше, чем он туда придёт; новая нарастает позади с отставанием', () => {
    for (const { step, f } of frames) {
      expect(f.reach).toBeGreaterThanOrEqual(f.shift - 1e-9)
      if (step < 4) expect(f.fill).toBeLessThanOrEqual(f.shift + 1e-9)
    }
    expect(movementAt(1, 1).fill).toBe(0)
    expect(movementAt(2, 1).fill).toBeGreaterThan(0)
  })

  it('последний шаг: брекеты сняли, связки тянут назад, ретейнер держит зуб на новом месте', () => {
    expect(movementAt(4, 0.3).pull).toBeGreaterThan(0.5)
    expect(movementAt(4, 0.35).shift).toBeLessThan(1)
    const end = movementAt(4, 1)
    expect(end).toMatchObject({ braces: 0, force: 0, retainer: 1, pull: 0, shift: 1 })
  })

  it('ступеньки: от 0 до 1, не назад', () => {
    let last = 0
    for (let k = 0; k <= 1; k += 0.01) { const v = stairs(k); expect(v).toBeGreaterThanOrEqual(last - 1e-9); last = v }
    expect(stairs(0)).toBe(0)
    expect(stairs(1)).toBeCloseTo(1)
  })
})

describe('выноски и легенда «Как двигается зуб»', () => {
  it('на каждом шаге — хотя бы одна выноска и один пункт легенды; выносок столько же, сколько подписей', () => {
    for (let step = 0; step < BRACES_STEPS.movement.length; step++) {
      expect(calloutsAt(step)).toHaveLength(MOVE_CALLOUTS.ru.length)
      expect(calloutsAt(step).some(Boolean), `шаг ${step}`).toBe(true)
      expect(keyAt(step).length).toBeGreaterThan(0)
      for (const i of keyAt(step)) expect(i).toBeLessThan(MOVE_KEY.ru.length)
    }
    expect(MOVE_CALLOUTS.ky).toHaveLength(MOVE_CALLOUTS.ru.length)
  })

  it('подписи по смыслу шага: рассасывание — пока зуб едет, новая кость — с третьего шага, связки и ретейнер — в конце', () => {
    expect(calloutsAt(0)[0]).toBe(true)
    expect(calloutsAt(1)[1]).toBe(true)
    expect(calloutsAt(2)[2]).toBe(true)
    expect(calloutsAt(4)[3] && calloutsAt(4)[4]).toBe(true)
    expect(calloutsAt(4)[1]).toBe(false)
  })
})
