/**
 * Настоящие формы зубов (BodyParts3D, CC BY-SA 2.1 JP — см. models/CREDITS.md): девять сеток из
 * models/teeth.glb (их делает scripts/tooth-meshes.mjs). Файл грузится лениво — только когда открыли челюсть
 * атласа или страницу спрайтов; в бандл CRM не входит.
 *
 * GLB разбираем сами, без GLTFLoader (он втрое больше всего атласа): структура файла известна — у каждой формы
 * узел с масштабом и сдвигом и одна сетка с позициями int16, нормалями int8, AO uint8 и индексами uint16, буферы
 * сжаты meshopt. Распаковывает их MeshoptDecoder из three (WebAssembly, ~10 КБ).
 */
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

import teethUrl from '../models/teeth.glb?url'
import type { JawShape } from './jawModel'
import type { MeshData } from './mesher'

export { REAL_TEETH } from './realTeeth.gen'
export const TEETH_URL = teethUrl

interface Gltf {
  nodes: { name: string; mesh: number; translation: number[]; scale: number[] }[]
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[]
  accessors: { bufferView: number; count: number }[]
  bufferViews: { byteLength: number; extensions: { EXT_meshopt_compression: { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string } } }[]
}

/** Разобрать teeth.glb: сетки форм (в единицах атласа, шейка на y = 0) с нормалями и AO, без цвета. */
export async function parseTeethGlb(buf: ArrayBuffer): Promise<Map<JawShape, MeshData>> {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('teeth.glb: не GLB')
  const jsonLen = dv.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as Gltf
  const binStart = 20 + jsonLen + 8
  await MeshoptDecoder.ready
  const decode = (accessor: number): Uint8Array => {
    const bv = json.bufferViews[json.accessors[accessor]!.bufferView]!
    const m = bv.extensions.EXT_meshopt_compression
    const out = new Uint8Array(m.count * m.byteStride)
    MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, new Uint8Array(buf, binStart + m.byteOffset, m.byteLength), m.mode, 'NONE')
    return out
  }
  const result = new Map<JawShape, MeshData>()
  for (const node of json.nodes) {
    const prim = json.meshes[node.mesh]!.primitives[0]!
    const { POSITION: pa, NORMAL: na, _AO: aa } = prim.attributes as { POSITION: number; NORMAL: number; _AO: number }
    const n = json.accessors[pa]!.count
    const P = new Int16Array(decode(pa).buffer)
    const N = new Int8Array(decode(na).buffer)
    const A = decode(aa)
    const I = new Uint16Array(decode(prim.indices).buffer)
    const s = node.scale[0]!, [tx, ty, tz] = node.translation as [number, number, number]
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), ao = new Float32Array(n)
    for (let v = 0; v < n; v++) {
      positions[v * 3] = P[v * 4]! * s + tx
      positions[v * 3 + 1] = P[v * 4 + 1]! * s + ty
      positions[v * 3 + 2] = P[v * 4 + 2]! * s + tz
      const x = Math.max(N[v * 4]! / 127, -1), y = Math.max(N[v * 4 + 1]! / 127, -1), z = Math.max(N[v * 4 + 2]! / 127, -1)
      const l = Math.hypot(x, y, z) || 1
      normals[v * 3] = x / l; normals[v * 3 + 1] = y / l; normals[v * 3 + 2] = z / l
      ao[v] = A[v * 4]! / 255
    }
    result.set(node.name as JawShape, { positions, normals, indices: Uint32Array.from(I), ao })
  }
  return result
}

let cache: Promise<Map<JawShape, MeshData>> | null = null

/** Скачать и разобрать формы (один раз). Каждому вызывающему — свои копии массивов: их передают в воркере без копирования. */
export async function loadRealTeeth(url: string = teethUrl): Promise<Map<JawShape, MeshData>> {
  cache ??= fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Модели зубов: HTTP ${r.status}`)
    return r.arrayBuffer()
  }).then(parseTeethGlb)
  cache.catch(() => { cache = null })
  const shapes = await cache
  return new Map([...shapes].map(([k, m]) => [k, {
    positions: m.positions.slice(), normals: m.normals.slice(), indices: m.indices.slice(), ao: m.ao?.slice(),
  }]))
}
