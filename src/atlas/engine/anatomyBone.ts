import * as THREE from 'three'

import { archFrame, boneSection, LOWER_LAST, UPPER_END } from '../geometry/boneModel'
import { toothArc } from '../geometry/jawModel'

/**
 * Кость «Челюсти» в анатомическом виде (2026-12-16, владелец: «всё ещё просто выглядит» рядом с КТ Diagnocat).
 * Прежняя кость — одно сечение-брусок вдоль дуги; эта — то же протягивание, но сечение меняется по пути:
 * - нижняя: бугорки над корнями (альвеолярные возвышения), подбородок, ветвь с венечным и суставным отростками и углом;
 * - верхняя: возвышения над корнями (клык — сильнее), наружная стенка поднимается к скуловому отростку, по середине
 *   вырез грушевидного отверстия (нос), внутренняя опускается к нёбу; само нёбо — отдельная пластина.
 * Поверх — лёгкий «шум», чтобы поверхность была костью, а не пластмассой.
 * Импланты и брекеты остаются на простой кости (boneScene.boneGeometry): там кость — фон.
 */

const N = 56
/** Сечение: [n поперёк −1…1, d от гребня 0 до низа 1] — скруглённый прямоугольник, гребень уже основания. */
const SECTION: readonly (readonly [number, number])[] = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * Math.PI * 2
  const c = Math.cos(a), s = Math.sin(a)
  const n = Math.sign(c) * Math.abs(c) ** 0.6
  const d = 0.5 + 0.5 * Math.sign(s) * Math.abs(s) ** 0.6
  return [n * (0.68 + 0.32 * d), d] as const
})

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Центры зубов одной стороны вдоль дуги, мм, и сила возвышения над корнем (клык — самое заметное). */
function roots(upper: boolean): { s: number; w: number; k: number }[] {
  const q = upper ? 2 : 3
  return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
    const t = toothArc(q * 10 + n)
    return { s: t.s, w: t.w, k: n === 3 ? 1.5 : n <= 2 ? 1 : n <= 5 ? 0.8 : 0.55 }
  })
}

/** Сумма «бугорков» над корнями в точке дуги a (мм): 0 между зубами, ~k над серединой корня. */
function juga(list: { s: number; w: number; k: number }[], a: number): number {
  let v = 0
  for (const r of list) v += r.k * Math.exp(-(((a - r.s) / (r.w * 0.36)) ** 2))
  return v
}

/** Хэш-шум (value noise) для мелкой неровности кости. */
function hash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return h - Math.floor(h)
}
function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const fx = x - ix, fy = y - iy, fz = z - iz
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz)
  let v = 0
  for (let dz = 0; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
    v += hash(ix + dx, iy + dy, iz + dz) * (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz)
  }
  return v * 2 - 1
}
const fbm = (x: number, y: number, z: number) => noise(x, y, z) * 0.6 + noise(x * 2.3, y * 2.3, z * 2.3) * 0.3 + noise(x * 5.1, y * 5.1, z * 5.1) * 0.1

/** Нижняя ветвь за последним моляром (u — мм за LOWER_LAST): высота гребня, низ и полуширина. */
const COND = 1.15, CORONOID = 0.95, NOTCH = 0.05
export const LOWER_ANATOMY_END = LOWER_LAST + 31

function lowerSection(a: number): { top: number; bottom: number; half: number; u: number } {
  if (a <= LOWER_LAST) {
    const b = boneSection(a, false)
    return { top: b.top, bottom: b.bottom, half: b.half, u: 0 }
  }
  const u = a - LOWER_LAST
  const base = boneSection(LOWER_LAST, false)
  // Передний край ветви поднимается к венечному отростку, дальше — вырезка и суставной отросток
  const top = u < 9 ? lerp(base.top, CORONOID, smooth(0, 9, u)) : lerp(lerp(CORONOID, NOTCH, smooth(9, 18, u)), COND, smooth(18, 27, u))
  // Угол челюсти: низ сзади закругляется вверх — задний край ветви
  const bottom = base.bottom + 0.5 * smooth(0, 20, u) + 3.6 * smooth(20, 31, u) ** 1.6
  const half = lerp(base.half, 0.3, smooth(0, 9, u))
  return { top, bottom, half, u }
}

function upperSection(a: number): { top: number; bottom: number; half: number } {
  const b = boneSection(a, true)
  return { top: b.top, bottom: b.bottom, half: b.half }
}

/** Протянуть сечение вдоль дуги; shape(s, n, d) → [x, y, z]. Торцы закрыты веером. */
function sweep(end: number, step: number, at: (s: number, n: number, d: number) => [number, number, number], upper: boolean): THREE.BufferGeometry {
  const rows = Math.round((end * 2) / step)
  const pos: number[] = []
  for (let r = 0; r <= rows; r++) {
    const s = -end + (2 * end * r) / rows
    for (const [n, d] of SECTION) pos.push(...at(s, n, d))
  }
  const idx: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < N; c++) {
      const a = r * N + c, b = r * N + ((c + 1) % N), d = a + N, e = b + N
      idx.push(a, b, d, b, e, d)
    }
  }
  for (const [r, flip] of [[0, false], [rows, true]] as const) {
    let cx = 0, cy = 0, cz = 0
    for (let c = 0; c < N; c++) { cx += pos[(r * N + c) * 3]!; cy += pos[(r * N + c) * 3 + 1]!; cz += pos[(r * N + c) * 3 + 2]! }
    const center = pos.length / 3
    pos.push(cx / N, cy / N, cz / N)
    for (let c = 0; c < N; c++) {
      const a = r * N + c, b = r * N + ((c + 1) % N)
      if (flip) idx.push(center, b, a)
      else idx.push(center, a, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  if (!outward(geo, upper)) flipFaces(geo)
  roughen(geo, 0.035)
  return geo
}

function outward(geo: THREE.BufferGeometry, upper: boolean): boolean {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal')
  let best = 0
  for (let i = 1; i < p.count; i++) if (upper ? p.getY(i) > p.getY(best) : p.getY(i) < p.getY(best)) best = i
  return upper ? n.getY(best) > 0 : n.getY(best) < 0
}

function flipFaces(geo: THREE.BufferGeometry) {
  const ix = geo.getIndex()!.array as Uint16Array | Uint32Array
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t }
  geo.computeVertexNormals()
}

/** Мелкая неровность вдоль нормали: кость «живая», а не отлитая. */
function roughen(geo: THREE.BufferGeometry, amp: number) {
  const p = geo.getAttribute('position') as THREE.BufferAttribute, n = geo.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = amp * fbm(x * 2.2, y * 2.2, z * 2.2)
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k)
  }
  p.needsUpdate = true
  geo.computeVertexNormals()
}

/** Нижняя челюсть: тело с бугорками над корнями и подбородком, ветви с отростками и углом. */
export function anatomicLowerBone(): THREE.BufferGeometry {
  const list = roots(false)
  return sweep(LOWER_ANATOMY_END, 0.55, (s, n, d) => {
    const a = Math.abs(s)
    const b = lowerSection(a)
    const f = archFrame(s, false)
    const crest = 1 - smooth(0, 0.4, d)
    const j = juga(list, a) * (b.u > 0 ? 0 : 1)
    // Гребень между зубами выше, над корнем ниже (фестоны кости), снаружи над корнем — бугорок
    const top = b.top - 0.07 * j
    let off = n * b.half
    if (n > 0) off += 0.12 * j * crest * n
    // Подбородок: внизу спереди кость выступает вперёд
    if (n > 0) off += 0.4 * smooth(0.5, 0.95, d) * (1 - smooth(3, 15, a)) * n
    // Суставной отросток — головка шире ветви
    if (b.u > 22) off *= 1 + 1.6 * smooth(22, 29, b.u) * (1 - smooth(0, 0.25, d))
    const y = top + (b.bottom - top) * d
    return [f.x + f.nx * off, y, f.z + f.nz * off]
  }, false)
}

/** Верхняя челюсть: альвеолярный отросток с возвышениями, наружная стенка к скуле, вырез носа, внутри — к нёбу. */
export function anatomicUpperBone(): THREE.BufferGeometry {
  const list = roots(true)
  return sweep(UPPER_END, 0.55, (s, n, d) => {
    const a = Math.abs(s)
    const b = upperSection(a)
    const f = archFrame(s, true)
    const crest = 1 - smooth(0, 0.4, d)
    const j = juga(list, a)
    // Наружная стенка высокая (к скуле и носу), внутренняя — до нёба; по середине спереди — вырез носа
    const palate = b.bottom - 0.2
    // Бугор челюсти сзади — кость сходит на нет округло, а не обрывается торцом
    const back = smooth(UPPER_END - 12, UPPER_END, a)
    // Верх кости на КТ — не ровная линия: где кончилась разметка, край неровный
    const ragged = 0.35 * fbm(s * 0.09, 3.1, 0.7)
    const wall = b.bottom + 1.3 * smooth(5, 20, a) - 1.4 * back - 0.55 * Math.exp(-((a / 5.5) ** 2)) + ragged
    const height = lerp(palate - 0.6 * back, wall, smooth(-0.5, 0.7, n))
    const top = b.top + 0.07 * j
    let off = n * b.half * (1 - 0.45 * back)
    if (n > 0) off += 0.13 * j * crest * n + 0.1 * smooth(0.4, 1, d) * smooth(14, 30, a) * n
    const y = top + (height - top) * d
    return [f.x + f.nx * off, y, f.z + f.nz * off]
  }, true)
}

/** Нёбо: пластина между язычными краями верхней кости, чуть сводом вверх; обе стороны видны. */
export function palateGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const cols = 10
  const end = UPPER_END - 3
  const rows = Math.round(end / 1.5)
  for (let r = 0; r <= rows; r++) {
    const s = (end * r) / rows
    const b = upperSection(s)
    const y0 = b.bottom - 0.25
    const L = archFrame(s, true), R = archFrame(-s, true)
    const lx = L.x - L.nx * b.half * 0.7, lz = L.z - L.nz * b.half * 0.7
    const rx = R.x - R.nx * b.half * 0.7, rz = R.z - R.nz * b.half * 0.7
    for (let c = 0; c <= cols; c++) {
      const t = c / cols
      const dome = 0.45 * Math.sin(Math.PI * t) * smooth(0, 12, s)
      pos.push(lerp(lx, rx, t), y0 + dome, lerp(lz, rz, t))
    }
  }
  const w = cols + 1
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * w + c, b = a + 1, d = a + w, e = d + 1
    idx.push(a, d, b, b, d, e, a, b, d, b, e, d)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}
