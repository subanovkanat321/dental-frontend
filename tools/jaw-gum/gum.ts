/**
 * Десна вокруг настоящих зубов (models/jaw.glb). В анатомической базе десны нет — строим сами, по форме зубов: поле расстояний →
 * сетка (Surface Nets). Из чего сложена:
 *   - воротничок вокруг каждого зуба — его собственный контур (сечение по высоте и углу) плюс тонкая полоска;
 *   - валик вдоль дуги — толще к основанию, над корнями чуть выпуклый, между ними с ложбинкой;
 *   - край — фестонами: у середины зуба на шейке, между зубами сосочек поднимается к контакту коронок;
 *   - основание срезано ровно, с круглой кромкой, за последним зубом — круглый конец.
 * Внутри зубов десна сплошная: у удалённого зуба видно гладкую сомкнутую десну, а не дырку.
 */
import { makeGrid, surfaceNets, type Grid, type MeshData } from '../../src/atlas/geometry/mesher'
import { dot, LINE_END, lineAt, type ArchTooth, type Jaw, type V3 } from './arch'

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Плавное объединение и пересечение тел: k — на какой ширине скругляется стык. */
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

/** Сечение зуба: радиус от оси по высоте (от шейки, к коронке — плюс) и углу (0 — вдоль дуги, 90° — к губе). */
const H0 = -2.4, DH = 0.08, HN = 48, AN = 36
type Tooth = { n: V3; a: V3; o: V3; d: V3; r: Float32Array; crown: number; root: number; pos: number; out: number; in: number; left: number; right: number }

function toothOf(t: ArchTooth): Tooth {
  // Вдоль дуги — справа налево у пациента, одинаково с обеих сторон
  const a = t.axis, n = t.neck, o = t.out, d = t.along[0] < 0 || (Math.abs(t.along[0]) < 1e-3 && n[0] < 0) ? mul(t.along, -1) : t.along
  const r = new Float32Array(HN * AN)
  const put = (q: V3) => {
    const e = sub(q, n), h = dot(e, a), u = dot(e, d), v = dot(e, o)
    const hi = Math.round((h - H0) / DH)
    if (hi < 0 || hi >= HN) return
    const ai = Math.round((Math.atan2(v, u) / (2 * Math.PI)) * AN + AN) % AN
    r[hi * AN + ai] = Math.max(r[hi * AN + ai]!, Math.hypot(u, v))
  }
  const at = (i: number): V3 => [t.positions[i * 3]!, t.positions[i * 3 + 1]!, t.positions[i * 3 + 2]!]
  for (let i = 0; i < t.indices.length; i += 3) {
    const [A, B, C] = [at(t.indices[i]!), at(t.indices[i + 1]!), at(t.indices[i + 2]!)]
    const k = Math.max(1, Math.ceil(Math.max(Math.hypot(...sub(A, B)), Math.hypot(...sub(B, C)), Math.hypot(...sub(C, A))) / 0.04))
    for (let s = 0; s <= k; s++) for (let q = 0; q <= k - s; q++) put(add(add(mul(A, s / k), mul(B, q / k)), mul(C, (k - s - q) / k)))
  }
  // Пустые ячейки (у самой верхушки и выше края) — от соседа по высоте, потом сгладить по углу и по высоте
  for (let hi = Math.round((0.3 - H0) / DH); hi >= 0; hi--) for (let ai = 0; ai < AN; ai++) if (!r[hi * AN + ai]) r[hi * AN + ai] = (r[(hi + 1) * AN + ai] ?? 0) * 0.98
  for (let hi = Math.round((0.3 - H0) / DH); hi < HN; hi++) for (let ai = 0; ai < AN; ai++) if (!r[hi * AN + ai]) r[hi * AN + ai] = r[(hi - 1) * AN + ai]! * 0.7
  for (let pass = 0; pass < 2; pass++) {
    const c = r.slice()
    for (let hi = 0; hi < HN; hi++) for (let ai = 0; ai < AN; ai++) {
      const s = (dh: number, da: number) => c[Math.min(HN - 1, Math.max(0, hi + dh)) * AN + ((ai + da + AN) % AN)]!
      r[hi * AN + ai] = (4 * s(0, 0) + 2 * (s(0, 1) + s(0, -1) + s(1, 0) + s(-1, 0)) + s(1, 1) + s(1, -1) + s(-1, 1) + s(-1, -1)) / 16
    }
  }
  const at2 = (h: number, deg: number) => r[Math.round((h - H0) / DH) * AN + (Math.round((deg / 360) * AN) % AN)]!
  return {
    n, a, o, d, r, crown: t.crown, root: t.root, pos: t.pos, out: at2(-0.12, 90), in: at2(-0.12, 270),
    right: Math.max(at2(0.3, 0), at2(0.45, 0)), left: Math.max(at2(0.3, 180), at2(0.45, 180)),
  }
}

const radius = (t: Tooth, h: number, ang: number) => {
  const x = Math.min(HN - 1.001, Math.max(0, (h - H0) / DH)), y = ((ang / (2 * Math.PI)) * AN + AN) % AN
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, y1 = (y0 + 1) % AN
  return (t.r[x0 * AN + y0]! * (1 - fy) + t.r[x0 * AN + y1]! * fy) * (1 - fx) + (t.r[(x0 + 1) * AN + y0]! * (1 - fy) + t.r[(x0 + 1) * AN + y1]! * fy) * fx
}

/** Высота сосочка между зубами — доля коронки от края, до которой он доходит. */
const PAPILLA = [0.5, 0.52, 0.54, 0.58, 0.6, 0.64, 0.66]
/** На сколько край десны заходит на коронку у середины зуба. */
const MARGIN = 0.1
/** Насколько высока десна: от плоскости смыкания до основания. */
const BASE = 2.5
/** Запас десны за последним зубом. */
const TAIL = 0.22

/** Разрез десны поперёк дуги в точке s: ширина наружу и внутрь, высота шеек и край (всё — от плоскости смыкания). */
interface Cut { x: number; z: number; ox: number; oz: number; s: number; out: number; in: number; neck: number; top: number; b: number }

/** Среднее по соседям с весом по расстоянию вдоль дуги: зубы разные, а десна идёт ровно. */
const along = (teeth: readonly ArchTooth[], values: readonly number[], s: number, width: number) => {
  let sum = 0, w = 0
  teeth.forEach((t, i) => { const k = Math.exp(-(((s - t.s) / width) ** 2)); sum += values[i]! * k; w += k })
  return sum / w
}

function cutsOf(list: readonly ArchTooth[], teeth: readonly Tooth[]): { cuts: Cut[]; end: number } {
  const halfOf = list.map((t) => { let u0 = Infinity, u1 = -Infinity; for (let v = 0; v < t.positions.length; v += 3) { if (Math.abs(t.positions[v + 1]!) > t.crown * 0.6) continue; const u = (t.positions[v]! - t.line[0]) * t.along[0] + (t.positions[v + 2]! - t.line[2]) * t.along[2]; u0 = Math.min(u0, u); u1 = Math.max(u1, u) } return (u1 - u0) / 2 })
  // Середина шейки относительно линии краёв — насколько она глубже
  const deep = list.map((t) => dot([t.neck[0] - t.line[0], 0, t.neck[2] - t.line[2]], t.out))
  const last = list[list.length - 1]!, end = last.s + halfOf[halfOf.length - 1]! + TAIL
  const contact = list.slice(0, -1).map((t, i) => t.s + (list[i + 1]!.s - t.s) * (halfOf[i]! / (halfOf[i]! + halfOf[i + 1]!)))
  const cuts: Cut[] = [], N = 360, far = end + 0.9
  for (let i = 0; i <= N; i++) {
    const s = -far + (2 * far * i) / N, r = lineAt(Math.abs(s), 0), over = Math.max(0, Math.abs(s) - LINE_END)
    const at = add(r.at, mul(r.along, over)), side = s > 0 ? -1 : 1
    const d = along(list, deep, s, 0.9), o: V3 = [r.out[0] * side, 0, r.out[2]]
    let k = contact.findIndex((c) => s < c)
    if (k < 0) k = list.length - 1
    const t = list[k]!, left = k ? contact[k - 1]! : t.s - halfOf[k]!, right = k < contact.length ? contact[k]! : t.s + halfOf[k]!
    const mid = (left + right) / 2, b = Math.min(1, Math.abs(s - mid) / ((right - left) / 2)) ** 2.4
    const next = list[s > mid ? Math.min(k + 1, list.length - 1) : Math.max(k - 1, 0)]!
    // Высота сосочка общая для обоих соседей, у последнего зуба край просто опускается
    const edge = (s > mid && k === list.length - 1) || (s < mid && !k)
    const tip = (PAPILLA[Math.min(t.pos, next.pos) - 1] ?? 0.66) * (t.crown + next.crown) / 2, base = t.crown - MARGIN
    cuts.push({
      x: at[0] * side + o[0] * d, z: at[2] + o[2] * d, ox: o[0], oz: o[2], s, b: edge ? 0 : b,
      out: along(list, teeth.map((q) => q.out), s, 0.7), in: along(list, teeth.map((q) => q.in), s, 0.7),
      neck: along(list, list.map((q) => q.crown), s, 0.45), top: edge ? base : lerp(base, tip, b),
    })
  }
  return { cuts, end }
}

/** Размыть поле (1-2-1 по каждой оси): мелкие складки уходят, край и сосочки остаются. */
function blur(g: Grid, f: Float32Array, times: number) {
  const { nx, ny, nz } = g, line = (start: number, by: number, n: number) => {
    let prev = f[start]!
    for (let i = 1; i < n - 1; i++) { const at = start + i * by, now = f[at]!; f[at] = (prev + 2 * now + f[at + by]!) / 4; prev = now }
  }
  for (let t = 0; t < times; t++) {
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) line(nx * (j + ny * k), 1, nx)
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) line(i + nx * ny * k, nx, ny)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) line(i + nx * j, nx * ny, nz)
  }
}

export interface GumStats { teeth: number; nodes: number; ms: number }

export function buildGum(jaw: Jaw, list: readonly ArchTooth[], h = 0.045): { mesh: MeshData; stats: GumStats } {
  const t0 = performance.now()
  const teeth = list.map(toothOf), up = jaw === 'upper' ? 1 : -1
  const { cuts, end } = cutsOf(list, teeth)
  const field = (p: V3, c: Cut, v: number, near: readonly Tooth[]): number => {
    const y = p[1] * up, deep = y - c.neck
    const flare = 0.03 + 0.1 * step(0.05, 0.7, deep) + 0.08 * step(0.6, 1.5, deep)
    // У середины зуба валик под краем прячется внутрь зуба (край делает воротничок), между зубами сужается к сосочку
    const hide = 0.16 * (1 - c.b) * (1 - step(-0.02, 0.4, deep)), narrow = 1 - 0.5 * step(0, 0.5, -deep)
    let g = Math.max(v - (c.out + flare - hide) * narrow, -v - (c.in + flare - hide) * narrow)
    let collar = Infinity
    for (const t of near) {
      const q = sub(p, t.n), hi = dot(q, t.a), u = dot(q, t.d), w = dot(q, t.o), rho = Math.hypot(u, w)
      if (rho > 1.4 || hi > 1 || hi < -1.2) continue
      const r = radius(t, Math.max(hi, -0.35), Math.atan2(w, u)) + 0.045 + 0.03 * step(0, 0.4, -hi) - 0.5 * step(0.1, 1.2, -hi)
      collar = collar === Infinity ? rho - r : smin(collar, rho - r, 0.2)
    }
    if (collar !== Infinity) g = smin(g, collar, 0.28)
    g = smax(g, c.top - y, 0.06)
    g = smax(g, y - BASE, 0.18)
    return smax(g, Math.abs(c.s) - end, 0.4)
  }
  // Сетка поля — по зубам с запасом
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const t of teeth) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, t.n[k]! - 1.3); hi[k] = Math.max(hi[k]!, t.n[k]! + 1.3) }
  if (up > 0) hi[1] = BASE + 0.2
  else lo[1] = -BASE - 0.2
  const g: Grid = makeGrid(lo, hi, h)
  const data = new Float32Array(g.nx * g.ny * g.nz)
  for (let k = 0; k < g.nz; k++) for (let i = 0; i < g.nx; i++) {
    const x = g.ox + i * h, z = g.oz + k * h
    // Ближайший разрез — один на весь столбец: десна тянется строго вверх, поэтому без складок
    let c = cuts[0]!, best = Infinity
    for (const q of cuts) { const d = (x - q.x) ** 2 + (z - q.z) ** 2; if (d < best) { best = d; c = q } }
    const v = (x - c.x) * c.ox + (z - c.z) * c.oz
    const near = teeth.filter((t) => Math.hypot(x - t.n[0], z - t.n[2]) < 1.5)
    for (let y = 0; y < g.ny; y++) data[i + g.nx * (y + g.ny * k)] = best < 2.6 ? field([x, g.oy + y * h, z], c, v, near) : 1
  }
  blur(g, data, 3)
  const mesh = surfaceNets(g, data)
  return { mesh, stats: { teeth: teeth.length, nodes: data.length, ms: Math.round(performance.now() - t0) } }
}
