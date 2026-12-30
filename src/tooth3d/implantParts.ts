import * as THREE from 'three'

/**
 * Части импланта для 3D (2026-12-29, по образцу Dentra): тело с настоящей винтовой резьбой, абатмент и винт, который его держит.
 * Резьба правая: по часовой стрелке (если смотреть сверху) — вкручивается. Гнёзда — настоящие: их видно в разрезе.
 * Ось — y: шейка в нуле, тело вниз, абатмент и винт вверх. Общая схема, не модель какой-либо марки.
 */

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Поверхность вокруг оси, строки сверху вниз: радиус зависит от высоты и угла — так резьба идёт винтом, а не кольцами. */
function turned(rows: number, radial: number, yAt: (v: number) => number, rAt: (v: number, angle: number) => number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = []
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2, r = rAt(i / rows, a)
      pos.push(Math.cos(a) * r, yAt(i / rows), Math.sin(a) * r)
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial)
      // Лицом наружу: иначе видна дальняя стенка, а свет и разрез считаются наизнанку
      idx.push(a, b, a + radial, b, b + radial, a + radial)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Виток: острый гребень и пологая впадина; phase — доля шага. */
const crest = (phase: number) => { const p = phase - Math.floor(phase); return Math.max(0, 1 - Math.abs(p - 0.5) / 0.32) }

/** Форма тела: taper — на сколько сужается к концу, turns — витков резьбы, bore — радиус гнезда сверху (доля радиуса; 0 — закрыто). */
export type BodyShape = { taper?: number; turns?: number; bore?: number }

/** Тело импланта: гладкая шейка, резьба, сужение к закруглённому концу. */
export function implantBody(length: number, radius: number, { taper = 0.26, turns = 10, bore = 0 }: BodyShape = {}): THREE.BufferGeometry {
  const pitch = length / turns
  return turned(170, 48, (v) => -v * length, (v, a) => {
    if (v === 0) return radius * bore // площадка сверху — до гнезда
    const core = radius * (0.86 - taper * smooth(0.35, 1, v)) * Math.sqrt(Math.max(0, 1 - smooth(0.93, 1, v)))
    const on = smooth(0.06, 0.13, v) * (1 - smooth(0.9, 0.97, v))
    return (1 - on) * (v < 0.5 ? radius : core) + on * (core + radius * 0.26 * crest((v * length) / pitch - a / (Math.PI * 2)))
  })
}

const lathe = (points: readonly (readonly [number, number])[], segments = 48) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments)

/** Гнездо импланта: конус под абатмент и узкий канал под винт. depth — насколько заходит абатмент, canal — докуда винт. */
export const boreOf = (radius: number, depth: number, canal: number) =>
  lathe([[0, -canal], [radius * 0.31, -canal], [radius * 0.31, -depth], [radius * 0.5, -depth], [radius * 0.64, 0]])

/** Абатмент — переходник: ножка в гнезде (stub), воротник у шейки и сужающийся столбик под коронку. */
export const abutmentOuter = (height: number, radius: number, stub: number) => lathe([
  [radius * 0.32, -stub], [radius * 0.47, -stub], [radius * 0.61, 0], [radius * 0.84, 0.004], [radius * 1.12, height * 0.14], [radius * 1.14, height * 0.19],
  [radius * 0.92, height * 0.25], [radius * 0.87, height * 0.29], [radius * 0.68, height * 0.96], [radius * 0.63, height], [radius * 0.46, height],
])

/** На какой высоте головка винта садится внутри абатмента (доля высоты столбика). */
export const SEAT = 0.4

/** Шахта абатмента: сверху широкая под головку, ниже — под стержень винта. */
export const abutmentShaft = (height: number, radius: number, stub: number) =>
  lathe([[radius * 0.32, -stub], [radius * 0.32, height * SEAT], [radius * 0.46, height * SEAT], [radius * 0.46, height]])

/** Полость коронки: повторяет абатмент с зазором под цемент. */
export const crownCavity = (height: number, radius: number) => lathe([
  [radius * 1.2, -0.02], [radius * 1.2, height * 0.22], [radius * 0.96, height * 0.26], [radius * 0.76, height * 1.01], [radius * 0.7, height * 1.07], [0, height * 1.07],
])

/** Витков на винте абатмента. */
export const SCREW_TURNS = 11

/** Винт абатмента: головка с шестигранником и тонкий стержень с резьбой; y = 0 — середина головки. */
export function retainingScrew(length: number, radius: number): THREE.Group {
  const group = new THREE.Group()
  const head = new THREE.Mesh(lathe(([[0.5, 0.2], [0.55, 0.34], [0.92, 0.34], [1, 0.28], [1, -0.28], [0.9, -0.36], [0, -0.36]] as const).map(([r, h]) => [r * radius, h * radius * 2.2] as const), 32))
  // Гнездо под ключ: шестигранник в головке
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.46, radius * 0.7, 6, 1, true))
  socket.position.y = radius * 0.35
  const floor = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.5, 6))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = radius * 0.1
  const pitch = length / SCREW_TURNS
  const rod = new THREE.Mesh(turned(130, 24, (v) => -radius * 0.7 - v * length, (v, a) => {
    const on = smooth(0.35, 0.42, v) * (1 - smooth(0.96, 1, v))
    return radius * (0.44 + 0.2 * on * crest((v * length) / pitch - a / (Math.PI * 2))) * Math.sqrt(1 - smooth(0.97, 1, v))
  }))
  group.add(head, rod, socket, floor)
  return group
}
