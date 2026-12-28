/**
 * Десна вокруг настоящих зубов (models/jaw.glb). В анатомической базе десны нет — строим сами, по форме зубов: поле расстояний →
 * сетка (Surface Nets). Из чего сложена:
 *   - воротничок вокруг каждого зуба — его собственный контур (сечение по высоте и углу) плюс тонкая полоска;
 *   - валик вдоль дуги — толще к основанию, над корнями чуть выпуклый, между ними с ложбинкой;
 *   - край — фестонами: у середины зуба на шейке, между зубами сосочек поднимается к контакту коронок;
 *   - основание срезано ровно, с круглой кромкой, за последним зубом — круглый конец.
 * Внутри зубов десна сплошная: у удалённого зуба видно гладкую сомкнутую десну, а не дырку.
 */
import { realTooth, type RealMesh } from '../../src/atlas/geometry/realJaw'
import { realToothGeometry } from '../../src/atlas/engine/realParts'
import { makeGrid, surfaceNets, type Grid, type MeshData } from '../../src/atlas/geometry/mesher'

export type V3 = [number, number, number]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Плавное объединение и пересечение тел: k — на какой ширине скругляется стык. */
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

/** Плоскость смыкания в модели наклонена вниз к губам; этот поворот вокруг оси x (радианы) кладёт её горизонтально. */
export const LEVEL = 0.213
export const levelY = (p: V3) => p[1] * Math.cos(LEVEL) + p[2] * Math.sin(LEVEL)

const ORDER = { upper: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28], lower: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] } as const
export type Jaw = keyof typeof ORDER

/** Сечение зуба: радиус от оси по высоте (от шейки, к коронке — плюс) и углу (0 — вдоль дуги, 90° — к губе). */
const H0 = -2.4, DH = 0.08, HN = 48, AN = 36
type Tooth = { n: V3; a: V3; o: V3; d: V3; r: Float32Array; crown: number; root: number; pos: number; out: number; in: number; left: number; right: number }

function toothOf(fdi: number, prev: V3, next: V3, meshes: Map<string, RealMesh>): Tooth {
  const t = realTooth(fdi)!
  const a = norm(t.axis), n = t.neck
  const raw = sub(next, prev)
  const d = norm(sub(raw, mul(a, dot(raw, a))))
  let o = cross(a, d)
  if (dot(o, sub(n, [0, n[1], -3.2])) < 0) o = mul(o, -1)
  const geo = realToothGeometry(fdi, meshes)!
  const p = geo.getAttribute('position'), idx = geo.getIndex()!
  const r = new Float32Array(HN * AN)
  const put = (q: V3) => {
    const e = sub(q, n), h = dot(e, a), u = dot(e, d), v = dot(e, o)
    const hi = Math.round((h - H0) / DH)
    if (hi < 0 || hi >= HN) return
    const ai = Math.round((Math.atan2(v, u) / (2 * Math.PI)) * AN + AN) % AN
    r[hi * AN + ai] = Math.max(r[hi * AN + ai]!, Math.hypot(u, v))
  }
  const at = (i: number): V3 => [p.getX(i), p.getY(i), p.getZ(i)]
  for (let i = 0; i < idx.count; i += 3) {
    const [A, B, C] = [at(idx.getX(i)), at(idx.getX(i + 1)), at(idx.getX(i + 2))]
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
    n, a, o, d, r, crown: t.crownH, root: t.rootLen, pos: fdi % 10, out: at2(-0.12, 90), in: at2(-0.12, 270),
    right: Math.max(at2(0.3, 0), at2(0.45, 0)), left: Math.max(at2(0.3, 180), at2(0.45, 180)),
  }
}

const radius = (t: Tooth, h: number, ang: number) => {
  const x = Math.min(HN - 1.001, Math.max(0, (h - H0) / DH)), y = ((ang / (2 * Math.PI)) * AN + AN) % AN
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, y1 = (y0 + 1) % AN
  return (t.r[x0 * AN + y0]! * (1 - fy) + t.r[x0 * AN + y1]! * fy) * (1 - fx) + (t.r[(x0 + 1) * AN + y0]! * (1 - fy) + t.r[(x0 + 1) * AN + y1]! * fy) * fx
}

/** Точка дуги между зубами: рамка, ширина валика и насколько поднят сосочек (b: 0 — середина зуба, 1 — контакт). */
type Sample = { n: V3; a: V3; o: V3; d: V3; out: number; in: number; b: number; lift: number; base: number }
const PER = 14
/** Высота сосочка — доля коронки: у передних выше. */
const LIFT = [0.46, 0.46, 0.44, 0.38, 0.36, 0.34, 0.32, 0.3]
/** На сколько край десны заходит на коронку у середины зуба. */
const MARGIN = 0.05

const catmull = (p: V3[], i: number, t: number): V3 => {
  const [a, b, c, d] = [p[Math.max(0, i - 1)]!, p[i]!, p[i + 1]!, p[Math.min(p.length - 1, i + 2)]!]
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * t * t + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * t ** 3)) as V3
}

function samplesOf(teeth: Tooth[], jaw: Jaw): Sample[] {
  const necks = teeth.map((t) => t.n)
  // Основание: чуть дальше самых длинных корней рядом, плавно вдоль дуги
  const reach = teeth.map((t) => { const apex = add(t.n, mul(t.a, -t.root)); return jaw === 'upper' ? levelY(apex) : -levelY(apex) })
  const soft = reach.map((_, i) => { let s = 0, w = 0; for (let j = 0; j < reach.length; j++) { const k = Math.exp(-((i - j) ** 2) / 8); s += reach[j]! * k; w += k } return s / w })
  const out: Sample[] = []
  const push = (n: V3, a: V3, d: V3, s: Omit<Sample, 'n' | 'a' | 'o' | 'd'>) => {
    const A = norm(a), D = norm(sub(d, mul(A, dot(d, A))))
    let O = cross(A, D)
    if (dot(O, sub(n, [0, n[1], -3.2])) < 0) O = mul(O, -1)
    out.push({ n, a: A, o: O, d: D, ...s })
  }
  for (let i = 0; i < teeth.length - 1; i++) {
    const p = teeth[i]!, q = teeth[i + 1]!
    const contact = p.right / (p.right + q.left)
    for (let k = 0; k < PER; k++) {
      const t = k / PER
      const e = step(0, 1, t)
      const b = t < contact ? (t / contact) ** 2.3 : ((1 - t) / (1 - contact)) ** 2.3
      push(catmull(necks, i, t), mix(p.a, q.a, e), mix(p.d, q.d, t), {
        out: lerp(p.out, q.out, e), in: lerp(p.in, q.in, e), b, lift: lerp(LIFT[p.pos - 1]! * p.crown, LIFT[q.pos - 1]! * q.crown, e), base: lerp(soft[i]!, soft[i + 1]!, e),
      })
    }
  }
  const last = teeth[teeth.length - 1]!
  push(last.n, last.a, last.d, { out: last.out, in: last.in, b: 0, lift: LIFT[7]! * last.crown, base: soft[soft.length - 1]! })
  // Направления и ширину сгладить вдоль дуги: наклон соседних зубов бывает разным, десна между ними переходит плавно
  for (let pass = 0; pass < 6; pass++) {
    const c = out.map((s) => ({ ...s }))
    for (let i = 1; i < out.length - 1; i++) {
      const [a, b, d] = [c[i - 1]!, c[i]!, c[i + 1]!]
      const of = (k: 'out' | 'in' | 'base') => (a[k] + 2 * b[k] + d[k]) / 4
      const A = norm(add(add(a.a, mul(b.a, 2)), d.a)), D0 = add(add(a.d, mul(b.d, 2)), d.d), D = norm(sub(D0, mul(A, dot(D0, A))))
      let O = cross(A, D); if (dot(O, b.o) < 0) O = mul(O, -1)
      out[i] = { ...b, a: A, d: D, o: O, out: of('out'), in: of('in'), base: of('base') }
    }
  }
  return out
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

export function buildGum(jaw: Jaw, meshes: Map<string, RealMesh>, h = 0.045): { mesh: MeshData; stats: GumStats } {
  const t0 = performance.now()
  const order = ORDER[jaw]
  const teeth = order.map((fdi, i) => toothOf(fdi, realTooth(order[Math.max(0, i - 1)]!)!.neck, realTooth(order[Math.min(15, i + 1)]!)!.neck, meshes))
  const S = samplesOf(teeth, jaw)
  const END = 0.62
  const field = (p: V3, j0: number, j1: number): number => {
    let best = Infinity, js = 0
    for (let j = j0; j <= j1; j++) {
      const s = S[j]!, e = sub(p, s.n), k = Math.abs(dot(e, s.d)) + 0.12 * Math.abs(dot(e, s.o))
      if (k < best) { best = k; js = j }
    }
    const s = S[js]!, e = sub(p, s.n)
    const along = dot(e, s.d)
    // Плавно между соседними точками дуги: и размеры, и сама рамка — иначе по десне идут складки
    const s2 = S[Math.min(S.length - 1, Math.max(0, js + (along > 0 ? 1 : -1)))]!, e2 = sub(p, s2.n)
    const far = Math.abs(dot(e2, s2.d)), f = s2 === s ? 0 : Math.abs(along) / (Math.abs(along) + far || 1)
    const hh = lerp(dot(e, s.a), dot(e2, s2.a), f), v = lerp(dot(e, s.o), dot(e2, s2.o), f)
    const of = (k: 'out' | 'in' | 'b' | 'lift' | 'base') => lerp(s[k], s2[k], f)
    const b = of('b'), lift = Math.max(0.02, of('lift')), top = MARGIN + lift * b
    const deep = -hh
    const flare = 0.02 + 0.13 * step(0.05, 0.8, deep) + 0.12 * step(0.7, 2, deep)
    const groove = 0.08 * b * step(-0.05, 0.35, deep) * (1 - step(1, 1.9, deep))
    // У середины зуба валик под краем прячется внутрь зуба (край делает воротничок), между зубами — сужается к сосочку
    const hide = 0.16 * (1 - b) * step(-0.4, 0.02, hh), narrow = 1 - 0.5 * step(0, 1, hh / lift)
    const body = Math.max(v - (of('out') + flare - groove - hide) * narrow, -v - (of('in') + flare - groove - hide) * narrow)
    let near = Infinity
    for (const t of teeth) {
      const q = sub(p, t.n), hi = dot(q, t.a), u = dot(q, t.d), w = dot(q, t.o), rho = Math.hypot(u, w)
      if (rho > 1.4 || hi > 1 || hi < -1.2) continue
      const r = radius(t, Math.max(hi, -0.35), Math.atan2(w, u)) + 0.045 + 0.03 * step(0, 0.5, -hi)
      near = near === Infinity ? rho - r : smin(near, rho - r, 0.2)
    }
    let g = near === Infinity ? body : smin(body, near, 0.14)
    g = smax(g, hh - top, 0.06)
    const lv = levelY(p)
    g = smax(g, (jaw === 'upper' ? lv : -lv) - of('base') - 0.12, 0.22)
    if (js === 0 || js === S.length - 1) g = smax(g, (js === 0 ? -along : along) - END, 0.5)
    return g
  }
  // Сетка поля — по зубам с запасом
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const t of teeth) for (const q of [add(t.n, mul(t.a, 0.7)), add(t.n, mul(t.a, -t.root))]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q[k]! - 1); hi[k] = Math.max(hi[k]!, q[k]! + 1) }
  const g: Grid = makeGrid(lo, hi, h)
  const data = new Float32Array(g.nx * g.ny * g.nz)
  for (let k = 0; k < g.nz; k++) for (let i = 0; i < g.nx; i++) {
    const x = g.ox + i * h, z = g.oz + k * h
    // Ближайшие точки дуги для этого столбца — чтобы не перебирать все на каждой высоте
    let a0 = Infinity, a1 = -Infinity, close = false
    for (let j = 0; j < S.length; j++) {
      const s = S[j]!
      const dx = Math.hypot(x - s.n[0], z - s.n[2])
      if (dx < 1.9) { close = true; if (j < a0) a0 = j; if (j > a1) a1 = j }
    }
    for (let y = 0; y < g.ny; y++) data[i + g.nx * (y + g.ny * k)] = close ? field([x, g.oy + y * h, z], a0, a1) : 1
  }
  blur(g, data, 3)
  const mesh = surfaceNets(g, data)
  return { mesh, stats: { teeth: teeth.length, nodes: data.length, ms: Math.round(performance.now() - t0) } }
}
