/**
 * Настоящая челюсть для «Челюсти» атласа (BodyParts3D, CC BY-SA 2.1 JP — см. models/CREDITS.md): кости и 28 зубов на
 * своих местах из models/jaw.glb, их размеры и точки — в realJaw.gen.ts (оба файла делает scripts/jaw-real.mjs).
 * Третьих моляров в базе нет: «восьмёрка» — копия «семёрки», чуть меньше и сдвинутая назад на её ширину.
 */
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

import jawUrl from '../models/jaw.glb?url'
import { REAL_JAW_NERVE, REAL_JAW_SINUS, REAL_JAW_TEETH } from './realJaw.gen'

export { REAL_JAW_NERVE, REAL_JAW_SINUS } from './realJaw.gen'
export const JAW_URL = jawUrl

type V3 = [number, number, number]
export interface RealTooth {
  neck: V3
  axis: V3
  tip: V3
  apex: V3
  crownH: number
  rootLen: number
  canals: V3[][]
  /** Зуб мудрости: копия «семёрки» — сдвиг и масштаб от неё (у остальных нет). */
  copy?: { from: number; offset: V3; scale: number }
}

const add = (a: readonly number[], b: readonly number[]): V3 => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!]
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]
const mul = (a: readonly number[], s: number): V3 => [a[0]! * s, a[1]! * s, a[2]! * s]
const v3 = (a: readonly number[]): V3 => [a[0]!, a[1]!, a[2]!]

/** Масштаб «восьмёрки» от «семёрки» и её сдвиг назад — доля пути от «шестёрки» к «семёрке». */
const WISDOM_SCALE = 0.9
const WISDOM_STEP = 0.92

const cache = new Map<number, RealTooth>()

/** Зуб по номеру FDI (11–48); не зуб — null. */
export function realTooth(fdi: number): RealTooth | null {
  const hit = cache.get(fdi)
  if (hit) return hit
  const raw = REAL_JAW_TEETH[fdi]
  let t: RealTooth | null = null
  if (raw) {
    t = { neck: v3(raw.neck), axis: v3(raw.axis), tip: v3(raw.tip), apex: v3(raw.apex), crownH: raw.crownH, rootLen: raw.rootLen, canals: raw.canals.map((c) => c.map(v3)) }
  } else if (fdi % 10 === 8 && REAL_JAW_TEETH[fdi - 1] && REAL_JAW_TEETH[fdi - 2]) {
    // Сдвиг «восьмёрки»: как от «шестёрки» к «семёрке»; масштаб — вокруг шейки «семёрки»
    const seven = REAL_JAW_TEETH[fdi - 1]!, six = REAL_JAW_TEETH[fdi - 2]!
    const offset = mul(sub(seven.neck, six.neck), WISDOM_STEP)
    const at = (p: readonly number[]) => add(add(seven.neck, mul(sub(p, seven.neck), WISDOM_SCALE)), offset)
    t = {
      neck: at(seven.neck), axis: v3(seven.axis), tip: at(seven.tip), apex: at(seven.apex), crownH: seven.crownH * WISDOM_SCALE,
      rootLen: seven.rootLen * WISDOM_SCALE, canals: seven.canals.map((c) => c.map(at)), copy: { from: fdi - 1, offset, scale: WISDOM_SCALE },
    }
  }
  if (t) cache.set(fdi, t)
  return t
}

/** Метка зуба: чуть дальше кончика коронки по оси зуба. */
export function realToothTip(fdi: number): V3 {
  const t = realTooth(fdi)
  if (!t) return [0, 0, 0]
  return add(t.tip, mul(t.axis, 0.1))
}

/**
 * Молочный зуб на месте постоянного (3D-карта ребёнка, 2026-12-17). Своих моделей молочных зубов в базе нет, поэтому
 * берём постоянный аналог и уменьшаем: резцы и клык — тот же зуб, меньше; молочные моляры (54/55, 64/65…) по форме —
 * моляры, а не премоляры, поэтому их делаем из «шестёрки» той же четверти, повёрнутой вдоль дуги на месте 4 и 5.
 * Масштаб — по ширине коронки молочного зуба к постоянному аналогу (резец ≈ 6,5 мм к 8,5 мм, второй молочный моляр ≈ 9 мм
 * к 10,5 мм у «шестёрки»); корни уменьшаются тем же масштабом — схема, не анатомия ребёнка.
 */
const PRIMARY_SHAPE: Record<number, { from: number; scale: number }> = {
  1: { from: 1, scale: 0.76 },
  2: { from: 2, scale: 0.76 },
  3: { from: 3, scale: 0.8 },
  4: { from: 6, scale: 0.66 },
  5: { from: 6, scale: 0.76 },
}

/** Как сделан молочный зуб на месте постоянного `slot` (11–45): из какого постоянного и с каким масштабом; места 6–8 — null. */
export function primaryShape(slot: number): { from: number; scale: number } | null {
  const q = Math.floor(slot / 10)
  const s = q >= 1 && q <= 4 ? PRIMARY_SHAPE[slot % 10] : undefined
  return s ? { from: Math.floor(slot / 10) * 10 + s.from, scale: s.scale } : null
}

/** Опорная точка зуба — середина коронки на оси: вокруг неё уменьшаем, чтобы коронка осталась на линии смыкания. */
const pivotOf = (t: RealTooth): V3 => add(t.neck, mul(t.axis, t.crownH * 0.5))

/** Рамка зуба: ось к коронке, направление вдоль дуги (от середины назад) и третья — к щеке или языку. */
function frameOf(fdi: number): [V3, V3, V3] | null {
  const t = realTooth(fdi)
  const q = Math.floor(fdi / 10), pos = fdi % 10
  // Соседи по дуге: у центрального резца «назад к середине» — резец другой стороны
  const prev = realTooth(pos === 1 ? (q % 2 ? q + 1 : q - 1) * 10 + 1 : fdi - 1)
  const next = realTooth(fdi + 1) ?? t
  if (!t || !prev || !next) return null
  const a = t.axis
  const raw = sub(next.neck, prev.neck)
  const d = raw[0] * a[0] + raw[1] * a[1] + raw[2] * a[2]
  const along = sub(raw, mul(a, d))
  const l = Math.hypot(...along) || 1
  const m = mul(along, 1 / l)
  const b: V3 = [a[1] * m[2] - a[2] * m[1], a[2] * m[0] - a[0] * m[2], a[0] * m[1] - a[1] * m[0]]
  return [a, m, b]
}

/**
 * Матрица молочного зуба (4×4 по столбцам, как Matrix4.fromArray): переносит сетку постоянного аналога на место
 * `slot` — уменьшает вокруг середины коронки и поворачивает рамку аналога в рамку места. Резцы и клык — без поворота.
 */
export function primaryMatrix(slot: number): number[] | null {
  const shape = primaryShape(slot)
  const to = realTooth(slot)
  const from = shape && realTooth(shape.from)
  if (!shape || !to || !from) return null
  // R = Fслот · Fаналог^T (у резцов аналог — тот же зуб, R = единичная)
  let R: number[][] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  if (shape.from !== slot) {
    const fs = frameOf(slot), ff = frameOf(shape.from)
    if (!fs || !ff) return null
    R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => fs[0][i]! * ff[0][j]! + fs[1][i]! * ff[1][j]! + fs[2][i]! * ff[2][j]!))
  }
  const s = shape.scale
  const pf = pivotOf(from), pt = pivotOf(to)
  // p' = pt + s·R·(p − pf)
  const tr = [0, 1, 2].map((i) => pt[i]! - s * (R[i]![0]! * pf[0] + R[i]![1]! * pf[1] + R[i]![2]! * pf[2]))
  return [
    s * R[0]![0]!, s * R[1]![0]!, s * R[2]![0]!, 0,
    s * R[0]![1]!, s * R[1]![1]!, s * R[2]![1]!, 0,
    s * R[0]![2]!, s * R[1]![2]!, s * R[2]![2]!, 0,
    tr[0]!, tr[1]!, tr[2]!, 1,
  ]
}

const applyM = (m: readonly number[], p: readonly number[]): V3 => [
  m[0]! * p[0]! + m[4]! * p[1]! + m[8]! * p[2]! + m[12]!,
  m[1]! * p[0]! + m[5]! * p[1]! + m[9]! * p[2]! + m[13]!,
  m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!,
]

const primaryCache = new Map<number, RealTooth>()

/** Молочный зуб на месте `slot` в тех же точках, что постоянный (шейка, ось, кончик — для метки), или null. */
export function primaryTooth(slot: number): RealTooth | null {
  const hit = primaryCache.get(slot)
  if (hit) return hit
  const m = primaryMatrix(slot)
  const shape = primaryShape(slot)
  const from = shape && realTooth(shape.from)
  if (!m || !shape || !from) return null
  const neck = applyM(m, from.neck), tip = applyM(m, from.tip)
  const ax = sub(applyM(m, add(from.neck, from.axis)), neck)
  const l = Math.hypot(...ax) || 1
  const t: RealTooth = {
    neck, tip, apex: applyM(m, from.apex), axis: mul(ax, 1 / l), crownH: from.crownH * shape.scale,
    rootLen: from.rootLen * shape.scale, canals: from.canals.map((c) => c.map((p) => applyM(m, p))),
  }
  primaryCache.set(slot, t)
  return t
}

/** Точки меток кости, нерва и пазухи на «Челюсти» (нижние — в координатах нижней челюсти, y < 0). */
export function realJawAnchors(): { nerve: V3; jawbone: V3; sinus: V3 } {
  const n = REAL_JAW_NERVE.left
  const s = REAL_JAW_SINUS.left
  // Кость — у угла нижней челюсти слева: ниже входа нерва в канал, подальше от метки нерва
  const n0 = n[0]!
  return {
    nerve: v3(n[3]!),
    jawbone: [n0[0]! + 0.4, n0[1]! - 1.4, n0[2]! + 0.3],
    sinus: [s.center[0]!, s.center[1]! + s.radii[1]! * 0.4, s.center[2]!],
  }
}

export interface RealMesh {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
}

interface Gltf {
  nodes: { name: string; mesh: number; translation: number[]; scale: number[] }[]
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[]
  accessors: { bufferView: number; count: number }[]
  bufferViews: { extensions: { EXT_meshopt_compression: { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string } } }[]
}

/** Разобрать jaw.glb (структура известна: позиции int16, нормали int8, индексы uint16, сжатие meshopt). */
export async function parseJawGlb(buf: ArrayBuffer): Promise<Map<string, RealMesh>> {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('jaw.glb: не GLB')
  const jsonLen = dv.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as Gltf
  const binStart = 20 + jsonLen + 8
  await MeshoptDecoder.ready
  const decode = (accessor: number): Uint8Array => {
    const m = json.bufferViews[json.accessors[accessor]!.bufferView]!.extensions.EXT_meshopt_compression
    const out = new Uint8Array(m.count * m.byteStride)
    MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, new Uint8Array(buf, binStart + m.byteOffset, m.byteLength), m.mode, 'NONE')
    return out
  }
  const result = new Map<string, RealMesh>()
  for (const node of json.nodes) {
    const prim = json.meshes[node.mesh]!.primitives[0]!
    const { POSITION: pa, NORMAL: na } = prim.attributes as { POSITION: number; NORMAL: number }
    const n = json.accessors[pa]!.count
    const P = new Int16Array(decode(pa).buffer)
    const N = new Int8Array(decode(na).buffer)
    const I = new Uint16Array(decode(prim.indices).buffer)
    const s = node.scale[0]!, [tx, ty, tz] = node.translation as V3
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3)
    for (let v = 0; v < n; v++) {
      positions[v * 3] = P[v * 4]! * s + tx
      positions[v * 3 + 1] = P[v * 4 + 1]! * s + ty
      positions[v * 3 + 2] = P[v * 4 + 2]! * s + tz
      const x = Math.max(N[v * 4]! / 127, -1), y = Math.max(N[v * 4 + 1]! / 127, -1), z = Math.max(N[v * 4 + 2]! / 127, -1)
      const l = Math.hypot(x, y, z) || 1
      normals[v * 3] = x / l; normals[v * 3 + 1] = y / l; normals[v * 3 + 2] = z / l
    }
    result.set(node.name, { positions, normals, indices: Uint32Array.from(I) })
  }
  return result
}

let loading: Promise<Map<string, RealMesh>> | null = null

/** Скачать и разобрать челюсть (один раз за сессию страницы). */
export function loadRealJaw(url: string = jawUrl): Promise<Map<string, RealMesh>> {
  loading ??= fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Модель челюсти: HTTP ${r.status}`)
    return r.arrayBuffer()
  }).then(parseJawGlb)
  loading.catch(() => { loading = null })
  return loading
}
