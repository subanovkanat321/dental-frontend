import { archFrame, boneSection, MENTAL_S } from './geometry/boneModel'
import {
  ARCH_IDS, ARCH_PLANS, arcS, archPterygoid, archSinus, archZygoma, crestY, graftShape, implantAxis, implantSamples, insideEllipsoid,
  liftSinus, muTop, nerveClearance, stepOf,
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
    for (const id of ['all4-lower', 'all6', 'bar', 'locator', 'bone-graft'] as const) {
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
      for (const i of plan.implants.filter((x) => !x.zygoma && !x.pterygoid)) {
        const b = boneSection(sOf(i.apex, plan.upper), plan.upper)
        if (plan.upper) expect(i.apex[1]).toBeLessThan(b.bottom)
        else expect(i.apex[1]).toBeGreaterThan(b.bottom + 0.3)
      }
    }
  })

  it('верхние импланты обходят пазуху; скуловые — верхушкой в скуловой кости', () => {
    for (const id of ['all4-upper', 'zygoma', 'pterygoid'] as const) {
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

  it('птеригоидные: от бугра за вторым моляром назад и вверх ~45°, верхушка — в крыловидном отростке, мимо пазухи', () => {
    const p = ARCH_PLANS.pterygoid
    const ptg = p.implants.filter((i) => i.pterygoid)
    expect(ptg.map((i) => i.fdi).sort()).toEqual([18, 28])
    expect(p.teeth).toContain(27)
    for (const i of ptg) {
      const side = i.platform[0] > 0 ? 1 : -1
      // Назад: верхушка дальше от середины дуги, чем платформа; вверх — в кость над гребнем
      expect(Math.abs(sOf(i.apex, true))).toBeGreaterThanOrEqual(Math.abs(sOf(i.platform, true)))
      expect(i.apex[2]).toBeLessThan(i.platform[2])
      expect(i.apex[1]).toBeGreaterThan(i.platform[1])
      expect(i.tilt).toBeGreaterThan(40)
      expect(i.tilt).toBeLessThan(55)
      expect(insideEllipsoid(i.apex, archPterygoid(), side as 1 | -1)).toBe(true)
      expect(implantAxis(i).length * 9).toBeCloseTo(18, 0)
    }
    expect(stepOf(p, (a) => a.kind === 'implants' && a.group === 1)).toBe(p.steps.findIndex((s) => s.focus === 'pterygoid'))
  })

  it('синус-лифтинг: без подъёма дна имплант зашёл бы в пазуху; после — верхушка в материале, под пазухой', () => {
    const p = ARCH_PLANS['sinus-lift']
    expect(p.site).toEqual({ fdi: 26, kind: 'sinus' })
    const [i] = p.implants
    expect(insideEllipsoid(i!.apex, liftSinus(0), 1)).toBe(true)
    for (const x of implantSamples(i!)) expect(insideEllipsoid(x, liftSinus(1), 1, 0.02)).toBe(false)
    expect(insideEllipsoid(i!.apex, graftShape('sinus'), 1)).toBe(true)
    // Кость под пазухой: ~4,5 мм до и ~12,5 мм после (по месту 26)
    const floor = (k: number) => (liftSinus(k).center[1] - liftSinus(k).radii[1] - crestY(arcS(26), true)) * 9
    expect(floor(0)).toBeCloseTo(4.5, 0)
    expect(floor(1)).toBeGreaterThan(11)
    const order = ['lift', 'graft', 'implants', 'heal', 'crown'].map((k) => stepOf(p, (a) => a.kind === k))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order.every((x) => x > 0)).toBe(true)
  })

  it('костная пластика: материал — со стороны щеки у гребня 36, мембрана после него, имплант — после заживления, над нервом', () => {
    const p = ARCH_PLANS['bone-graft']
    expect(p.site).toEqual({ fdi: 36, kind: 'ridge' })
    const g = graftShape('ridge')
    const f = archFrame(arcS(36), false)
    // Снаружи от середины гребня (к щеке): проекция на нормаль дуги положительна
    expect((g.center[0] - f.x) * f.nx + (g.center[2] - f.z) * f.nz).toBeGreaterThan(0.3)
    const order = ['graft', 'membrane', 'heal', 'implants', 'crown'].map((k) => stepOf(p, (a) => a.kind === k))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(nerveClearance(p.implants[0]!)).toBeGreaterThan(0.05)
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
