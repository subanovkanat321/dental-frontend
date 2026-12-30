import * as THREE from 'three'

import { crestY } from '../geometry/archModel'
import { archFrame } from '../geometry/boneModel'
import { toothArc } from '../geometry/jawModel'

/**
 * Беззубая челюсть с настоящей розовой десной для «Имплантов» (владелец 2026-12-30: «сделать реальные дёсны и прямо туда
 * установить импланты, а не прозрачно показать»): плотный валик по дуге с округлым гребнем и ровным основанием — в том же
 * стиле, что десна «Челюсти». Гребень проходит на высоте платформ имплантов: их видно в десне сверху.
 */

/** Высота от гребня до основания: импланты (10–15 мм) остаются внутри. */
const HEIGHT = 1.85
/** Скругление торцов вдоль дуги, мм. */
const END = 5

/** Половина сечения от середины гребня вниз: [доля полуширины, глубина 0…1]. Вторая половина — зеркально. */
const PROFILE: readonly (readonly [number, number])[] = [
  [0, 0], [0.16, 0.003], [0.32, 0.014], [0.46, 0.036], [0.57, 0.07], [0.66, 0.12], [0.73, 0.19], [0.79, 0.29], [0.85, 0.42], [0.91, 0.57], [0.96, 0.72],
  [0.99, 0.85], [1, 0.92], [0.985, 0.96], [0.94, 0.988], [0.86, 1], [0.5, 1], [0, 1],
]
const RING = [...PROFILE, ...PROFILE.slice(1, -1).reverse().map(([n, d]) => [-n, d] as const)]

const PALE = new THREE.Color('#f7a9b0'), DEEP = new THREE.Color('#dc5f78')

export function ridgeGeometry(upper: boolean): THREE.BufferGeometry {
  const last = toothArc(upper ? 27 : 37)
  const end = last.s + last.w / 2 + 3
  const up = upper ? 1 : -1
  // Основание ровное: от самого далёкого гребня
  let far = crestY(0, upper)
  for (let s = 0; s <= last.s; s += 2) far = upper ? Math.max(far, crestY(s, true)) : Math.min(far, crestY(s, false))
  const base = far + up * HEIGHT
  const rows: number[] = []
  for (let i = 0; i <= 8; i++) rows.push(-end + END * (1 - Math.cos((i / 8) * Math.PI / 2)))
  for (let s = -end + END + 1.2; s < end - END; s += 1.2) rows.push(s)
  for (let i = 8; i >= 0; i--) rows.push(end - END * (1 - Math.cos((i / 8) * Math.PI / 2)))
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  const c = new THREE.Color()
  for (const s of rows) {
    const f = archFrame(s, upper), a = Math.abs(s)
    // Гребень позади последнего зуба держим на его высоте: кость там уходит в ветвь
    const crest = crestY(Math.min(a, last.s), upper)
    const t = Math.min(1, (end - a) / END), round = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))
    const half = (0.5 + 0.12 * Math.min(1, a / 25)) * (0.06 + 0.94 * round)
    const top = crest + up * 0.45 * (1 - round)
    // Чуть неровный, как после заживления
    const wave = 0.022 * Math.sin(s * 0.9) + 0.014 * Math.sin(s * 2.1 + 1)
    for (const [n, d] of RING) {
      const soft = Math.max(0, 1 - d * 4)
      pos.push(f.x + f.nx * n * half * (1 + wave * soft * 2), top + (base - top) * d + wave * soft * Math.abs(n), f.z + f.nz * n * half)
      c.copy(PALE).lerp(DEEP, Math.min(1, d * 1.5))
      col.push(c.r, c.g, c.b)
    }
  }
  const w = RING.length
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < w; k++) {
    const a = r * w + k, b = r * w + ((k + 1) % w), d = a + w, e = b + w
    idx.push(a, b, d, b, e, d)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/** Валик десны вокруг платформы импланта — видно, что он стоит в десне. */
export const cuffGeometry = () => new THREE.TorusGeometry(0.25, 0.055, 12, 36).rotateX(Math.PI / 2)

