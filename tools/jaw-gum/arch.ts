import { realTooth, type RealMesh } from '../../src/atlas/geometry/realJaw'

/**
 * Ровная зубная дуга для окна «Зубы в 3D» (2026-12-29, владелец: «у них 3д ровные, у нас кривой»). Формы зубов — настоящие
 * (BodyParts3D), а стоят они не так, как у того человека, а как в учебнике: одна сторона — зеркало другой, края и бугры на одной
 * плоскости и на одной гладкой линии, соседние коронки касаются. Настоящая расстановка — в «Челюсти» атласа.
 *
 * Координаты: 1 — это 9 мм, x — влево у пациента, y — вверх, z — вперёд; плоскость смыкания y = 0, верхние зубы выше неё.
 */
export type V3 = [number, number, number]
export type Jaw = 'upper' | 'lower'

export interface ArchTooth {
  fdi: number
  pos: number
  jaw: Jaw
  /** Рамка: шейка, ось к коронке, вдоль дуги назад, наружу к губе или щеке. */
  neck: V3
  axis: V3
  along: V3
  out: V3
  crown: number
  root: number
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
  canals: V3[][]
  /** Место на дуге: расстояние середины коронки от середины дуги (справа у пациента — с минусом) и её край там же. */
  s: number
  line: V3
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))

/** Зуб сам по себе: u — вдоль дуги назад, h — к краю коронки, w — наружу; ноль — в шейке. */
interface Shape {
  pos: number
  crown: number
  root: number
  p: Float32Array
  n: Float32Array
  indices: Uint32Array
  canals: V3[][]
}

/** Длиннее корни не рисуем: у клыка он выходил бы из десны. */
const MAX_ROOT = 1.3

/** Поворот вокруг своей оси и наклоны, градусы: [поворот, наклон вдоль дуги, наклон наружу] — подобраны на глаз по виду спереди и сверху. */
const SET: Record<Jaw, [number, number, number][]> = {
  upper: [[0, 3, 0], [0, 0, 0], [0, 0, 0], [-10, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
  lower: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
}
/** Наклон корня наружу-внутрь: коронки передних смотрят чуть вперёд, боковых — почти прямо. */
const TORQUE: Record<Jaw, number[]> = { upper: [14, 12, 5, 0, 0, 0, 0, 0], lower: [10, 10, 5, 0, -4, -8, -8, -8] }

/**
 * Откуда форма, если не «свой» зуб справа: слева она бывает чище. Верхние боковой резец и клык у этого человека сколоты и
 * стёрты — на блестящей эмали видны вмятины; боковой делаем из центрального, у́же, а клык — из нижнего. size — вдоль дуги, высота, толщина.
 */
const SHAPE: Record<Jaw, Record<number, { fdi: number; size?: V3 }>> = {
  upper: { 2: { fdi: 11, size: [0.8, 0.9, 0.85] }, 3: { fdi: 43, size: [1.1, 1.1, 1] }, 4: { fdi: 24 } },
  lower: { 5: { fdi: 35 } },
}

/** Обход треугольников в другую сторону — для зеркальной сетки. */
const inside = (indices: Uint32Array) => { const r = indices.slice(); for (let i = 0; i < r.length; i += 3) { r[i + 1] = indices[i + 2]!; r[i + 2] = indices[i + 1]! } return r }

const rad = (deg: number) => (deg * Math.PI) / 180

function turn(points: Float32Array, i: number, k: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  for (let v = 0; v < points.length; v += 3) {
    const a = points[v + i]!, b = points[v + k]!
    points[v + i] = a * c - b * s
    points[v + k] = a * s + b * c
  }
}

function shapeOf(jaw: Jaw, pos: number, meshes: Map<string, RealMesh>): Shape {
  const from = SHAPE[jaw][pos] ?? { fdi: (jaw === 'upper' ? 10 : 40) + Math.min(pos, 7) }
  const own = from.fdi % 10, q = from.fdi - own, left = q === 20 || q === 30, flipped = left !== ((q > 20) !== (jaw === 'lower')), t = realTooth(from.fdi)!, src = meshes.get(`t${from.fdi}`)!
  const prev = realTooth(own === 1 ? { 10: 21, 20: 11, 30: 41, 40: 31 }[q]! : q + own - 1)!, next = realTooth(q + own + 1)!
  const a = norm(t.axis), raw = sub(next.neck, prev.neck), d = norm(sub(raw, mul(a, dot(raw, a))))
  let o = cross(a, d)
  if (dot(o, sub(t.neck, [0, t.neck[1], -3.2])) < 0) o = mul(o, -1)
  const k = pos === 8 ? 0.9 : 1, [ku, kh, kw] = from.size ?? [1, 1, 1], squash = Math.min(1, MAX_ROOT / (t.rootLen * k * kh))
  const local = (P: readonly number[], point: boolean): V3 => {
    const e = point ? sub(P, t.neck) : (P as V3)
    const h = dot(e, a)
    return [dot(e, d) * (point ? k * ku : 1), point ? h * k * kh * (h < 0 ? squash : 1) : h, dot(e, o) * (point ? k * kw : 1)]
  }
  const p = new Float32Array(src.positions.length), n = new Float32Array(p.length)
  for (let v = 0; v < p.length; v += 3) {
    p.set(local(src.positions.subarray(v, v + 3) as unknown as number[], true), v)
    n.set(local(src.normals.subarray(v, v + 3) as unknown as number[], false), v)
  }
  const lines = t.canals.map((c) => Float32Array.from(c.flatMap((x) => local(x, true))))
  const crown = t.crownH * k * kh
  calm(p, n, src.indices, 10, crown * 0.05)
  const spin = (i: number, j: number, angle: number) => { for (const x of [p, n, ...lines]) turn(x, i, j, angle) }
  // Поворот вокруг оси: у резцов и моляров — чтобы коронка сверху встала в самый узкий прямоугольник вдоль дуги
  if (own !== 3) spin(0, 2, yawOf(p, crown, own < 3 ? 0.7 : 0.35))
  // Край резца и бугры моляра — горизонтально вдоль дуги
  if (own !== 3) spin(0, 1, -levelOf(p, crown))
  const [yaw, lean, tilt] = SET[jaw][pos - 1]!
  spin(0, 2, rad(yaw)); spin(0, 1, rad(lean)); spin(1, 2, rad(TORQUE[jaw][pos - 1]! + tilt) - torqueOf(p, crown))
  return { pos, crown, root: t.rootLen * k * kh * squash, p, n, indices: flipped ? inside(src.indices) : src.indices, canals: lines.map((l) => Array.from({ length: l.length / 3 }, (_, i) => [l[i * 3]!, l[i * 3 + 1]!, l[i * 3 + 2]!] as V3)) }
}

/**
 * Сгладить сетку коронки, не ужимая её (Таубин: шаг внутрь, шаг наружу): у настоящих зубов — сколы и грани от сканера, на блестящей
 * эмали они читались как вмятины. Корень не трогаем. Нормали считаем заново.
 */
function calm(p: Float32Array, n: Float32Array, indices: Uint32Array, times: number, from: number) {
  const ids = new Map<string, number>(), id = new Uint32Array(p.length / 3), at: number[] = []
  for (let v = 0; v < id.length; v++) {
    const key = `${Math.round(p[v * 3]! * 4000)},${Math.round(p[v * 3 + 1]! * 4000)},${Math.round(p[v * 3 + 2]! * 4000)}`
    let i = ids.get(key)
    if (i === undefined) { i = ids.size; ids.set(key, i); at.push(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!) }
    id[v] = i
  }
  const near = Array.from({ length: ids.size }, () => new Set<number>())
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) { const a = id[indices[i + k]!]!, b = id[indices[i + (k + 1) % 3]!]!; if (a !== b) { near[a]!.add(b); near[b]!.add(a) } }
  for (let t = 0; t < times * 2; t++) {
    const old = at.slice(), f = t % 2 ? -0.53 : 0.5
    near.forEach((set, i) => {
      if (old[i * 3 + 1]! < from || !set.size) return
      for (let k = 0; k < 3; k++) { let sum = 0; for (const j of set) sum += old[j * 3 + k]!; at[i * 3 + k] = old[i * 3 + k]! + f * (sum / set.size - old[i * 3 + k]!) }
    })
  }
  const N = new Float32Array(at.length), P = (i: number): V3 => [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!]
  let same = 0
  for (let i = 0; i < indices.length; i += 3) {
    const t = [id[indices[i]!]!, id[indices[i + 1]!]!, id[indices[i + 2]!]!], c = cross(sub(P(t[1]!), P(t[0]!)), sub(P(t[2]!), P(t[0]!)))
    for (const j of t) for (let k = 0; k < 3; k++) N[j * 3 + k]! += c[k]!
    same += dot(c, n.subarray(indices[i]! * 3, indices[i]! * 3 + 3) as unknown as number[])
  }
  // Рамка зуба может быть левой — тогда обход треугольников смотрит внутрь
  const sign = same < 0 ? -1 : 1
  for (let v = 0; v < id.length; v++) { p.set(P(id[v]!), v * 3); const i = id[v]! * 3; n.set(mul(norm([N[i]!, N[i + 1]!, N[i + 2]!]), sign), v * 3) }
}

const each = (p: Float32Array, f: (u: number, h: number, w: number) => void) => { for (let v = 0; v < p.length; v += 3) f(p[v]!, p[v + 1]!, p[v + 2]!) }

/** Угол, при котором коронка (выше доли `from`) занимает наименьший прямоугольник. */
function yawOf(p: Float32Array, crown: number, from: number): number {
  let best = 0, area = Infinity
  for (let deg = -30; deg <= 30; deg++) {
    const c = Math.cos(rad(deg)), s = Math.sin(rad(deg))
    let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity
    each(p, (u, h, w) => {
      if (h < crown * from) return
      const x = u * c - w * s, z = u * s + w * c
      u0 = Math.min(u0, x); u1 = Math.max(u1, x); w0 = Math.min(w0, z); w1 = Math.max(w1, z)
    })
    const A = (u1 - u0) * (w1 - w0) * (1 + Math.abs(deg) * 0.002)
    if (A < area) { area = A; best = rad(deg) }
  }
  return best
}

/** Наклон края вдоль дуги: самые высокие точки передней и задней трети коронки. */
function levelOf(p: Float32Array, crown: number): number {
  let u0 = Infinity, u1 = -Infinity
  each(p, (u, h) => { if (h > crown * 0.5) { u0 = Math.min(u0, u); u1 = Math.max(u1, u) } })
  const third = (u1 - u0) / 3
  const a: [number, number] = [0, -Infinity], b: [number, number] = [0, -Infinity]
  each(p, (u, h) => { if (u < u0 + third && h > a[1]) { a[0] = u; a[1] = h } if (u > u1 - third && h > b[1]) { b[0] = u; b[1] = h } })
  return Math.max(-0.3, Math.min(0.3, Math.atan2(b[1] - a[1], b[0] - a[0])))
}

/** Куда смотрит наружная стенка коронки: угол между ней и вертикалью (положительный — край дальше шейки). */
function torqueOf(p: Float32Array, crown: number): number {
  const at = (h0: number) => { let w1 = -Infinity; each(p, (u, h, w) => { if (Math.abs(h - crown * h0) < crown * 0.12 && Math.abs(u) < 0.3) w1 = Math.max(w1, w) }); return w1 }
  const a = -Math.atan2(at(0.7) - at(0.2), crown * 0.5)
  return Number.isFinite(a) ? Math.max(-0.45, Math.min(0.45, a)) : 0
}

/** Линия краёв и щёчных бугров: «полная» эллиптическая дуга — спереди пологая, у моляров почти прямая. */
const HALF = 3.2, DEPTH = 5.9, POWER = 2.15
/** Нижняя — чуть внутри верхней: верхние зубы перекрывают нижние. */
const INSIDE = 0.2
/** Бугры верхних и нижних заходят друг за друга. */
const LINE = curve()

/** Длина половины дуги: дальше — по прямой. */
export const LINE_END = LINE[LINE.length - 1]!.s

function curve() {
  const pts: { x: number; z: number; s: number }[] = []
  let s = 0
  for (let i = 0; i <= 2000; i++) {
    const k = (i / 2000) * (Math.PI / 2), x = HALF * Math.sin(k) ** (2 / POWER), z = DEPTH * Math.cos(k) ** (2 / POWER)
    if (i) s += Math.hypot(x - pts[i - 1]!.x, z - pts[i - 1]!.z)
    pts.push({ x, z, s })
  }
  return pts
}

/** Точка линии в `s` от середины (сторона x < 0 — правая у пациента): где, куда дальше назад и куда наружу. */
export function lineAt(s: number, inside: number): { at: V3; along: V3; out: V3 } {
  let i = LINE.findIndex((p) => p.s >= s)
  if (i < 1) i = s <= 0 ? 1 : LINE.length - 1
  const a = LINE[Math.max(0, i - 25)]!, b = LINE[Math.min(LINE.length - 1, i + 25)]!, p = LINE[i]!, q = LINE[i - 1]!
  const f = (s - q.s) / (p.s - q.s || 1), along = norm([-(b.x - a.x), 0, b.z - a.z]), out: V3 = [along[2], 0, -along[0]]
  return { at: add([-(q.x + (p.x - q.x) * f), 0, q.z + (p.z - q.z) * f], mul(out, -inside)), along, out }
}

type P2 = [number, number]
/** Выпуклый контур точек (обход Эндрю). */
function hull(pts: P2[]): P2[] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: P2[]) => {
    const r: P2[] = []
    for (const p of list) {
      while (r.length > 1 && (r[r.length - 1]![0] - r[r.length - 2]![0]) * (p[1] - r[r.length - 2]![1]) - (r[r.length - 1]![1] - r[r.length - 2]![1]) * (p[0] - r[r.length - 2]![0]) <= 0) r.pop()
      r.push(p)
    }
    return r.slice(0, -1)
  }
  return [...half(pts), ...half([...pts].reverse())]
}
/** Насколько контуры заходят друг в друга (отрицательное — зазор), по разделяющей оси. */
function overlap(a: P2[], b: P2[]): number {
  let least = Infinity
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!, l = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (l < 1e-6) continue
    const nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l
    const range = (r: P2[]) => { let lo = Infinity, hi = -Infinity; for (const v of r) { const d = v[0] * nx + v[1] * ny; lo = Math.min(lo, d); hi = Math.max(hi, d) } return [lo, hi] as const }
    const [a0, a1] = range(a), [b0, b1] = range(b)
    least = Math.min(least, a1 - b0, b1 - a0)
  }
  return least
}

/** На сколько соседние коронки вжаты друг в друга: чуть-чуть, чтобы между ними не было просвета. */
const PRESS = 0.012

function half(jaw: Jaw, meshes: Map<string, RealMesh>): ArchTooth[] {
  const up = jaw === 'upper' ? 1 : -1, out: ArchTooth[] = []
  let s = 0, prev: P2[] | null = null
  for (let pos = 1; pos <= 8; pos++) {
    const sh = shapeOf(jaw, pos, meshes)
    // Опорная точка: край резца, бугор клыка, щёчные бугры — на линии дуги; самое высокое место — на плоскости смыкания
    let top = -Infinity, u0 = Infinity, u1 = -Infinity
    each(sh.p, (u, h) => { top = Math.max(top, h); if (h > sh.crown * 0.4) { u0 = Math.min(u0, u); u1 = Math.max(u1, u) } })
    let ref = -Infinity, wr = 0
    each(sh.p, (_u, h, w) => { if (w > (pos > 3 ? 0.12 : -9) && h > ref) { ref = h; wr = w } })
    const mid = (u0 + u1) / 2
    const place = (at: number) => {
      const c = lineAt(at, jaw === 'upper' ? 0 : INSIDE), A: V3 = [0, -up, 0]
      const zero = add(add(c.at, mul(c.along, -mid)), add(mul(c.out, -wr), mul(A, -top)))
      const world = (u: number, h: number, w: number): V3 => add(add(zero, mul(c.along, u)), add(mul(A, h), mul(c.out, w)))
      return { world, c, A }
    }
    const outline = (at: number) => { const { world } = place(at), pts: P2[] = []; each(sh.p, (u, h, w) => { if (h > sh.crown * 0.25) { const q = world(u, h, w); pts.push([q[0], q[2]]) } }); return hull(pts) }
    let lo = s, hi = s + 1.6
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2, o = outline(m), deep = prev ? overlap(prev, o) : Math.max(...o.map((x) => x[0]))
      if (deep > PRESS) lo = m; else hi = m
    }
    s = hi
    prev = outline(s)
    const { world, c, A } = place(s)
    const positions = new Float32Array(sh.p.length), normals = new Float32Array(sh.n.length)
    for (let v = 0; v < sh.p.length; v += 3) {
      positions.set(world(sh.p[v]!, sh.p[v + 1]!, sh.p[v + 2]!), v)
      normals.set(add(add(mul(c.along, sh.n[v]!), mul(A, sh.n[v + 1]!)), mul(c.out, sh.n[v + 2]!)), v)
    }
    out.push({ fdi: (jaw === 'upper' ? 10 : 40) + pos, pos, jaw, neck: world(0, 0, 0), axis: A, along: c.along, out: c.out, crown: top, root: sh.root, s: -s, line: c.at, positions, normals, indices: sh.indices, canals: sh.canals.map((l) => l.map((x) => world(...x))) })
  }
  return out
}

const flip = (v: V3): V3 => [-v[0], v[1], v[2]]
function mirror(t: ArchTooth): ArchTooth {
  const m = (a: Float32Array) => { const r = a.slice(); for (let i = 0; i < r.length; i += 3) r[i] = -r[i]!; return r }
  return { ...t, fdi: t.fdi + (t.jaw === 'upper' ? 10 : -10), s: -t.s, line: flip(t.line), neck: flip(t.neck), axis: flip(t.axis), along: flip(t.along), out: flip(t.out), positions: m(t.positions), normals: m(t.normals), indices: inside(t.indices), canals: t.canals.map((l) => l.map(flip)) }
}

/** Все зубы челюсти: справа налево у пациента (18…11, 21…28 или 48…41, 31…38). */
export function buildArch(jaw: Jaw, meshes: Map<string, RealMesh>): ArchTooth[] {
  const right = half(jaw, meshes)
  return [...[...right].reverse(), ...right.map(mirror)]
}
