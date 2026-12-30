import * as THREE from 'three'

import { shapeOf, toothPlacement, type JawShape } from '../geometry/jawModel'

/** Половина ширины десны (к щеке и к языку) у зуба формы — в единицах масштаба зуба. */
const GUM_HALF: Record<JawShape, number> = {
  incisorUpperCentral: 0.62, incisorUpperLateral: 0.66, incisorLower: 0.85, canineUpper: 0.78, canineLower: 0.82,
  premolarUpper: 0.84, premolarLower: 0.82, molarUpper: 0.92, molarLower: 0.9,
}

/**
 * Десна — «валик» вдоль дуги: сечение (к щеке, сверху над шейками, к языку) протягиваем по дуге с обеих
 * сторон. Между зубами край десны выше — межзубные сосочки, как у настоящей десны.
 */
/** @param flat беззубая челюсть: без межзубных сосочков — ровный валик (вид «Импланты»). */
/** Высота сосочка (фестона) у зуба по номеру 1…8: резцы и клык — выше, моляры — ниже. */
const SCALLOP = [0, 0.34, 0.32, 0.3, 0.24, 0.22, 0.17, 0.15, 0.14] as const

export function gumGeometry(upper: boolean, flat = false): THREE.BufferGeometry {
  const q = upper ? [1, 2] : [4, 3]
  // Соседние зубы по порядку вдоль дуги: правая сторона (от 8 к 1), затем левая (от 1 к 8)
  const order = [...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => q[0]! * 10 + n), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => q[1]! * 10 + n)]
  const P = order.map((n) => toothPlacement(n))
  // Сечение: (n — от середины валика к щеке, d — от шейки вглубь челюсти)
  const profile = smoothProfile(([[0.7, 1.75], [0.98, 1.15], [1.03, 0.4], [0.82, -0.08], [0.3, -0.12], [-0.3, -0.12], [-0.8, -0.08], [-0.99, 0.4], [-0.96, 1.15], [-0.68, 1.75]] as [number, number][])
    .map(([n, d]): [number, number] => [n, d]))
  const verts: number[] = []
  const colors: number[] = []
  const rows: number[] = []
  const samples = 20
  let rowCount = 0
  for (let t = 0; t < P.length; t++) {
    const p = P[t]!
    const halfOf = (i: number) => GUM_HALF[shapeOf(order[i]!)] * P[i]!.scale * 0.36
    for (let k = 0; k < samples; k++) {
      // Положение внутри зуба: −0.5…0.5 по его ширине
      const f = k / samples - 0.5
      const next = P[t + 1]
      const prev = P[t - 1]
      // Точка дуги: между центром зуба и соседями
      const neighbour = f >= 0 ? next : prev
      const a = Math.abs(f)
      // Ширина валика — плавно между соседями, иначе на стыке зубов видны вертикальные «рёбра»
      const ni = f >= 0 ? t + 1 : t - 1
      const half = ni >= 0 && ni < P.length ? halfOf(t) + (halfOf(ni) - halfOf(t)) * a : halfOf(t)
      const base = neighbour
        ? { x: p.x + (neighbour.x - p.x) * a, z: p.z + (neighbour.z - p.z) * a, y: p.y + (neighbour.y - p.y) * a }
        : { x: p.x, z: p.z, y: p.y }
      // Нормаль наружу: от центра дуги
      const along = neighbour ? new THREE.Vector2(neighbour.x - p.x, neighbour.z - p.z).multiplyScalar(f >= 0 ? 1 : -1).normalize() : new THREE.Vector2(Math.cos(p.rotY), -Math.sin(p.rotY))
      let nx = -along.y, nz = along.x
      // Центр дуги — примерно (0, −3.2): нормаль должна смотреть от него
      if (nx * base.x + nz * (base.z + 3.2) < 0) { nx = -nx; nz = -nz }
      // Живая десна (2026-12-16, по примеру 3D у Diagnocat): край — фестоном вокруг каждого зуба, между зубами —
      // острый сосочек; у передних зубов фестон выше, у моляров ниже. Высота плавно переходит к соседу — без шва
      const scallopOf = (i: number) => SCALLOP[Math.min(8, order[i]! % 10)]!
      const h = ni >= 0 && ni < P.length ? scallopOf(t) + (scallopOf(ni) - scallopOf(t)) * a : scallopOf(t)
      const papilla = flat ? 0 : h * Math.pow(0.5 - 0.5 * Math.cos(Math.PI * 2 * a), 1.4)
      // Над корнем снаружи — валик (возвышение лунки), между корнями — ложбинка
      const ridge = flat ? 0 : 0.07 * Math.cos(Math.PI * 2 * a)
      for (const [pn, pd] of profile) {
        // Сосочек поднимаем у края десны (верх сечения), к переходной складке — на нет
        const d = pd - papilla * Math.max(0, 1 - Math.max(pd, 0) / 0.7)
        const y = upper ? base.y + d : base.y - d
        const bulge = pn > 0 ? 1 + ridge * Math.min(1, Math.max(pd, 0) / 0.4) * Math.max(0, 1 - Math.max(pd - 1, 0)) : 1
        verts.push(base.x + nx * pn * half * 2 * bulge, y, base.z + nz * pn * half * 2 * bulge)
        colors.push(...gumColor(d))
      }
      rows.push(rowCount++)
    }
  }
  const idx: number[] = []
  const w = profile.length
  for (let r = 0; r < rowCount - 1; r++) {
    for (let c = 0; c < w - 1; c++) {
      const a = r * w + c, b = a + 1, d = a + w, e = d + 1
      idx.push(a, d, b, b, d, e)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/**
 * Цвет десны по глубине от края (d): свободный край и сосочки светлее и розовее, прикреплённая десна —
 * коралловая, ниже переходной складки слизистая краснее (там тонкий эпителий и сосуды ближе).
 */
const GUM_STOPS: readonly (readonly [number, number, number, number])[] = [
  // Насыщеннее, «коралловее» (2026-12-16): прежняя бледно-розовая десна выглядела пластиковой
  [-0.1, 0.93, 0.6, 0.6], [0.12, 0.88, 0.48, 0.5], [0.75, 0.84, 0.4, 0.43], [1.2, 0.74, 0.29, 0.35], [1.8, 0.66, 0.24, 0.3],
]
function gumColor(d: number): [number, number, number] {
  let i = 0
  while (i < GUM_STOPS.length - 2 && d > GUM_STOPS[i + 1]![0]) i++
  const a = GUM_STOPS[i]!, b = GUM_STOPS[i + 1]!
  const t = Math.min(1, Math.max(0, (d - a[0]) / (b[0] - a[0])))
  const c = (k: 1 | 2 | 3) => (a[k] + (b[k] - a[k]) * t) ** 2.2
  return [c(1), c(2), c(3)]
}

/** Сечение десны сглаживаем (Чайкин): без острых углов свет ложится ровно, без «граней». */
function smoothProfile(points: [number, number][]): [number, number][] {
  let pts = points
  for (let r = 0; r < 2; r++) {
    const next: [number, number][] = [pts[0]!]
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75])
    }
    next.push(pts[pts.length - 1]!)
    pts = next
  }
  return pts
}
