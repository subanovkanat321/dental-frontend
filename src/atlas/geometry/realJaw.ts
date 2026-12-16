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
