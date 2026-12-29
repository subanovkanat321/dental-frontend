// Запись GLB для своих моделей: позиции int16, нормали int8 (KHR_mesh_quantization), буферы сжаты EXT_meshopt_compression.
// Читает их parseJawGlb (src/atlas/geometry/realJaw.ts). items: [имя, { pos, idx }, extras].
import { MeshoptEncoder } from 'meshoptimizer'

await MeshoptEncoder.ready

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

export function vertexNormals(pos, idx) {
  const n = new Float64Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const fn = cross([pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]])
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += fn[k]
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l
  }
  return n
}

export function writeGlb(items, script) {
  const chunks = []
  let offset = 0
  const push = (bytes) => {
    const o = offset
    chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
    offset += bytes.byteLength
    const pad = (4 - (offset % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad }
    return o
  }
  let fallback = 0
  const json = {
    asset: { version: '2.0', generator: `Tish ${script}`, copyright: 'BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 JP; changes: Tish' },
    extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
  }
  const view = (data, count, stride, mode, target) => {
    const enc = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), count, stride, mode)
    const o = push(enc)
    const bv = {
      buffer: 1, byteOffset: fallback, byteLength: count * stride, target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o, byteLength: enc.byteLength, byteStride: stride, count, mode } },
    }
    if (mode === 'ATTRIBUTES') bv.byteStride = stride
    fallback += Math.ceil((count * stride) / 4) * 4
    json.bufferViews.push(bv)
    return json.bufferViews.length - 1
  }
  items.forEach(([name, t, extras], k) => {
    const nrm = vertexNormals(t.pos, t.idx)
    const idx = new Uint32Array(t.idx)
    const nv = t.pos.length / 3
    if (nv > 65535) throw new Error(`${name}: ${nv} вершин — больше uint16`)
    const [remap] = MeshoptEncoder.reorderMesh(idx, true, true)
    const order = new Uint32Array(nv)
    for (let v = 0; v < nv; v++) order[remap[v]] = v
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < t.pos.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], t.pos[i + c]); hi[c] = Math.max(hi[c], t.pos[i + c]) }
    const ext = Math.max(...hi.map((h, c) => h - lo[c]))
    const q = ext / 65534
    const mid = hi.map((h, c) => (h + lo[c]) / 2)
    const P = new Int16Array(nv * 4), N = new Int8Array(nv * 4)
    for (let n = 0; n < nv; n++) {
      const v = order[n]
      for (let c = 0; c < 3; c++) {
        P[n * 4 + c] = Math.round((t.pos[v * 3 + c] - mid[c]) / q)
        N[n * 4 + c] = Math.round(nrm[v * 3 + c] * 127)
      }
    }
    const qmin = [0, 1, 2].map((c) => Math.round((lo[c] - mid[c]) / q)), qmax = [0, 1, 2].map((c) => Math.round((hi[c] - mid[c]) / q))
    const a0 = json.accessors.length
    json.accessors.push(
      { bufferView: view(P, nv, 8, 'ATTRIBUTES', 34962), componentType: 5122, count: nv, type: 'VEC3', min: qmin, max: qmax },
      { bufferView: view(N, nv, 4, 'ATTRIBUTES', 34962), componentType: 5120, normalized: true, count: nv, type: 'VEC3' },
      { bufferView: view(new Uint16Array(idx), idx.length, 2, 'TRIANGLES', 34963), componentType: 5123, count: idx.length, type: 'SCALAR' },
    )
    json.meshes.push({ name, primitives: [{ attributes: { POSITION: a0, NORMAL: a0 + 1 }, indices: a0 + 2 }] })
    json.nodes.push({ name, mesh: k, translation: mid.map((v) => Math.round(v * 1e6) / 1e6), scale: [q, q, q].map((s) => Number(s.toPrecision(8))), extras })
    json.scenes[0].nodes.push(k)
  })
  json.buffers.push({ byteLength: offset }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } })
  const bin = Buffer.concat(chunks)
  let js = Buffer.from(JSON.stringify(json))
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)])
  const head = Buffer.alloc(12)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([head, jh, js, bh, bin])
}
