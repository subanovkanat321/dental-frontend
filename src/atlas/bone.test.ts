import * as THREE from 'three'

import { PARTS, WISDOM, type PartId, type WisdomPosition } from './content'
import {
  boneSection, bonePoint, CANAL_R, canalKeys, LOWER_LAST, MENTAL_S, ROOT_DEPTH, sinusShape, toothNeckApex, WISDOM_BONE,
  WISDOM_CANAL_Y, wisdomCanalRise, wisdomRootGap,
} from './geometry/boneModel'
import { buildProceduralJawShapes, shapeOf, toothArc, toothPlacement, WISDOM_BONE_TOP, type JawShape } from './geometry/jawModel'
import { atlasLabels, infoText } from './labels'

/** Кость и канал с нервом проверяем по тем же процедурным сеткам зубов, что строит Web Worker. */
const shapes = new Map(buildProceduralJawShapes(0.05))

/** Вершины зуба на дуге (раскрытое положение, как в сцене до смыкания). */
function toothPoints(fdi: number): THREE.Vector3[] {
  const p = toothPlacement(fdi)
  const place = new THREE.Object3D()
  place.position.set(p.x, p.y, p.z)
  place.rotation.set(0, p.rotY, p.upper ? Math.PI : 0, 'YXZ')
  const flip = p.mirror ? -1 : 1
  const mesh = new THREE.Object3D()
  mesh.rotation.set(p.torque, flip * p.twist, flip * p.tip, 'YXZ')
  mesh.scale.set(flip * p.scale, p.scale, p.scale)
  place.add(mesh)
  place.updateMatrixWorld(true)
  const pos = shapes.get(shapeOf(fdi))!.positions
  const out: THREE.Vector3[] = []
  for (let i = 0; i < pos.length; i += 3) out.push(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(mesh.matrixWorld))
  return out
}

describe('кость и нижнечелюстной канал', () => {
  it('длина корней в формулах — как у сеток зубов', () => {
    for (const [name, mesh] of shapes) {
      let y0 = Infinity
      for (let i = 1; i < mesh.positions.length; i += 3) y0 = Math.min(y0, mesh.positions[i]!)
      expect(Math.abs(-y0 - ROOT_DEPTH[name as JawShape]), name).toBeLessThan(0.06)
    }
  })

  it('канал начинается на ветви, идёт под корнями моляров и выходит у премоляров', () => {
    const keys = canalKeys()
    expect(keys[0]![0]).toBeGreaterThan(LOWER_LAST)
    // Отверстие на ветви — с внутренней (язычной) стороны, подбородочное — с наружной
    expect(keys[0]![1]).toBeLessThan(0)
    const end = keys[keys.length - 1]!
    expect(end[0]).toBe(MENTAL_S)
    expect(end[0]).toBeGreaterThan(toothArc(34).s)
    expect(end[0]).toBeLessThan(toothArc(35).s)
    expect(end[1]).toBeCloseTo(boneSection(MENTAL_S, false).half)
    // Под молярами — ниже верхушек корней, но выше низа кости
    for (const fdi of [36, 37, 38]) {
      const k = keys.find(([s]) => s === toothArc(fdi).s)!
      expect(k[2]).toBeLessThan(toothNeckApex(fdi).apex - CANAL_R)
      expect(k[2] - CANAL_R).toBeGreaterThan(boneSection(k[0], false).bottom)
    }
  })

  it('корни зубов «средней» челюсти канал не задевают', () => {
    const keys = canalKeys()
    const curve = new THREE.CatmullRomCurve3(keys.map(([s, n, y]) => new THREE.Vector3(...bonePoint(s, n, y))), false, 'centripetal')
    const path = curve.getSpacedPoints(200)
    for (const fdi of [33, 34, 35, 36, 37, 38]) {
      let min = Infinity
      for (const v of toothPoints(fdi)) for (const c of path) min = Math.min(min, v.distanceTo(c))
      expect(min, String(fdi)).toBeGreaterThan(CANAL_R)
    }
  })

  it('гайморова пазуха — над корнями верхних моляров, дно у их верхушек', () => {
    const sin = sinusShape()
    const floor = sin.center[1] - sin.radii[1]
    for (const fdi of [26, 27]) expect(Math.abs(floor - toothNeckApex(fdi).apex)).toBeLessThan(0.2)
    expect(sin.center[0]).toBeGreaterThan(toothPlacement(25).x)
    // Пазуха — внутри высоты верхней кости над молярами
    expect(sin.center[1] + sin.radii[1]).toBeLessThan(boneSection(toothArc(26).s, true).bottom + 0.15)
  })
})

describe('«Зуб мудрости»: корни и нерв', () => {
  const ids = WISDOM.map((w) => w.id)

  it('«Корни близко к нерву» — корни касаются канала; в остальных положениях — зазор', () => {
    expect(ids).toContain('nerve')
    expect(wisdomRootGap('nerve')).toBeLessThanOrEqual(0)
    for (const id of ids.filter((x) => x !== 'nerve')) expect(wisdomRootGap(id), id).toBeGreaterThan(0.15)
  })

  it('канал во всех положениях — внутри кости', () => {
    const bottom = WISDOM_BONE_TOP - WISDOM_BONE.height
    for (const id of Object.keys(WISDOM_CANAL_Y) as WisdomPosition[]) {
      for (const x of [WISDOM_BONE.x0, 0, WISDOM_BONE.x1]) {
        const y = WISDOM_CANAL_Y[id] + wisdomCanalRise(x)
        expect(y - CANAL_R, id).toBeGreaterThan(bottom)
        expect(y + CANAL_R, id).toBeLessThan(WISDOM_BONE_TOP - 0.5)
      }
    }
  })

  it('метка нерва есть и подпись — по нажатию, на двух языках', () => {
    for (const lang of ['ru', 'ky'] as const) {
      const nerve = atlasLabels('wisdom', 'healthy', null, 'nerve', lang).find((l) => l.part === 'nerve')!
      expect(nerve.n).toBe('нерв')
      expect(infoText('wisdom', 'healthy', 0, 'nerve', null, 'nerve', lang)).toEqual(PARTS.nerve[lang])
    }
    expect(infoText('wisdom', 'healthy', 0, null, null, 'nerve', 'ru')!.name).toBe('Зуб мудрости: Корни близко к нерву')
  })
})

describe('тексты кости и нерва', () => {
  const NEW: PartId[] = ['jawbone', 'nerve', 'sinus']

  it('у каждой новой части и положения есть русский и кыргызский текст', () => {
    for (const id of NEW) {
      for (const lang of ['ru', 'ky'] as const) {
        expect(PARTS[id][lang].name, `${id} ${lang}`).not.toBe('')
        expect(PARTS[id][lang].text.length, `${id} ${lang}`).toBeGreaterThan(60)
      }
    }
    expect(PARTS.nerve.ru.name).toBe('Нижнечелюстной нерв')
    expect(PARTS.jawbone.ru.name).toBe('Кость челюсти')
    expect(PARTS.sinus.ru.name).toBe('Гайморова пазуха')
    const near = WISDOM.find((w) => w.id === 'nerve')!
    expect(near.ru.name).toBe('Корни близко к нерву')
    expect(near.ru.text).toMatch(/КТ/)
    expect(near.ru.text).toMatch(/временно/)
    expect(near.ky.text).toMatch(/КТ/)
  })

  it('«Челюсть»: метки кости, нерва и пазухи — только с «Корни и нерв», номер зуба — первым', () => {
    expect(atlasLabels('jaw', 'healthy', null, 'vertical', 'ru')).toEqual([])
    const shown = atlasLabels('jaw', 'healthy', 36, 'vertical', 'ru', true)
    expect(shown[0]!.n).toBe(36)
    expect(shown.slice(1).map((l) => l.part)).toEqual(NEW.slice().sort((a, b) => ['nerve', 'jawbone', 'sinus'].indexOf(a) - ['nerve', 'jawbone', 'sinus'].indexOf(b)))
    expect(atlasLabels('jaw', 'healthy', null, 'vertical', 'ky', true).map((l) => l.n)).toEqual(['нерв', 'сөөк', 'көңдөй'])
    // Нажали на нерв — его подпись вместо подсказки о зубе
    expect(infoText('jaw', 'healthy', 0, 'nerve', 36, 'vertical', 'ru')).toEqual(PARTS.nerve.ru)
  })
})
