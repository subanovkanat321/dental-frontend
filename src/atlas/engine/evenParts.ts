import * as THREE from 'three'

import { bufferOf, enamel, gumColors, metaOf, rightOf } from '../../jaw3d/scene/evenModel'
import { isUpper } from '../fdi'
import type { RealMesh, RealTooth } from '../geometry/realJaw'
import { cropBy, REAL_CLOSE_DY, type realToothFrame } from './realParts'

/**
 * Ровная челюсть с розовой десной для «Для пациента» (2026-12-30, владелец: «на ярком фоне такой 3д и для пациента»): та же модель, что
 * у «Зубов в 3D», но на месте настоящей челюсти атласа — чтобы камера, прикус и подписи работали как раньше.
 */

/** Модель медкарты стоит вперёд от начала осей, атлас — у резцов. */
const DZ = -6.4
/** Нижняя челюсть в модели сомкнута с верхней, в атласе — опущена; 0,12 — насколько нижние зубы заходят за верхние. */
const LOWER_DY = 0.12 - REAL_CLOSE_DY
/** Корень под непрозрачной десной не нужен: длинные корни вышли бы из неё. */
const ROOT_LEFT = 0.35

const shiftOf = (upper: boolean) => new THREE.Vector3(0, upper ? 0 : LOWER_DY, DZ)

/** Зуб ровной челюсти в тех же точках, что настоящий: шейка, ось к коронке, кончики. */
export function evenTooth(fdi: number): RealTooth {
  const t = metaOf(fdi), upper = isUpper(fdi), to = shiftOf(upper), down = upper ? -1 : 1
  const at = (p: readonly number[]): [number, number, number] => [p[0]! + to.x, p[1]! + to.y, p[2]! + to.z]
  const neck = at(t.neck)
  return {
    neck, axis: [0, down, 0], crownH: t.crown, rootLen: t.root, canals: [],
    tip: [neck[0], neck[1] + down * t.crown, neck[2]], apex: [neck[0], neck[1] - down * t.root, neck[2]],
  }
}

export function evenToothGeometry(fdi: number, meshes: Map<string, RealMesh>): THREE.BufferGeometry | null {
  const right = rightOf(fdi), src = meshes.get(`t${right}`)
  if (!src) return null
  const upper = isUpper(fdi), meta = metaOf(fdi), whole = bufferOf(src, right !== fdi), up = upper ? 1 : -1
  enamel(whole, meta, fdi % 10, up)
  whole.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(whole.getAttribute('position').count).fill(1), 1))
  const geo = cropBy(whole, (_x, y) => (meta.neck[1]! - y) * up > -ROOT_LEFT)
  whole.dispose()
  const to = shiftOf(upper)
  geo.translate(to.x, to.y, to.z)
  return geo
}

/** Оси места зуба: как realToothFrame — along к середине дуги. */
export function evenToothFrame(fdi: number): ReturnType<typeof realToothFrame> {
  const t = metaOf(fdi), e = evenTooth(fdi)
  return {
    neck: new THREE.Vector3(...e.neck), axis: new THREE.Vector3(...e.axis),
    out: new THREE.Vector3(t.out[0], t.out[1], t.out[2]), along: new THREE.Vector3(-t.along[0]!, -t.along[1]!, -t.along[2]!),
  }
}

export function evenGum(upper: boolean, meshes: Map<string, RealMesh>): THREE.BufferGeometry {
  const geo = bufferOf(meshes.get(upper ? 'gum-upper' : 'gum-lower')!), to = shiftOf(upper)
  gumColors(geo)
  geo.translate(to.x, to.y, to.z)
  return geo
}

export const evenEnamel = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18, ior: 1.55 })
export const evenGumMaterial = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color('#ffb0bd') })
