import * as THREE from 'three'

import {
  ARCH_PLANS, archSinus, archZygoma, implantAxis, muTop, neckY, stepOf, type ArchFocus, type ArchId, type ArchPlan, type Vec3,
} from '../geometry/archModel'
import { archFrame, boneSection } from '../geometry/boneModel'
import { shapeOf, toothPlacement, toothArc } from '../geometry/jawModel'
import { createLowerBone, createUpperBone } from './boneScene'
import { gumGeometry } from './jawScene'
import type { RealMesh } from '../geometry/realJaw'
import type { Materials } from './materials'
import { createPlayer, progressOf, type Player } from './player'
import { realArchBone } from './realArchBone'
import { applySurface, cloneSurface } from './surface'

/**
 * Вид «Импланты»: вся челюсть на имплантах (All-on-4, All-on-6, скуловые, съёмный протез на балке и замках).
 * Беззубая челюсть — десна-валик и кость атласа (с каналом и нервом снизу, с пазухами сверху), импланты, переходники,
 * протез-дуга и винты — простые тела three.js по формулам geometry/archModel.ts. Ролик — по шагам (player.ts).
 * «Насквозь» — кость и десна полупрозрачные, видно импланты внутри.
 */

/** Сколько секунд «въезжает» каждый шаг (первый — беззубая челюсть — просто показ). */
const STEP_SECONDS = 2.2

/** real — настоящая кость (BodyParts3D, «Модель: анатомия»); без неё — кость атласа (схема). */
export function createArchScene(m: Materials, shapes: Map<string, THREE.BufferGeometry>, real: Map<string, RealMesh> | null = null) {
  const root = new THREE.Group()
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const own = <T extends THREE.Material>(x: T): T => { mats.push(x); return x }
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }

  // Свои материалы: прозрачность «насквозь» и подсветка не должны трогать «Челюсть» и разрез
  const gumMat = own(cloneSurface(m.gumJaw))
  // Кость здесь — привычная, цвета слоновой кости (цветная «как на КТ» — только у «Челюсти»)
  const ivory = (mat: THREE.MeshPhysicalMaterial) => { mat.color.set('#fff3dc'); mat.emissive.set('#e9d5ad'); mat.clearcoat = 0; mat.roughness = 0.85; return mat }
  const boneMat = own(ivory(m.jawBone.clone()))
  const nerveMat = own(m.nerve.clone())
  const sinusMat = own(m.sinus.clone())
  const zygomaMat = own(ivory(m.jawBone.clone()))
  zygomaMat.opacity = 0.5
  const teethMat = own(cloneSurface(m.toothJaw))
  const acrylic = own(applySurface(new THREE.MeshPhysicalMaterial({ color: '#d0627a', roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.08, sheen: 0.2, sheenColor: new THREE.Color('#ffc6cc') }), { kind: 'gum', sss: 0.35, sssColor: '#ff7a80' }))
  acrylic.side = THREE.DoubleSide
  const gold = own(new THREE.MeshPhysicalMaterial({ color: '#d8b25a', metalness: 1, roughness: 0.3 }))

  /** Корневые части протеза из форм зубов: оставляем коронку (выше шейки) — корни «спрятаны» в розовой основе. */
  const crowns = new Map<string, THREE.BufferGeometry>()
  const crownOf = (name: string) => {
    let g = crowns.get(name)
    if (!g) { g = keep(cropAbove(shapes.get(name)!, 0.1)); crowns.set(name, g) }
    return g
  }

  /** Настоящая кость верхней и нижней челюсти — строится один раз (подгонка под дугу — доли секунды). */
  const realBones = new Map<boolean, THREE.BufferGeometry>()
  const realBone = (upper: boolean) => {
    let g = realBones.get(upper)
    if (!g) { g = keep(realArchBone(real!, upper)); realBones.set(upper, g) }
    return g
  }

  let plan: ArchPlan = ARCH_PLANS['all4-lower']
  let content = new THREE.Group()
  root.add(content)
  let player: Player = createPlayer([0.6])
  let parts: Built | null = null
  // «Насквозь» сам по шагам (2026-12-13, владелец: «имплант заходит в десну и не видно»): пока ставят импланты —
  // десна и кость прозрачные, с протезом — плотные, как в жизни. Галочки нет; xray — 1…0, плавно за ~0,5 с
  let xray = 1
  let xrayAt = -1
  let opaqueFrom = -1
  /** Кадры слайдов (tools/learn-art): насквозь или нет — жёстко, без автомата по шагам. */
  let forced: boolean | null = null

  function build(id: ArchId, time: number) {
    root.remove(content)
    parts?.dispose()
    plan = ARCH_PLANS[id]
    content = new THREE.Group()
    root.add(content)
    parts = buildPlan(plan)
    player = createPlayer(plan.steps.map((_, i) => (i === 0 ? 0.6 : STEP_SECONDS)))
    player.start(time)
    opaqueFrom = stepOf(plan, (a) => a.kind === 'prosthesis' || a.kind === 'denture')
    xray = 1
    xrayAt = time
    applyXray()
  }

  type Built = {
    implants: { outer: THREE.Group; inner: THREE.Group; intro: number; length: number }[]
    drop: { obj: THREE.Object3D; intro: number; dist: number; spin?: THREE.Object3D }[]
    dispose(): void
  }

  function buildPlan(p: ArchPlan): Built {
    const local: THREE.BufferGeometry[] = []
    const lg = <T extends THREE.BufferGeometry>(g: T): T => { local.push(g); return g }
    const occlusal = p.upper ? -1 : 1
    // Десна-валик и кость атласа без зубов
    const gum = new THREE.Mesh(lg(gumGeometry(p.upper, true)), gumMat)
    gum.renderOrder = 3
    gum.receiveShadow = true
    content.add(gum)
    const bone = p.upper ? createUpperBone(m) : createLowerBone(m)
    bone.root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.material === m.jawBone || mesh.material === m.jawBoneUpper) mesh.material = boneMat
      else if (mesh.material === m.nerve) mesh.material = nerveMat
      // Маленькие пазухи «Челюсти» прячем — у этой сцены своя, крупнее (archSinus)
      else if (mesh.material === m.sinus) mesh.visible = false
      // Анатомия: кость атласа прячем, вместо неё — настоящая (канал с нервом остаются)
      if (real && mesh.material === boneMat) mesh.visible = false
    })
    content.add(bone.root)
    if (real) {
      const rb = new THREE.Mesh(realBone(p.upper), boneMat)
      rb.renderOrder = 2
      rb.receiveShadow = true
      content.add(rb)
    }
    if (p.upper) {
      const sph = lg(new THREE.SphereGeometry(1, 32, 20))
      const shapesOf: [ReturnType<typeof archSinus>, THREE.Material][] = [[archSinus(), sinusMat], ...(p.id === 'zygoma' ? [[archZygoma(), zygomaMat] as [ReturnType<typeof archSinus>, THREE.Material]] : [])]
      for (const [shape, mat] of shapesOf) {
        for (const side of [1, -1]) {
          const s = new THREE.Mesh(sph, mat)
          s.position.set(side * shape.center[0], shape.center[1], shape.center[2])
          s.scale.set(...shape.radii)
          s.rotation.y = side > 0 ? shape.rotY : Math.PI - shape.rotY
          s.renderOrder = 1
          content.add(s)
        }
      }
    }

    const implants: Built['implants'] = []
    const drop: Built['drop'] = []
    for (const imp of p.implants) {
      const { dir, length } = implantAxis(imp)
      const outer = new THREE.Group()
      outer.position.set(...imp.platform)
      outer.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(...dir))
      const inner = new THREE.Group()
      const geo = lg(implantGeometry(length, imp.radius, imp.zygoma))
      const mesh = new THREE.Mesh(geo, m.titanium)
      mesh.castShadow = true
      inner.add(mesh)
      outer.add(inner)
      content.add(outer)
      implants.push({ outer, inner, intro: stepOf(p, (a) => a.kind === 'implants' && a.group === imp.group), length })
    }

    // Переходники (мультиюниты): короткая часть по оси импланта и вертикальная — к протезу
    const muIntro = stepOf(p, (a) => a.kind === 'mu')
    if (muIntro >= 0) {
      for (const imp of p.implants) {
        const g = new THREE.Group()
        const { dir } = implantAxis(imp)
        const a: Vec3 = imp.platform
        const b: Vec3 = [a[0] - dir[0] * 0.1, a[1] - dir[1] * 0.1, a[2] - dir[2] * 0.1]
        const top = muTop(imp, p.upper)
        g.add(rod(lg, a, b, 0.17, m.titaniumDark), rod(lg, b, top, 0.15, m.titaniumDark))
        content.add(g)
        drop.push({ obj: g, intro: muIntro, dist: 0.9 * occlusal })
      }
    }

    // Протез: розовая основа по дуге и коронки зубов
    const prosIntro = stepOf(p, (a) => a.kind === 'prosthesis' || a.kind === 'denture')
    if (prosIntro >= 0) {
      const pros = new THREE.Group()
      const last = p.teeth[p.teeth.length - 1]!
      const sEnd = toothArc(last).s + toothArc(last).w / 2
      const base = new THREE.Mesh(lg(archBase(p.upper, sEnd, !p.fixed)), acrylic)
      base.castShadow = true
      pros.add(base)
      for (const fdi of p.teeth) {
        const tp = toothPlacement(fdi)
        const place = new THREE.Group()
        place.position.set(tp.x, tp.y, tp.z)
        place.rotation.set(0, tp.rotY, tp.upper ? Math.PI : 0, 'YXZ')
        const flip = tp.mirror ? -1 : 1
        const mesh = new THREE.Mesh(crownOf(shapeOf(fdi)), teethMat)
        mesh.rotation.set(tp.torque, flip * tp.twist, flip * tp.tip, 'YXZ')
        mesh.scale.set(flip * tp.scale, tp.scale, tp.scale)
        mesh.castShadow = true
        place.add(mesh)
        pros.add(place)
      }
      content.add(pros)
      drop.push({ obj: pros, intro: prosIntro, dist: 1.8 * occlusal })
    }

    // Винты протеза: сверху в переходники, с поворотом
    const screwIntro = stepOf(p, (a) => a.kind === 'screws')
    if (screwIntro >= 0) {
      const shaft = lg(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 16))
      const head = lg(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 6))
      shaft.translate(0, -0.17, 0)
      head.translate(0, 0.035, 0)
      for (const imp of p.implants) {
        const top = muTop(imp, p.upper)
        const g = new THREE.Group()
        const spin = new THREE.Group()
        spin.add(new THREE.Mesh(shaft, m.steel), new THREE.Mesh(head, m.steel))
        g.add(spin)
        g.position.set(top[0], top[1] + occlusal * 0.22, top[2])
        if (p.upper) g.rotation.x = Math.PI
        content.add(g)
        drop.push({ obj: g, intro: screwIntro, dist: 1.1 * occlusal, spin })
      }
    }

    // Балка между имплантами или замки (локаторы)
    const barIntro = stepOf(p, (a) => a.kind === 'bar')
    if (barIntro >= 0) {
      const g = new THREE.Group()
      const tops = p.implants.map((i) => muTop(i, p.upper)).sort((a, b) => a[0] - b[0])
      for (const imp of p.implants) g.add(rod(lg, imp.platform, muTop(imp, p.upper), 0.15, gold))
      const curve = new THREE.CatmullRomCurve3(tops.map((t) => new THREE.Vector3(t[0], t[1] + 0.02, t[2])), false, 'centripetal')
      g.add(new THREE.Mesh(lg(new THREE.TubeGeometry(curve, 64, 0.075, 12, false)), gold))
      content.add(g)
      drop.push({ obj: g, intro: barIntro, dist: 0.9 * occlusal })
    }
    const locIntro = stepOf(p, (a) => a.kind === 'locators')
    if (locIntro >= 0) {
      for (const imp of p.implants) {
        const g = new THREE.Group()
        const top = muTop(imp, p.upper)
        g.add(rod(lg, imp.platform, [top[0], top[1] - occlusal * 0.12, top[2]], 0.16, gold))
        const cap = new THREE.Mesh(lg(new THREE.SphereGeometry(0.17, 20, 12)), gold)
        cap.position.set(top[0], top[1] - occlusal * 0.12, top[2])
        cap.scale.y = 0.6
        g.add(cap)
        content.add(g)
        drop.push({ obj: g, intro: locIntro, dist: 0.9 * occlusal })
      }
    }
    return {
      implants, drop,
      dispose() {
        bone.dispose()
        for (const g of local) g.dispose()
      },
    }
  }

  const mix = (opaque: number, through: number) => opaque + (through - opaque) * xray
  function applyXray() {
    const see = xray > 0.01
    const deep = xray > 0.5
    gumMat.transparent = see
    gumMat.opacity = mix(1, 0.32)
    gumMat.depthWrite = !deep
    gumMat.needsUpdate = true
    boneMat.opacity = mix(0.92, 0.3)
    boneMat.emissiveIntensity = mix(0.25, 0.5)
    boneMat.depthWrite = !deep
    for (const mat of [teethMat, acrylic]) {
      mat.transparent = see
      mat.opacity = mix(1, 0.55)
      mat.depthWrite = !deep
      mat.needsUpdate = true
    }
    boneMat.needsUpdate = true
  }
  /** Шаг → цель «насквозь»: до протеза — 1, с протезом — 0; подходим к цели плавно. */
  function followXray(step: number, k: number, time: number) {
    const auto = opaqueFrom >= 0 && (step > opaqueFrom || (step === opaqueFrom && k > 0.6)) ? 0 : 1
    const target = forced == null ? auto : forced ? 1 : 0
    const dt = xrayAt < 0 ? 0 : Math.min(0.1, Math.max(0, time - xrayAt))
    xrayAt = time
    if (xray === target) return
    xray = target > xray ? Math.min(target, xray + dt * 2) : Math.max(target, xray - dt * 2)
    applyXray()
  }

  function focus(f: ArchFocus | undefined, time: number) {
    const pulse = 0.35 + 0.3 * Math.sin(time * 4)
    nerveMat.emissive.set('#ffcc33')
    nerveMat.emissiveIntensity = f === 'nerve' ? pulse : 0
    sinusMat.emissiveIntensity = f === 'sinus' ? 0.3 + pulse : 0.3
    zygomaMat.emissiveIntensity = f === 'zygoma' ? 0.5 + pulse : 0.5
  }

  return {
    root,
    get plan() { return plan },
    setPlan(id: ArchId, time: number) { build(id, time) },
    replay(time: number) { player.start(time) },
    stepTo(step: number, time: number) { player.go(step, time) },
    /** Только для кадров слайдов: true/false — жёстко, null — сам по шагам (как в атласе). */
    setXray(on: boolean | null) { forced = on; if (on != null) { xray = on ? 1 : 0; applyXray() } },
    /** Откуда смотреть: на нижнюю — спереди сверху, на верхнюю — спереди снизу (скуловые — шире, сбоку-спереди). */
    viewDir(): THREE.Vector3 {
      if (plan.id === 'zygoma') return new THREE.Vector3(0.75, -0.25, 1).normalize()
      return plan.upper ? new THREE.Vector3(0.35, -0.45, 1).normalize() : new THREE.Vector3(0.35, 0.5, 1).normalize()
    },
    /** Шаг для подписи; кадр анимации. */
    update(time: number): number {
      const { step, k } = player.update(time)
      if (!parts) return step
      followXray(step, k, time)
      for (const im of parts.implants) {
        const p = progressOf(im.intro, step, k)
        im.outer.visible = p > 0
        // Вкручивается: выходит из кости по оси (локальная −y — вглубь) с поворотом
        im.inner.position.y = (1 - p) * im.length * 0.9
        im.inner.rotation.y = (1 - p) * Math.PI * 10
      }
      for (const d of parts.drop) {
        const p = progressOf(d.intro, step, k)
        d.obj.visible = p > 0
        d.obj.userData.base ??= d.obj.position.y
        d.obj.position.y = (d.obj.userData.base as number) + (1 - p) * d.dist
        if (d.spin) d.spin.rotation.y = (1 - p) * Math.PI * 6
      }
      focus(plan.steps[step]?.focus, time)
      return step
    },
    /** Идёт ли переход (тени пересчитывать). */
    get steps() { return player.count },
    dispose() {
      parts?.dispose()
      for (const g of geos) g.dispose()
      for (const x of mats) x.dispose()
    },
  }
}
export type ArchScene = ReturnType<typeof createArchScene>

/** Только треугольники выше y0 (координаты формы зуба: шейка — y = 0). Атрибуты общие с исходной сеткой. */
export function cropAbove(src: THREE.BufferGeometry, y0: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  for (const [name, attr] of Object.entries(src.attributes)) g.setAttribute(name, attr)
  const pos = src.getAttribute('position')
  const idx = src.getIndex()
  const out: number[] = []
  const count = idx ? idx.count : pos.count
  const at = (i: number) => (idx ? idx.getX(i) : i)
  for (let i = 0; i < count; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2)
    if (pos.getY(a) > y0 && pos.getY(b) > y0 && pos.getY(c) > y0) out.push(a, b, c)
  }
  g.setIndex(out)
  g.computeBoundingSphere()
  return g
}

/** Цилиндр между точками a и b. */
function rod(lg: <T extends THREE.BufferGeometry>(g: T) => T, a: Vec3, b: Vec3, r: number, mat: THREE.Material): THREE.Mesh {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b)
  const len = va.distanceTo(vb)
  const geo = lg(new THREE.CylinderGeometry(r * 0.92, r, len, 24))
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.copy(va).add(vb).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize())
  mesh.castShadow = true
  return mesh
}

/**
 * Имплант вдоль −y от платформы (y = 0) длиной L: тело вращения и резьба-спираль. У скулового резьба только у
 * верхушки (в скуловой кости), остальное — гладкий стержень.
 */
function implantGeometry(L: number, r: number, zygoma: boolean): THREE.BufferGeometry {
  const pts = [[0, 0], [r * 0.95, 0], [r, -0.05], [r * 0.97, -L * 0.85], [r * 0.7, -L * 0.97], [r * 0.3, -L], [0, -L]].map(([x, y]) => new THREE.Vector2(x, y))
  const core = new THREE.LatheGeometry(pts, 40)
  const from = zygoma ? 0.62 : 0.06
  const turns = Math.round((L * (1 - from)) / 0.09)
  class Helix extends THREE.Curve<THREE.Vector3> {
    constructor() {
      super()
    }
    override getPoint(t: number, target = new THREE.Vector3()) {
      const y = -L * (from + t * (0.95 - from))
      const a = t * Math.PI * 2 * turns
      const rr = r * (y < -L * 0.85 ? 0.97 - (0.27 * (-y - L * 0.85)) / (L * 0.12) : 0.97)
      return target.set(Math.cos(a) * rr, y, Math.sin(a) * rr)
    }
  }
  const thread = new THREE.TubeGeometry(new Helix(), Math.max(120, turns * 18), 0.03, 6)
  const merged = mergeTwo(core, thread)
  core.dispose()
  thread.dispose()
  return merged
}

/** Склеить две неиндексированные/индексированные сетки в одну (позиции и нормали). */
function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const parts = [a.index ? a.toNonIndexed() : a, b.index ? b.toNonIndexed() : b]
  const pos: number[] = [], nrm: number[] = []
  for (const g of parts) {
    pos.push(...(g.getAttribute('position').array as Float32Array))
    nrm.push(...(g.getAttribute('normal').array as Float32Array))
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  out.computeBoundingSphere()
  return out
}

/**
 * Розовая основа протеза по дуге от −sEnd до sEnd мм. Несъёмный — «пояс» у шеек коронок; съёмный — седло, которое
 * обхватывает десну-валик с обеих сторон (n — поперёк, доля полуширины кости; h — от шейки к коронке).
 */
function archBase(upper: boolean, sEnd: number, saddle: boolean): THREE.BufferGeometry {
  const ring: [number, number][] = saddle
    ? [[1.25, -0.55], [1.32, 0.05], [1.05, 0.3], [0.4, 0.36], [-0.4, 0.36], [-1.0, 0.3], [-1.2, 0.05], [-1.12, -0.5], [-0.95, -0.42], [-0.98, 0.0], [-0.6, 0.15], [0.6, 0.15], [1.05, 0.0], [1.07, -0.48]]
    : [[1.08, 0.02], [1.12, 0.18], [0.95, 0.3], [0.3, 0.33], [-0.3, 0.33], [-0.9, 0.29], [-1.02, 0.15], [-0.95, 0.02], [0.0, -0.02]]
  const rows = Math.round(sEnd * 2 / 0.8)
  const pos: number[] = []
  for (let r = 0; r <= rows; r++) {
    const s = -sEnd + (2 * sEnd * r) / rows
    const f = archFrame(s, upper)
    const half = boneSection(s, upper).half * 1.12
    const ny = neckY(s, upper)
    for (const [n, h] of ring) pos.push(f.x + f.nx * n * half, ny + (upper ? -h : h), f.z + f.nz * n * half)
  }
  const w = ring.length
  const idx: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < w; c++) {
      const a = r * w + c, b = r * w + ((c + 1) % w)
      if (upper) idx.push(a, a + w, b, b, a + w, b + w)
      else idx.push(a, b, a + w, b, b + w, a + w)
    }
  }
  // Торцы — веером из середины сечения
  for (const [r, flip] of [[0, false], [rows, true]] as const) {
    let cx = 0, cy = 0, cz = 0
    for (let c = 0; c < w; c++) { cx += pos[(r * w + c) * 3]!; cy += pos[(r * w + c) * 3 + 1]!; cz += pos[(r * w + c) * 3 + 2]! }
    const center = pos.length / 3
    pos.push(cx / w, cy / w, cz / w)
    for (let c = 0; c < w; c++) {
      const a = r * w + c, b = r * w + ((c + 1) % w)
      if (flip !== upper) idx.push(center, b, a)
      else idx.push(center, a, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}
