/**
 * Зубы сбоку: 16 настоящих форм (BodyParts3D, models/jaw.glb) — 11–18 и 31–38 — с губной или щёчной стороны, с корнями. Все в
 * одном масштабе и одном свете: из них собраны и карта зубов, и ряд на листе плана. Свет спереди и симметричный: зубы другой
 * стороны — зеркало картинки, и тени у них не «с другой стороны».
 *
 * У каждого места своя форма: раньше форм было девять, повёрнутых «в три четверти», и в ряду было видно, что зубы из разных
 * картинок (владелец 2026-12-27: «зубы красивые, но все зубы не так смотрятся»).
 */
import * as THREE from 'three'

import { loadRealJaw, realTooth, type RealMesh } from '../../src/atlas/geometry/realJaw'
import { realToothFrame, realToothGeometry } from '../../src/atlas/engine/realParts'
import type { RootRole } from '../../src/medical/canals'
import { CEMENT, ENAMEL, lin, smooth, type Look } from './look'

type Jaw = 'upper' | 'lower'
/** Позиция 1–8: ширина коронки, её высота и длина корня, мм — средние у взрослого (Wheeler), модель к ним подтягиваем. */
const SIZE: Record<Jaw, [number, number, number][]> = {
  upper: [[8.6, 10.8, 13], [6.8, 9.4, 13.2], [7.7, 10.2, 16.4], [7.1, 8.8, 14], [6.8, 8.3, 14], [10.2, 7.6, 13], [9.4, 7.2, 12], [8.5, 6.6, 11]],
  lower: [[5.3, 9, 12.6], [5.9, 9.4, 13.6], [7, 10.6, 15.6], [7.1, 8.8, 14.2], [7.1, 8.2, 14.4], [11.2, 7.6, 13.8], [10.6, 7, 12.8], [9.8, 6.6, 11]],
}
/** Рисунок — 40 × 72 единиц, как у карты зубов; единица — столько миллиметров (клык с корнем входит целиком). */
const [W, H, MM] = [40, 72, 29 / 72]
/** Шейка на рисунке: у верхнего зуба корень вверх, у нижнего — вниз. */
const NECK = { upper: 44, lower: 28 }
/** Клетка, px: хватает печати 300 dpi. */
const CELL = { w: 240, h: 432 }
/** Граница эмали и корня — дугой: посередине зуба эмаль спускается к корню, к соседям поднимается; на столько мм. У передних круче. */
const ARC = [2.6, 2.4, 2.4, 1.2, 1.2, 0.8, 0.7, 0.6]
/** Где на этой дуге шейка: доля её высоты от нижней точки. */
const DIP = 0.45
/** Поворот зуба к зрителю, градусы: вокруг своей оси, наклон к зрителю и в плоскости рисунка. Нет — как стоит во рту. */
type Pose = [number, number, number]
const POSE: Record<number, Pose> = {
  14: [-12, -10, -2], 15: [-10, -10, -9], 16: [10, -12, -4], 17: [-20, -10, -2], 18: [14, -10, 0],
  33: [0, 0, -3], 34: [0, -10, -2], 35: [0, -10, 0], 36: [-20, -12, 3], 37: [-12, -10, 0], 38: [10, -10, 0],
}

/** Сглаженные нормали: сетка модели упрощена, и на широких коронках видны её грани. Каждую усредняем с соседними, несколько раз. */
function softNormals(at: Float32Array, normal: Float32Array, index: ArrayLike<number>, times = 6) {
  // Точки шва повторяются с одним местом — считаем их одной
  const same = new Map<string, number>(), id = new Uint32Array(at.length / 3)
  for (let i = 0; i < id.length; i++) {
    const key = [0, 1, 2].map((j) => Math.round(at[i * 3 + j]! * 500)).join()
    if (!same.has(key)) same.set(key, i)
    id[i] = same.get(key)!
  }
  const near = new Map<number, Set<number>>()
  const link = (a: number, b: number) => { if (!near.has(a)) near.set(a, new Set()); near.get(a)!.add(b) }
  for (let i = 0; i < index.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const [p, q] = [id[index[i + a]!]!, id[index[i + b]!]!]; link(p, q); link(q, p) }
  let now = normal.slice()
  for (let t = 0; t < times; t++) {
    const next = now.slice()
    for (const [v, around] of near) {
      const sum = [0, 1, 2].map((j) => now[v * 3 + j]!)
      for (const u of around) for (let j = 0; j < 3; j++) sum[j]! += now[u * 3 + j]! * 0.6
      const len = Math.hypot(...sum) || 1
      for (let j = 0; j < 3; j++) next[v * 3 + j] = sum[j]! / len
    }
    now = next
  }
  for (let i = 0; i < id.length; i++) for (let j = 0; j < 3; j++) normal[i * 3 + j] = now[id[i]! * 3 + j]!
}

type Pt = [number, number]
type Tooth = { neck: number; tip: number; hw: number; edge: Pt; roots: RootRole[]; canals: Pt[][]; outline: string }

const round = (k: number) => Math.round(k * 10) / 10

/** Зуб в миллиметрах рисунка: x — вправо, y — вверх (0 — шейка), z — к зрителю; коронка верхнего — вниз. */
function toothGeometry(fdi: number, meshes: Map<string, RealMesh>, pose: Pose = POSE[fdi] ?? [0, 0, 0]) {
  const jaw: Jaw = fdi < 30 ? 'upper' : 'lower', pos = fdi % 10 - 1
  const [width, crown, root] = SIZE[jaw][pos]!
  const src = realToothGeometry(fdi, meshes), t = realTooth(fdi)
  if (!src || !t) throw new Error(`нет зуба ${fdi}`)
  const f = realToothFrame(fdi)
  const up = jaw === 'upper' ? f.axis.clone().negate() : f.axis.clone()
  const right = new THREE.Vector3().crossVectors(up, f.out)
  const [yaw, pitch, roll] = pose.map((d) => (d * Math.PI) / 180) as Pose
  const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'ZXY'))
  const p = src.getAttribute('position'), n = src.getAttribute('normal')
  const v = new THREE.Vector3(), w = new THREE.Vector3()
  const P: number[] = [], N: number[] = []
  let tip = 0, apex = 0
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(f.neck); w.fromBufferAttribute(n, i)
    // Рамка рисунка: x — вправо, y — к коронке, z — к зрителю; поворот — вокруг середины коронки
    const c = t.crownH * 0.5
    v.set(v.dot(right), v.dot(f.axis) - c, v.dot(f.out)).applyMatrix4(turn); v.y += c; v.multiplyScalar(9)
    w.set(w.dot(right), w.dot(f.axis), w.dot(f.out)).transformDirection(turn)
    P.push(v.x, v.y, v.z); N.push(w.x, w.y, w.z)
    tip = Math.max(tip, v.y); apex = Math.min(apex, v.y)
  }
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < P.length; i += 3) if (P[i + 1]! > 0.12 * tip) { lo = Math.min(lo, P[i]!); hi = Math.max(hi, P[i]!) }
  const mid = (lo + hi) / 2, kx = width / (hi - lo), kc = crown / tip, kr = root / -apex
  const sign = jaw === 'upper' ? -1 : 1
  const at = new Float32Array(P.length), normal = new Float32Array(P.length), color = new Float32Array(P.length)
  for (let i = 0; i < P.length; i += 3) {
    const h = P[i + 1]!, k = h > 0 ? kc : kr
    const X = (P[i]! - mid) * kx, Y = h * k
    at.set([X, sign * Y, P[i + 2]!], i)
    v.set(N[i]! / kx, (sign * N[i + 1]!) / k, N[i + 2]!).normalize().toArray(normal, i)
    // Цвет: белая эмаль, у шейки чуть теплее, режущий край чуть прозрачнее (без синевы); корень — слоновая кость, к верхушке темнее
    const cej = ARC[pos]! * (Math.min(1, (X / (width / 2)) ** 2) - DIP)
    const q = Math.min(1, Math.max(0, (Y - cej) / (crown - cej)))
    const warm = 1 - smooth(0, 0.55, q), edge = smooth(0.78, 1, q) * (pos < 3 ? 0.5 : 0.25)
    const enamel = ENAMEL.map((c, j) => c * (1 - warm * [0.03, 0.07, 0.15][j]!) + ([0.93, 0.93, 0.915][j]! - c) * edge)
    const deep = smooth(0, -root, Y), crownM = smooth(cej - 0.35, cej + 0.35, Y)
    const cement = CEMENT.map((c, j) => c - [0.05, 0.06, 0.07][j]! * deep)
    color.set(cement.map((c, j) => lin(c + (enamel[j]! - c) * crownM)), i)
  }
  softNormals(at, normal, src.getIndex()!.array)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geo.setIndex(src.getIndex())
  const neck = NECK[jaw]
  const draw = (x: number, y: number): Pt => [round(W / 2 + x / MM), round(neck - y / MM)]
  const canals = findCanals(at, geo.getIndex()!.array, sign, jaw, crown, root)
  const tooth: Tooth = {
    neck, tip: round(neck - (sign * crown) / MM), hw: round(width / 2 / MM), edge: [round((-DIP * ARC[pos]!) / MM), round(ARC[pos]! / MM)],
    roots: canals.map((c) => c.role), canals: spreadCanals(canals.map((c) => c.line.map(([x, y]) => draw(x, y)))), outline: '',
  }
  return { geo, tooth, jaw }
}

/** Ближе этого, единицы рисунка, две линии каналов сливаются в одну. */
const CANAL_GAP = 3

/**
 * Корни спереди и сзади (премоляр, верхние моляры) на рисунке почти совпадают — и каналы сливались бы в одну линию. Раздвигаем:
 * порядок слева направо — по средней точке канала, от устья к верхушке зазор набирается плавно.
 */
function spreadCanals(lines: Pt[][]): Pt[][] {
  const xAt = (line: Pt[], y: number) => {
    const i = line.findIndex((p, k) => k > 0 && (p[1] - y) * (line[k - 1]![1] - y) <= 0)
    if (i < 0) return Math.abs(line[0]![1] - y) < Math.abs(line.at(-1)![1] - y) ? line[0]![0] : line.at(-1)![0]
    const [a, b] = [line[i - 1]!, line[i]!]
    return a[1] === b[1] ? a[0] : a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
  }
  const mean = (line: Pt[]) => line.reduce((sum, p) => sum + p[0], 0) / line.length
  const order = lines.map((_, i) => i).sort((a, b) => mean(lines[a]!) - mean(lines[b]!))
  return lines.map((line, own) => line.map(([, y], k) => {
    const gap = CANAL_GAP * smooth(0, 0.4, k / (line.length - 1))
    const xs = order.map((i) => xAt(lines[i]!, y))
    for (let pass = 0; pass < 12; pass++) {
      for (let i = 1; i < xs.length; i++) {
        const push = (gap - (xs[i]! - xs[i - 1]!)) / 2
        if (push > 0) { xs[i - 1]! -= push; xs[i]! += push }
      }
    }
    return [round(xs[order.indexOf(own)]!), y]
  }))
}

type Slice = { x: number; z: number; area: number; loop: Pt[]; up: Slice | null; down: Slice[]; h: number }

/** Сечения корней поперёк оси: замкнутые контуры на высоте h (от шейки, корень — в минус). */
function slice(at: Float32Array, index: ArrayLike<number>, sign: number, h: number): Slice[] {
  const point = new Map<number, Pt>(), next = new Map<number, number[]>()
  const cross = (a: number, b: number): number | null => {
    const ha = sign * at[a * 3 + 1]! - h, hb = sign * at[b * 3 + 1]! - h
    if (ha < 0 === hb < 0) return null
    const key = Math.min(a, b) * 100_000 + Math.max(a, b), t = ha / (ha - hb)
    point.set(key, [at[a * 3]! + (at[b * 3]! - at[a * 3]!) * t, at[a * 3 + 2]! + (at[b * 3 + 2]! - at[a * 3 + 2]!) * t])
    return key
  }
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!]
    const ends = [cross(a, b), cross(b, c), cross(c, a)].filter((k): k is number => k != null)
    if (ends.length !== 2) continue
    for (const [s, e] of [[ends[0]!, ends[1]!], [ends[1]!, ends[0]!]] as const) next.set(s, [...(next.get(s) ?? []), e])
  }
  const seen = new Set<number>(), out: Slice[] = []
  for (const start of next.keys()) {
    if (seen.has(start)) continue
    const loop: Pt[] = []
    for (let k: number | undefined = start; k != null && !seen.has(k); k = next.get(k)?.find((e) => !seen.has(e))) { seen.add(k); loop.push(point.get(k)!) }
    let area = 0, x = 0, z = 0
    loop.forEach(([x0, z0], i) => { const [x1, z1] = loop[(i + 1) % loop.length]!, s = x0 * z1 - x1 * z0; area += s / 2; x += (x0 + x1) * s; z += (z0 + z1) * s })
    if (Math.abs(area) > 0.12) out.push({ x: x / (6 * area), z: z / (6 * area), area: Math.abs(area), loop, up: null, down: [], h })
  }
  return out
}

/** Каналы: оси корней по сечениям модели — от камеры пульпы к верхушке каждого корня; какой корень какой — по месту. */
function findCanals(at: Float32Array, index: ArrayLike<number>, sign: number, jaw: Jaw, crown: number, root: number): { role: RootRole; line: Pt[] }[] {
  const inside = (s: Slice, x: number, z: number) => s.loop.reduce((odd, [x0, z0], i) => {
    const [x1, z1] = s.loop[(i + 1) % s.loop.length]!
    return z0 > z !== z1 > z && x < ((x1 - x0) * (z - z0)) / (z1 - z0) + x0 ? !odd : odd
  }, false)
  const biggest = (list: Slice[]) => list.reduce((a, b) => (b.area > a.area ? b : a))
  const step = root / 26
  let above = [biggest(slice(at, index, sign, -0.6))]
  const top = above[0]!, leaves: Slice[] = []
  for (let h = -0.6 - step; h > -root + 0.5; h -= step) {
    const now = slice(at, index, sign, h)
    for (const s of now) {
      s.up = above.find((a) => inside(a, s.x, s.z)) ?? above.reduce((a, b) => (Math.hypot(b.x - s.x, b.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? b : a))
      s.up.down.push(s)
    }
    leaves.push(...above.filter((a) => !a.down.length))
    if (!now.length) { above = []; break }
    above = now
  }
  leaves.push(...above)
  const branch = (s: Slice) => { const list = [s]; while (list[0]!.up && list[0]!.up.down.length === 1) list.unshift(list[0]!.up); return list }
  // Короткий выступ — не корень
  const found = leaves.map(branch).filter((b, _, all) => all.length === 1 || b[0]!.h - b[b.length - 1]!.h > 2.4)
  const chamber: Pt = [top.x * 0.5, sign * crown * 0.3]
  const lines = (found.length ? found : [branch(leaves[0]!)]).map((b) => {
    const single = b[0] === top, first = b[0]!
    const points: Pt[] = single ? [] : [[top.x + (first.x - top.x) * 0.55, -0.3 * sign]]
    b.forEach((s, i) => { if (i % 2 === 0 || i === b.length - 1) points.push([s.x, sign * s.h]) })
    return { x: b.reduce((a, s) => a + s.x, 0) / b.length, z: b.reduce((a, s) => a + s.z, 0) / b.length, line: [chamber, ...points] }
  })
  if (lines.length === 1) return [{ role: 'c', line: lines[0]!.line }]
  // Нижние: мезиальный — слева (3-я четверть); верхние: нёбный — дальний от зрителя, мезиальный щёчный — справа (1-я четверть)
  if (jaw === 'lower') return lines.sort((a, b) => a.x - b.x).slice(0, 2).map((l, i) => ({ role: i ? 'd' : 'm', line: l.line }))
  lines.sort((a, b) => a.z - b.z)
  if (lines.length === 2) return [{ role: 'b', line: lines[1]!.line }, { role: 'l', line: lines[0]!.line }]
  const [palatal, ...buccal] = lines.slice(0, 3); buccal.sort((a, b) => a.x - b.x)
  return [{ role: 'p', line: palatal!.line }, { role: 'db', line: buccal[0]!.line }, { role: 'mb', line: buccal[1]!.line }]
}

/** Контур зуба на рисунке (для подсветки и пунктира удалённого): обход края по прозрачности, затем упрощение. */
function outlineOf(source: HTMLCanvasElement): string {
  const c = document.createElement('canvas'); c.width = CELL.w; c.height = CELL.h
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height).data
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < c.width && y < c.height && d[(y * c.width + x) * 4 + 3]! > 45
  let start: Pt | null = null
  for (let y = 0; y < c.height && !start; y++) for (let x = 0; x < c.width; x++) if (on(x, y)) { start = [x, y]; break }
  if (!start) return ''
  const around: Pt[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
  const path: Pt[] = [start]
  let [x, y] = start, dir = 6
  for (let guard = 0; guard < 6000; guard++) {
    let k = 0
    for (; k < 8; k++) { const t = (dir + 6 + k) % 8, [dx, dy] = around[t]!; if (on(x + dx, y + dy)) { x += dx; y += dy; dir = t; break } }
    if (k === 8 || (x === start[0] && y === start[1])) break
    path.push([x, y])
  }
  const soft = path.map((_, i) => {
    let sx = 0, sy = 0
    for (let k = -3; k <= 3; k++) { const q = path[(i + k + path.length) % path.length]!; sx += q[0]; sy += q[1] }
    return [((sx / 7 + 0.5) * W) / c.width, ((sy / 7 + 0.5) * H) / c.height] as Pt
  })
  const simple = (list: Pt[]): Pt[] => {
    if (list.length < 3) return list
    const [a, b] = [list[0]!, list[list.length - 1]!], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    let far = 0, at = 0
    for (let i = 1; i < list.length - 1; i++) {
      const q = list[i]!, off = len < 0.01 ? Math.hypot(q[0] - a[0], q[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / len
      if (off > far) { far = off; at = i }
    }
    return far < 0.14 ? [a, b] : [...simple(list.slice(0, at + 1)).slice(0, -1), ...simple(list.slice(at))]
  }
  const half = Math.floor(soft.length / 2)
  const points = [...simple(soft.slice(0, half + 1)).slice(0, -1), ...simple(soft.slice(half))]
  return `M${points.map((q) => `${round(q[0])} ${round(q[1])}`).join('L')}Z`
}

/** ?try=16:0,0,0;16:10,0,0 — примерка поворотов одного зуба вместо всего набора. */
function asked(): { fdi: number; pose?: Pose }[] {
  const tries = new URLSearchParams(location.search).get('try')
  if (!tries) return [11, 12, 13, 14, 15, 16, 17, 18, 31, 32, 33, 34, 35, 36, 37, 38].map((fdi) => ({ fdi }))
  return tries.split(';').map((q) => { const [n, a] = q.split(':'); return { fdi: Number(n), pose: a!.split(',').map(Number) as Pose } })
}

/** Все зубы сбоку: картинка (в `ss` раз крупнее клетки) и разметка каждого. */
export async function drawSide({ renderer, scene, material, uSign }: Look, ss: number): Promise<{ cell: typeof CELL; teeth: { name: string; png: string; tooth: Tooth }[] }> {
  const meshes = await loadRealJaw()
  renderer.setSize(CELL.w * ss, CELL.h * ss, false)
  const camera = new THREE.OrthographicCamera((-W / 2) * MM, (W / 2) * MM, 1, -1, 0.1, 100)
  camera.position.set(0, 0, 40)
  const teeth = asked().map(({ fdi, pose }) => {
    const { geo, tooth, jaw } = toothGeometry(fdi, meshes, pose)
    const mesh = new THREE.Mesh(geo, material)
    scene.add(mesh)
    camera.top = tooth.neck * MM; camera.bottom = camera.top - H * MM; camera.updateProjectionMatrix()
    uSign.value = jaw === 'upper' ? -1 : 1
    renderer.render(scene, camera)
    const out = { name: `${jaw === 'upper' ? 'u' : 'l'}${fdi % 10}`, png: renderer.domElement.toDataURL('image/png'), tooth: { ...tooth, outline: outlineOf(renderer.domElement) } }
    scene.remove(mesh); geo.dispose()
    return out
  })
  return { cell: CELL, teeth }
}
