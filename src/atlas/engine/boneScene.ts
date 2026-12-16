import * as THREE from 'three'

import type { PartId } from '../content'
import {
  archFrame, boneSection, bonePoint, CANAL_R, canalKeys, NERVE_R, nerveKeys, RAMUS_END, sinusShape, UPPER_END,
  WISDOM_BONE, wisdomCanalRise,
} from '../geometry/boneModel'
import type { Materials } from './materials'
import { anatomicLowerBone, anatomicUpperBone, palateGeometry } from './anatomyBone'

/**
 * Сетки кости и канала с нервом для «Челюсти» и «Зуба мудрости». Формулы — geometry/boneModel.ts.
 * Все сетки лёгкие (несколько тысяч вершин), без текстур: кость — полупрозрачное «стекло» цвета кости,
 * сквозь него видны корни и жёлтый нерв в канале.
 */

/** Сечение кости: замкнутый контур (n — поперёк, −1…1; d — от гребня 0 до низа 1), скруглённый прямоугольник. */
const SECTION: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = []
  const N = 28
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const c = Math.cos(a), s = Math.sin(a)
    const n = Math.sign(c) * Math.abs(c) ** 0.55
    const d = 0.5 + 0.5 * Math.sign(s) * Math.abs(s) ** 0.55
    // Гребень (d = 0) уже основания — альвеолярная часть тоньше тела
    out.push([n * (0.72 + 0.28 * d), d])
  }
  return out
})()

/** Кость вдоль дуги (сечение протянуто от −end до end мм) с закрытыми торцами. */
export function boneGeometry(upper: boolean): THREE.BufferGeometry {
  const end = upper ? UPPER_END : RAMUS_END
  const rows = Math.round((end * 2) / 1.25)
  const pos: number[] = []
  const w = SECTION.length
  for (let r = 0; r <= rows; r++) {
    const s = -end + (2 * end * r) / rows
    const f = archFrame(s, upper)
    const b = boneSection(s, upper)
    for (const [n, d] of SECTION) {
      const y = b.top + (b.bottom - b.top) * d
      pos.push(f.x + f.nx * n * b.half, y, f.z + f.nz * n * b.half)
    }
  }
  const idx: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < w; c++) {
      const a = r * w + c, b = r * w + ((c + 1) % w), d = a + w, e = b + w
      idx.push(a, b, d, b, e, d)
    }
  }
  // Торцы: веер из середины сечения (сечение выпуклое)
  for (const [r, flip] of [[0, false], [rows, true]] as const) {
    let cx = 0, cy = 0, cz = 0
    for (let c = 0; c < w; c++) { cx += pos[(r * w + c) * 3]!; cy += pos[(r * w + c) * 3 + 1]!; cz += pos[(r * w + c) * 3 + 2]! }
    const center = pos.length / 3
    pos.push(cx / w, cy / w, cz / w)
    for (let c = 0; c < w; c++) {
      const a = r * w + c, b = r * w + ((c + 1) % w)
      if (flip) idx.push(center, b, a)
      else idx.push(center, a, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // Нормали должны смотреть наружу: если сечение обошли не в ту сторону — перевернуть треугольники
  if (!outward(geo, upper)) {
    const ix = geo.getIndex()!.array as Uint16Array | Uint32Array
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t }
    geo.computeVertexNormals()
  }
  return geo
}

/** Нормаль у самой низкой (нижняя кость) или самой высокой (верхняя) точки смотрит наружу — вниз или вверх. */
function outward(geo: THREE.BufferGeometry, upper: boolean): boolean {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal')
  let best = 0
  for (let i = 1; i < p.count; i++) if (upper ? p.getY(i) > p.getY(best) : p.getY(i) < p.getY(best)) best = i
  return upper ? n.getY(best) > 0 : n.getY(best) < 0
}

/** Трубка по опорным точкам [s, n, y] левой стороны; mirror — правая сторона (x → −x). */
function tube(keys: readonly (readonly [number, number, number])[], radius: number, mirror: boolean, offset: [number, number] = [0, 0]): THREE.BufferGeometry {
  const pts = keys.map(([s, n, y]) => new THREE.Vector3(...bonePoint(mirror ? -s : s, n + offset[0], y + offset[1])))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  return new THREE.TubeGeometry(curve, 72, radius, 10, false)
}

export interface BoneParts {
  root: THREE.Group
  /** Сетки, по которым можно попасть нажатием (userData.part — часть атласа). */
  pickable: THREE.Mesh[]
  /** Сетки, которые гнутся вместе с передними зубами по виду прикуса (как десна). */
  bendable: THREE.BufferGeometry[]
  dispose(): void
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, part: PartId | null, order: number, geos: THREE.BufferGeometry[]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.renderOrder = order
  if (part) m.userData.part = part
  geos.push(geo)
  return m
}

/** Нерв с артерией и веной в канале — для одной трубки канала. */
function bundle(keys: readonly (readonly [number, number, number])[], nKeys: readonly (readonly [number, number, number])[], mirror: boolean, m: Materials, geos: THREE.BufferGeometry[], out: THREE.Mesh[]) {
  out.push(mesh(tube(keys, CANAL_R, mirror), m.canal, 'nerve', 1, geos))
  out.push(mesh(tube(nKeys, NERVE_R, mirror), m.nerve, 'nerve', 0, geos))
  // Артерия и вена — тоньше, над нервом (короче нерва: только в канале)
  out.push(mesh(tube(keys, 0.04, mirror, [0.06, 0.08]), m.artery, 'nerve', 0, geos))
  out.push(mesh(tube(keys, 0.04, mirror, [-0.07, 0.07]), m.vein, 'nerve', 0, geos))
}

/** Нижняя челюсть: тело с началом ветвей и каналы с нервом с обеих сторон. */
export function createLowerBone(m: Materials, anatomic = false): BoneParts {
  const geos: THREE.BufferGeometry[] = []
  const root = new THREE.Group()
  const bone = mesh(anatomic ? anatomicLowerBone() : boneGeometry(false), m.jawBone, 'jawbone', 2, geos)
  const inner: THREE.Mesh[] = []
  const keys = canalKeys(), nKeys = nerveKeys()
  for (const mirror of [false, true]) bundle(keys, nKeys, mirror, m, geos, inner)
  root.add(bone, ...inner)
  return { root, pickable: [bone, ...inner], bendable: [bone.geometry], dispose: () => geos.forEach((g) => g.dispose()) }
}

/** Верхняя челюсть: альвеолярный отросток и гайморовы пазухи над корнями моляров. */
export function createUpperBone(m: Materials, anatomic = false): BoneParts {
  const geos: THREE.BufferGeometry[] = []
  const root = new THREE.Group()
  const bone = mesh(anatomic ? anatomicUpperBone() : boneGeometry(true), m.jawBoneUpper, 'jawbone', 2, geos)
  // Нёбо — только у анатомической кости
  if (anatomic) root.add(mesh(palateGeometry(), m.jawBoneUpper, 'jawbone', 2, geos))
  const sinusGeo = new THREE.SphereGeometry(1, 24, 16)
  const sh = sinusShape()
  const sinuses = [1, -1].map((side, i) => {
    const s = mesh(i === 0 ? sinusGeo : sinusGeo.clone(), m.sinus, 'sinus', 1, geos)
    s.position.set(side * sh.center[0], sh.center[1], sh.center[2])
    s.scale.set(...sh.radii)
    // Своя ось x сетки — поперёк дуги; правая сторона — зеркально (x → −x)
    s.rotation.y = side > 0 ? sh.rotY : Math.PI - sh.rotY
    return s
  })
  root.add(bone, ...sinuses)
  return { root, pickable: [bone, ...sinuses], bendable: [bone.geometry], dispose: () => geos.forEach((g) => g.dispose()) }
}

/**
 * Канал с нервом для сцены «зуб мудрости» (участок сбоку, x вдоль дуги): трубка по x на всю длину кости,
 * высоту задаёт position.y группы (WISDOM_CANAL_Y — своя у каждого положения).
 */
export function createWisdomCanal(m: Materials): { root: THREE.Group; dispose(): void } {
  const geos: THREE.BufferGeometry[] = []
  const root = new THREE.Group()
  const curve = (x0: number, x1: number, dy = 0, dz = 0) => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 8; i++) {
      const x = x0 + ((x1 - x0) * i) / 8
      pts.push(new THREE.Vector3(x, wisdomCanalRise(x) + dy, dz))
    }
    return new THREE.CatmullRomCurve3(pts)
  }
  const { x0, x1 } = WISDOM_BONE
  const add = (c: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material, order: number) => {
    const geo = new THREE.TubeGeometry(c, 48, r, 10, false)
    root.add(mesh(geo, mat, null, order, geos))
  }
  add(curve(x0 + 0.02, x1 - 0.02), CANAL_R, m.canal, 1)
  add(curve(x0 - 0.15, x1 + 0.15), NERVE_R, m.nerve, 0)
  add(curve(x0 + 0.02, x1 - 0.02, 0.08, 0.06), 0.04, m.artery, 0)
  add(curve(x0 + 0.02, x1 - 0.02, 0.07, -0.07), 0.04, m.vein, 0)
  return { root, dispose: () => geos.forEach((g) => g.dispose()) }
}
