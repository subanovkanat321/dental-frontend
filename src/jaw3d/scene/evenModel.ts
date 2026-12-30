import * as THREE from 'three'

import { parseJawGlb, type RealMesh } from '../../atlas/geometry/realJaw'
import { EVEN_TEETH, type EvenTooth } from './even.gen'
import evenUrl from './even.glb?url'

/**
 * Ровная челюсть (even.glb, scripts/jaw-even.mjs): зубы правой стороны, левая — зеркало, розовая десна. Одна модель и одни краски
 * у «Зубов в 3D» медкарты и у «Для пациента» (Челюсть, Брекеты).
 */
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

let loading: Promise<Map<string, RealMesh>> | null = null
/** Скачать и разобрать модель (один раз за сессию страницы). */
export function loadEvenJaw() {
  loading ??= fetch(evenUrl).then((r) => {
    if (!r.ok) throw new Error(`Модель зубов: HTTP ${r.status}`)
    return r.arrayBuffer()
  }).then(parseJawGlb)
  loading.catch(() => { loading = null })
  return loading
}

/** Правый зуб на этом же месте — у левой стороны модель зеркальная. */
export const rightOf = (fdi: number) => (fdi > 40 || fdi < 20 ? fdi : fdi < 30 ? fdi - 10 : fdi + 10)
const flipX = (p: readonly number[], mirrored: boolean) => (mirrored ? [-p[0]!, p[1]!, p[2]!] : [...p])
export const metaOf = (fdi: number): EvenTooth => {
  const t = EVEN_TEETH[rightOf(fdi)]!, m = rightOf(fdi) !== fdi
  return { ...t, neck: flipX(t.neck, m), along: flipX(t.along, m), out: flipX(t.out, m), canals: t.canals.map((c) => c.map((p) => flipX(p, m))) }
}

export function bufferOf(mesh: RealMesh, mirrored = false) {
  const g = new THREE.BufferGeometry(), pos = mesh.positions.slice(), nor = mesh.normals.slice(), idx = mesh.indices.slice()
  if (mirrored) {
    for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]!; nor[i] = -nor[i]! }
    for (let i = 0; i < idx.length; i += 3) { const k = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = k }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

/** Эмаль по вершинам: у шейки теплее и темнее, между зубами темнее, режущий край холоднее; up — высота от шейки. */
export function enamel(g: THREE.BufferGeometry, t: EvenTooth, pos: number, up: 1 | -1) {
  const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), high = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - t.neck[0]!, z = p.getZ(i) - t.neck[2]!, h = high[i] = (t.neck[1]! - p.getY(i)) * up, q = h / t.crown
    const u = x * t.along[0]! + z * t.along[2]!, w = x * t.out[0]! + z * t.out[2]!
    const warm = 1 - smooth(0, 0.6, q), edge = smooth(0.75, 1, q) * (pos < 4 ? 0.45 : 0.15), side = Math.abs(u) / (Math.hypot(u, w) || 1)
    const dark = 1 - 0.2 * (1 - smooth(0.04, 0.34, q)) - 0.26 * smooth(0.6, 1, side) * (1 - smooth(0.6, 1, q))
    const c = h < 0 ? [0.9, 0.81, 0.67] : [0.94, 0.915, 0.865].map((v, k) => (v * (1 - warm * [0.03, 0.08, 0.17][k]!) + ([0.88, 0.9, 0.91][k]! - v) * edge) * dark)
    col.set(c.map((v) => v ** 2.2), i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('up', new THREE.BufferAttribute(high, 1))
}

export function gumColors(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), c = new THREE.Color()
  const margin = new THREE.Color('#dd7a8b'), body = new THREE.Color('#bd4660'), deep = new THREE.Color('#a03350')
  for (let i = 0; i < p.count; i++) {
    const k = Math.abs(p.getY(i)) - 0.75
    c.copy(margin).lerp(body, smooth(0, 0.7, k)).lerp(deep, smooth(0.8, 2, k)).toArray(col, i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

