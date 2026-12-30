import * as THREE from 'three'

import { realTooth, type RealMesh } from '../geometry/realJaw'

/**
 * Общие детали сцен на настоящей анатомии (BodyParts3D, models/jaw.glb): сетки костей и зубов, цвет зуба по вершинам,
 * обрезка (коронка выше шейки, кусок кости), каналы. Ими пользуются «Челюсть», «Брекеты», «Зуб мудрости» и «Импланты».
 */

/** На сколько модель челюсти в файле опустила нижнюю челюсть от прикуса (scripts/jaw-real.mjs, CLOSE_DY). */
export const REAL_CLOSE_DY = 2 * 0.45 + 0.17

/** Сетка из разобранного GLB (позиции копируются: сцены их гнут). */
export function realGeometry(mesh: RealMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals.slice(), 3))
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  g.computeBoundingSphere()
  return g
}

/** Зуб по FDI в координатах модели, с цветом эмали и цемента; «восьмёрка» — копия «семёрки». Нет зуба — null. */
export function realToothGeometry(fdi: number, meshes: Map<string, RealMesh>): THREE.BufferGeometry | null {
  const t = realTooth(fdi)
  if (!t) return null
  const src = meshes.get(`t${t.copy?.from ?? fdi}`)
  if (!src) return null
  const geo = realGeometry(src)
  if (t.copy) {
    // «Восьмёрка»: масштаб вокруг шейки «семёрки» и сдвиг назад
    const seven = realTooth(t.copy.from)!
    geo.translate(-seven.neck[0], -seven.neck[1], -seven.neck[2])
    geo.scale(t.copy.scale, t.copy.scale, t.copy.scale)
    geo.translate(seven.neck[0] + t.copy.offset[0], seven.neck[1] + t.copy.offset[1], seven.neck[2] + t.copy.offset[2])
  }
  colorTooth(geo, t.neck, t.axis, t.crownH)
  return geo
}

/** Зубы светлее — под светлую сцену атласа и сайта: сквозь сиреневую кость жёлтые корни выходили коричневыми. */
export function whiten<G extends THREE.BufferGeometry | null>(geo: G): G {
  if (!geo) return geo
  const c = geo.getAttribute('color') as THREE.BufferAttribute
  for (let i = 0; i < c.count; i++) {
    c.setXYZ(i, c.getX(i) + (0.93 - c.getX(i)) * 0.6, c.getY(i) + (0.9 - c.getY(i)) * 0.6, c.getZ(i) + (0.82 - c.getZ(i)) * 0.6)
  }
  return geo
}

/** Цвет зуба по вершинам: эмаль коронки (слоновая кость, край резца голубоватый) и цемент корня (теплее, темнее). */
export function colorTooth(geo: THREE.BufferGeometry, neck: readonly number[], axis: readonly number[], crownH: number) {
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const colors = new Float32Array(p.count * 3)
  const ao = new Float32Array(p.count).fill(1)
  const lin = (c: number) => Math.pow(c, 2.2)
  for (let i = 0; i < p.count; i++) {
    const h = (p.getX(i) - neck[0]!) * axis[0]! + (p.getY(i) - neck[1]!) * axis[1]! + (p.getZ(i) - neck[2]!) * axis[2]!
    const enamel = Math.min(1, Math.max(0, (h + 0.03) / 0.06))
    const t = Math.min(1, Math.max(0, h / crownH))
    let r = 0.94, g = 0.925, b = 0.875
    const nk = 1 - Math.min(1, t / 0.32)
    r += (0.92 - r) * nk; g += (0.86 - g) * nk; b += (0.74 - b) * nk
    const edge = Math.max(0, (t - 0.8) / 0.2) * 0.5
    r += (0.8 - r) * edge; g += (0.83 - g) * edge; b += (0.88 - b) * edge
    const depth = Math.min(1, Math.max(0, -h / 1.6))
    const cr = 0.86 - 0.08 * depth, cg = 0.75 - 0.08 * depth, cb = 0.56 - 0.06 * depth
    colors[i * 3] = lin(cr + (r - cr) * enamel)
    colors[i * 3 + 1] = lin(cg + (g - cg) * enamel)
    colors[i * 3 + 2] = lin(cb + (b - cb) * enamel)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1))
}

/**
 * Только треугольники, у которых все три вершины проходят keep. Вершины переписываются в новую сетку (без лишних):
 * иначе рамка модели (кадр камеры) считалась бы по всей исходной кости.
 */
export function cropBy(src: THREE.BufferGeometry, keep: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  const pos = src.getAttribute('position')
  const idx = src.getIndex()
  const ok = new Uint8Array(pos.count)
  for (let i = 0; i < pos.count; i++) ok[i] = keep(pos.getX(i), pos.getY(i), pos.getZ(i)) ? 1 : 0
  const remap = new Int32Array(pos.count).fill(-1)
  const order: number[] = []
  const out: number[] = []
  const count = idx ? idx.count : pos.count
  const at = (i: number) => (idx ? idx.getX(i) : i)
  const vertex = (v: number) => {
    if (remap[v]! < 0) { remap[v] = order.length; order.push(v) }
    return remap[v]!
  }
  for (let i = 0; i < count; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2)
    if (ok[a] && ok[b] && ok[c]) out.push(vertex(a), vertex(b), vertex(c))
  }
  const g = new THREE.BufferGeometry()
  for (const [name, attr] of Object.entries(src.attributes)) {
    const size = attr.itemSize
    const arr = new Float32Array(order.length * size)
    order.forEach((v, j) => { for (let k = 0; k < size; k++) arr[j * size + k] = attr.array[v * size + k]! })
    g.setAttribute(name, new THREE.BufferAttribute(arr, size))
  }
  g.setIndex(out)
  g.computeBoundingSphere()
  return g
}

/** Коронка настоящего зуба: часть выше шейки на h0 по оси зуба. */
export function cropCrown(src: THREE.BufferGeometry, fdi: number, h0: number): THREE.BufferGeometry {
  const t = realTooth(fdi)!
  const [nx, ny, nz] = t.neck, [ax, ay, az] = t.axis
  return cropBy(src, (x, y, z) => (x - nx) * ax + (y - ny) * ay + (z - nz) * az > h0)
}

/**
 * Оси места зуба на дуге: axis — к коронке, out — к губе/щеке (поперёк дуги, перпендикулярно оси), along — вдоль
 * дуги к середине. По шейкам соседей той же челюсти.
 */
export function realToothFrame(fdi: number): { neck: THREE.Vector3; axis: THREE.Vector3; out: THREE.Vector3; along: THREE.Vector3 } {
  const t = realTooth(fdi)!
  const neck = new THREE.Vector3(...t.neck)
  const axis = new THREE.Vector3(...t.axis)
  const q = Math.floor(fdi / 10), n = fdi % 10
  // Сосед ближе к середине: «единица» — через середину на «единицу» другой стороны
  const mesial = n > 1 ? realTooth(q * 10 + n - 1)! : realTooth((q % 2 === 1 ? q + 1 : q - 1) * 10 + 1)!
  const along = new THREE.Vector3(...mesial.neck).sub(neck)
  along.addScaledVector(axis, -along.dot(axis)).normalize()
  const out = new THREE.Vector3().crossVectors(axis, along).normalize()
  // К губе — от середины дуги наружу (центр дуги — позади моляров по z)
  const centre = new THREE.Vector3(0, neck.y, -3)
  if (out.dot(neck.clone().sub(centre)) < 0) out.negate()
  return { neck, axis, out, along }
}

/** Точка на поверхности зуба: луч от from по dir (первое пересечение) или null. */
export function hitSurface(mesh: THREE.Mesh, from: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null {
  const ray = new THREE.Raycaster(from, dir.clone().normalize(), 0, 10)
  mesh.updateMatrixWorld(true)
  const hit = ray.intersectObject(mesh, false)[0]
  return hit ? hit.point.clone() : null
}

/** Трубка канала, сужающаяся к концу (r0 → r1). */
export function taperedTube(curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, 24, 1, 8, false)
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const seg = 24, radial = 8
  const c = new THREE.Vector3()
  for (let i = 0; i <= seg; i++) {
    const u = i / seg
    curve.getPointAt(u, c)
    const r = r0 + (r1 - r0) * u
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r)
    }
  }
  geo.computeVertexNormals()
  return geo
}

/** Свой материал кости «как на КТ» (цвет и рентген-края), не трогающий общий материал «Челюсти». */
export function ownBone<T extends THREE.MeshPhysicalMaterial>(src: T, opacity: number): T {
  const mat = src.clone() as T
  mat.onBeforeCompile = src.onBeforeCompile
  mat.customProgramCacheKey = src.customProgramCacheKey
  mat.transparent = true
  mat.depthWrite = false
  mat.opacity = opacity
  return mat
}
