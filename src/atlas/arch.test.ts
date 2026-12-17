import { archFrame, boneSection, MENTAL_S } from './geometry/boneModel'
import {
  ARCH_IDS, ARCH_PLANS, archSinus, archZygoma, implantAxis, implantSamples, insideEllipsoid, muTop, nerveClearance, stepOf,
} from './geometry/archModel'
import { ARCH_INFO, ARCH_STEPS, BRACES_STEPS, ORTHO_INFO } from './procedures'
import { ORTHO_VIEWS, crowdedPose, normalPose, alignAt, BRACKET_TEETH, labialZ } from './geometry/orthoModel'

/** Длина дуги s (мм) точки на дуге — ищем ближайшую. */
function sOf(p: readonly [number, number, number], upper: boolean): number {
  let best = 0, d = Infinity
  for (let s = -60; s <= 60; s += 0.25) {
    const f = archFrame(s, upper)
    const dd = Math.hypot(f.x - p[0], f.z - p[2])
    if (dd < d) { d = dd; best = s }
  }
  return best
}

describe('«Импланты»: типовые схемы', () => {
  it('у каждого сценария есть шаги с подписями ru/ky и описание', () => {
    for (const id of ARCH_IDS) {
      expect(ARCH_STEPS[id].length, id).toBe(ARCH_PLANS[id].steps.length)
      for (const s of ARCH_STEPS[id]) { expect(s.ru.length).toBeGreaterThan(8); expect(s.ky.length).toBeGreaterThan(8) }
      expect(ARCH_INFO[id].ru.text).toMatch(/КТ|снимк/)
    }
  })

  it('нижние импланты не задевают канал с нервом', () => {
    for (const id of ['all4-lower', 'all6', 'bar', 'locator'] as const) {
      for (const i of ARCH_PLANS[id].implants) expect(nerveClearance(i), `${id} ${i.fdi}`).toBeGreaterThan(0.05)
    }
  })

  it('All-on-4 снизу: наклонные ~35°, верхушка перед подбородочным отверстием', () => {
    const tilted = ARCH_PLANS['all4-lower'].implants.filter((i) => i.tilt > 0)
    expect(tilted).toHaveLength(2)
    for (const i of tilted) {
      expect(Math.abs(sOf(i.apex, false))).toBeLessThan(MENTAL_S - 2)
      expect(Math.abs(sOf(i.platform, false))).toBeGreaterThan(MENTAL_S)
      const { dir } = implantAxis(i)
      expect(Math.acos(-dir[1]) * 180 / Math.PI).toBeCloseTo(35, 0)
    }
  })

  it('импланты — в кости: верхушка не ниже (выше) края кости', () => {
    for (const id of ARCH_IDS) {
      const plan = ARCH_PLANS[id]
      for (const i of plan.implants.filter((x) => !x.zygoma)) {
        const b = boneSection(sOf(i.apex, plan.upper), plan.upper)
        if (plan.upper) expect(i.apex[1]).toBeLessThan(b.bottom)
        else expect(i.apex[1]).toBeGreaterThan(b.bottom + 0.3)
      }
    }
  })

  it('верхние импланты обходят пазуху; скуловые — верхушкой в скуловой кости', () => {
    for (const id of ['all4-upper', 'zygoma'] as const) {
      for (const i of ARCH_PLANS[id].implants.filter((x) => !x.zygoma)) {
        for (const p of implantSamples(i)) {
          expect(insideEllipsoid(p, archSinus(), 1, 0.05) || insideEllipsoid(p, archSinus(), -1, 0.05), `${id} ${i.fdi}`).toBe(false)
        }
      }
    }
    const zyg = ARCH_PLANS.zygoma.implants.filter((i) => i.zygoma)
    expect(zyg).toHaveLength(2)
    for (const i of zyg) {
      const side = i.apex[0] > 0 ? 1 : -1
      expect(insideEllipsoid(i.apex, archZygoma(), side)).toBe(true)
      // Скуловой имплант длинный: ~35–50 мм
      expect(implantAxis(i).length * 9).toBeGreaterThan(33)
      expect(implantAxis(i).length * 9).toBeLessThan(55)
    }
  })

  it('мультиюнит — над платформой со стороны протеза; шаги сценария по порядку', () => {
    const p = ARCH_PLANS['all4-lower']
    for (const i of p.implants) expect(muTop(i, false)[1]).toBeGreaterThan(i.platform[1])
    expect(stepOf(p, (a) => a.kind === 'mu')).toBeLessThan(stepOf(p, (a) => a.kind === 'prosthesis'))
    expect(stepOf(p, (a) => a.kind === 'prosthesis')).toBeLessThan(stepOf(p, (a) => a.kind === 'screws'))
    expect(stepOf(ARCH_PLANS.bar, (a) => a.kind === 'bar')).toBe(2)
  })
})

describe('брекеты и элайнеры', () => {
  it('шаги и описание на двух языках', () => {
    for (const id of ORTHO_VIEWS) {
      expect(BRACES_STEPS[id].length).toBeGreaterThanOrEqual(4)
      for (const s of BRACES_STEPS[id]) expect(s.ky.length).toBeGreaterThan(8)
      expect(ORTHO_INFO[id].ru.text.length).toBeGreaterThan(40)
    }
  })

  it('скученные зубы сдвинуты, к концу лечения — на своих местах', () => {
    let moved = 0
    for (const fdi of BRACKET_TEETH) {
      const a = crowdedPose(fdi), b = normalPose()
      if (Math.hypot(a.dn, a.dt) + Math.abs(a.rot) > 0.01) moved++
      const end = alignAt(fdi, 1)
      expect(end).toEqual(b)
    }
    expect(moved).toBeGreaterThan(5)
  })

  it('брекет — на губной поверхности коронки', () => {
    for (const fdi of BRACKET_TEETH) expect(labialZ(fdi)).toBeGreaterThan(0.15)
  })
})

describe('пошаговый ролик', () => {
  it('автопоказ идёт по шагам; «дальше/назад» — один шаг и стоп; «повторить» — с начала', async () => {
    const { createPlayer, progressOf } = await import('./engine/player')
    const p = createPlayer([0.5, 2, 2], 1)
    p.start(0)
    expect(p.update(0.25).step).toBe(0)
    expect(p.update(1.6).step).toBe(1)
    expect(p.update(10).step).toBe(2)
    p.go(1, 20)
    expect(p.update(20).k).toBe(0)
    expect(p.update(40)).toEqual({ step: 1, k: 1 })
    p.start(50)
    expect(p.update(50).step).toBe(0)
    expect(progressOf(1, 0, 0.5)).toBe(0)
    expect(progressOf(1, 1, 0.5)).toBe(0.5)
    expect(progressOf(1, 2, 0)).toBe(1)
  })
})
