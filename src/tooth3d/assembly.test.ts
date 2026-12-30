import { KINDS, placesAt, stageOf, TURNS } from './assembly'
import { ASSEMBLY } from './assemblyTexts'
import { SCREW_TURNS } from './implantParts'

const sizes = { height: 0.5, stub: 0.2, screw: 1.1, crown: 0.9 }
const at = (p: number) => placesAt(p, sizes)

test('Собрано — всё на своих местах, врозь — части друг над другом и не касаются', () => {
  const done = at(1)
  for (const x of [done.abutment, done.screw, done.crown]) expect(x).toBeCloseTo(0)
  expect(done.turns).toBeCloseTo(TURNS)
  const apart = at(0)
  expect(apart.abutment).toBeGreaterThan(sizes.stub)
  expect(apart.screw - apart.abutment).toBeGreaterThan(sizes.screw)
  expect(apart.crown).toBeGreaterThan(apart.screw)
})

test('Порядок: сначала абатмент, потом винт, коронка — последней; части только опускаются', () => {
  let was = at(0)
  for (let p = 0.01; p <= 1.0001; p += 0.01) {
    const now = at(p)
    for (const k of ['abutment', 'screw', 'crown'] as const) expect(now[k]).toBeLessThanOrEqual(was[k] + 1e-9)
    if (now.turns > 0) expect(now.abutment).toBeCloseTo(0)
    if (stageOf(p) === 'crown') expect(now.turns).toBeCloseTo(TURNS)
    was = now
  }
})

test('Винт идёт по резьбе: за оборот опускается ровно на шаг', () => {
  const a = at(0.5), b = at(0.6)
  expect((a.screw - b.screw) / (b.turns - a.turns)).toBeCloseTo(sizes.screw / SCREW_TURNS)
})

test('Все формы и шаги подписаны на трёх языках', () => {
  for (const t of Object.values(ASSEMBLY)) {
    for (const k of KINDS) expect(t.kinds[k].every(Boolean)).toBe(true)
    expect(Object.values(t.stage).every(Boolean)).toBe(true)
  }
})
