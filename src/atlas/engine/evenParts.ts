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

/** whole — с корнями целиком (вид «Корни, каналы и нерв»); иначе корень срезан у десны. */
export function evenToothGeometry(fdi: number, meshes: Map<string, RealMesh>, whole = false): THREE.BufferGeometry | null {
  const right = rightOf(fdi), src = meshes.get(`t${right}`)
  if (!src) return null
  const upper = isUpper(fdi), meta = metaOf(fdi), all = bufferOf(src, right !== fdi), up = upper ? 1 : -1
  enamel(all, meta, fdi % 10, up)
  all.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(all.getAttribute('position').count).fill(1), 1))
  const geo = whole ? all : cropBy(all, (_x, y) => (meta.neck[1]! - y) * up > -ROOT_LEFT)
  if (!whole) all.dispose()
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

/**
 * Каналы по серединам корней: режем зуб на уровни от кончиков к шейке, на каждом точки сетки распадаются на облака — это корни. Канал ведём
 * вверх, пока корень стоит отдельно, потом — к середине зуба. Каналы самой модели рваные, с петлями.
 */
export function canalLines(pos: ArrayLike<number>, neck: readonly number[], toCrown: 1 | -1, root: number, crown: number): THREE.Vector3[][] {
  const tracks: { line: THREE.Vector3[]; live: boolean }[] = []
  for (let k = 0; k <= 16; k++) {
    const h = -root * (0.96 - (k / 16) * 0.74), pts: [number, number][] = []
    for (let i = 0; i < pos.length; i += 3) if (Math.abs((pos[i + 1]! - neck[1]!) * toCrown - h) < 0.05) pts.push([pos[i]!, pos[i + 2]!])
    const mids: THREE.Vector3[] = []
    const left = new Set(pts.keys())
    while (left.size) {
      const queue = [left.values().next().value!], group: number[] = []
      left.delete(queue[0]!)
      while (queue.length) {
        const a = queue.pop()!
        group.push(a)
        for (const b of left) if (Math.hypot(pts[a]![0] - pts[b]![0], pts[a]![1] - pts[b]![1]) < 0.1) { left.delete(b); queue.push(b) }
      }
      if (group.length < 5) continue
      const x = group.map((g) => pts[g]![0]), z = group.map((g) => pts[g]![1])
      mids.push(new THREE.Vector3((Math.min(...x) + Math.max(...x)) / 2, neck[1]! + h * toCrown, (Math.min(...z) + Math.max(...z)) / 2))
    }
    const taken = new Set<THREE.Vector3>()
    for (const t of tracks) {
      if (!t.live) continue
      const end = t.line[t.line.length - 1]!, next = mids.filter((p) => Math.hypot(p.x - end.x, p.z - end.z) < 0.16).sort((a, b) => a.distanceTo(end) - b.distanceTo(end))[0]
      // Корни сошлись (или облако распалось) — дальше общий ствол зуба
      if (!next || taken.has(next)) { t.live = false; continue }
      taken.add(next)
      t.line.push(next)
    }
    // Новый кончик: только в нижней половине корня и далеко от уже идущих
    if (k < 8) for (const p of mids) if (!taken.has(p) && tracks.every((t) => t.line.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 0.14))) tracks.push({ line: [p], live: true })
  }
  const chamber = new THREE.Vector3(neck[0], neck[1]! + crown * 0.25 * toCrown, neck[2])
  return tracks.filter((t) => t.line.length > 2).map((t) => {
    const all = new THREE.CatmullRomCurve3([chamber, ...t.line.reverse()], false, 'centripetal').getSpacedPoints(20)
    for (let n = 0; n < 14; n++) for (let j = 1; j < all.length - 1; j++) all[j] = all[j]!.clone().multiplyScalar(2).add(all[j - 1]!).add(all[j + 1]!).divideScalar(4)
    return all
  })
}

/** Нижнечелюстной нерв — схема: идёт под кончиками корней от зуба мудрости до премоляров и выходит к губе. */
export function evenNerve(side: 'left' | 'right'): THREE.Vector3[] {
  const q = side === 'left' ? 30 : 40
  const under = [8, 7, 6, 5].map((n) => { const t = evenTooth(q + n); return new THREE.Vector3(t.apex[0], t.apex[1] - 0.24, t.apex[2]) })
  const low = Math.min(...under.map((p) => p.y))
  for (const p of under) p.y = Math.min(p.y, low + 0.12)
  const last = evenToothFrame(q + 8), front = evenToothFrame(q + 4)
  const back = under[0]!.clone().addScaledVector(last.along, -0.8).add(new THREE.Vector3(0, 0.55, 0))
  const out = under[3]!.clone().lerp(new THREE.Vector3(evenTooth(q + 4).apex[0], low + 0.3, evenTooth(q + 4).apex[2]), 0.6).addScaledVector(front.out, 0.42)
  return [back, ...under, out]
}

export const evenEnamel = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18, ior: 1.55 })
export const evenGumMaterial = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color('#ffb0bd') })
