import * as THREE from 'three'

import { crestY } from '../geometry/archModel'
import { archFrame } from '../geometry/boneModel'
import { toothPlacement } from '../geometry/jawModel'
import { realTooth, type RealMesh } from '../geometry/realJaw'
import { cropBy, realGeometry } from './realParts'

/**
 * Настоящая кость (BodyParts3D) для «Имплантов»: планы имплантов (geometry/archModel.ts) рассчитаны по дуге атласа и
 * проверены тестами (в кости, мимо нерва и пазухи), поэтому не они подгоняются под кость, а кость — под них.
 * 1) Плавная подгонка: каждая точка кости сдвигается так же, как ближние шейки зубов (настоящая шейка → место на дуге
 *    атласа), с весами по расстоянию — форма кости сохраняется, сдвиг — миллиметры.
 * 2) Беззубая челюсть: межзубные перегородки над гребнем (crestY) прижаты к гребню — как после удаления зубов.
 * 3) Обрезка: нижняя — тело без ветвей, верхняя — альвеолярный отросток и дно пазух.
 */
export function realArchBone(meshes: Map<string, RealMesh>, upper: boolean): THREE.BufferGeometry {
  const src = realGeometry(meshes.get(upper ? 'maxilla' : 'mandible')!)
  const pos = src.getAttribute('position') as THREE.BufferAttribute

  // Пары «настоящая шейка → шейка на дуге атласа» для 14 зубов челюсти
  const pairs: { from: THREE.Vector3; d: THREE.Vector3 }[] = []
  for (const q of upper ? [1, 2] : [3, 4]) {
    for (let n = 1; n <= 7; n++) {
      const fdi = q * 10 + n
      const t = realTooth(fdi)
      if (!t) continue
      const p = toothPlacement(fdi)
      const from = new THREE.Vector3(...t.neck)
      pairs.push({ from, d: new THREE.Vector3(p.x, p.y, p.z).sub(from) })
    }
  }
  const sigma2 = 1.3 * 1.3
  const v = new THREE.Vector3(), acc = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    acc.set(0, 0, 0)
    let sum = 0
    for (const { from, d } of pairs) {
      const w = Math.exp(-v.distanceToSquared(from) / sigma2) + 1e-9
      acc.addScaledVector(d, w)
      sum += w
    }
    v.addScaledVector(acc, 1 / sum)
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  // Гребень беззубой челюсти: ближайшее место на дуге по горизонтали; выше гребня — прижать к нему
  const samples: { s: number; x: number; z: number; crest: number }[] = []
  for (let s = -62; s <= 62; s += 1) {
    const f = archFrame(s, upper)
    samples.push({ s, x: f.x, z: f.z, crest: crestY(s, upper) })
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    let best = samples[0]!, bd = Infinity
    for (const c of samples) {
      const dd = (c.x - x) ** 2 + (c.z - z) ** 2
      if (dd < bd) { bd = dd; best = c }
    }
    if (bd > 1.4 * 1.4) continue
    const over = upper ? best.crest - y : y - best.crest
    if (over > 0) pos.setY(i, best.crest + (upper ? -1 : 1) * over * 0.12)
  }
  src.computeVertexNormals()

  // Нижняя — тело до начала ветвей; верхняя — альвеолярный отросток и дно пазух, без отростков к носу
  const out = cropBy(src, upper ? (_x, y) => y < 3.9 : (_x, y, z) => y < -0.35 && z > -5.3)
  src.dispose()
  out.computeVertexNormals()
  return out
}
