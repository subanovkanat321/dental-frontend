import * as THREE from 'three'

/**
 * Части импланта для 3D (2026-12-29, по образцу Dentra): тело с настоящей винтовой резьбой, абатмент и винт, который его держит.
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
      idx.push(a, a + radial, b, b, a + radial, b + radial)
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

/** Тело импланта: гладкая шейка, резьба, сужение к закруглённому концу. */
export function implantBody(length: number, radius: number): THREE.BufferGeometry {
  const pitch = length / 10
  return turned(150, 40, (v) => -v * length, (v, a) => {
    if (v === 0) return 0 // площадка сверху
    const core = radius * (0.86 - 0.26 * smooth(0.35, 1, v)) * Math.sqrt(Math.max(0, 1 - smooth(0.93, 1, v)))
    const on = smooth(0.06, 0.13, v) * (1 - smooth(0.9, 0.97, v))
    return (1 - on) * (v < 0.5 ? radius : core) + on * (core + radius * 0.26 * crest((v * length) / pitch + a / (Math.PI * 2)))
  })
}

/** Абатмент — переходник: воротник у шейки и сужающийся столбик под коронку, сверху — шахта винта. */
export function abutmentBody(height: number, radius: number): THREE.BufferGeometry {
  const at = (r: number, h: number) => new THREE.Vector2(radius * r, 0.02 + height * h)
  return new THREE.LatheGeometry([
    at(0.6, 0), at(0.86, 0), at(1.12, 0.14), at(1.14, 0.19), at(0.9, 0.25), at(0.86, 0.29), at(0.66, 0.96), at(0.6, 1), at(0.4, 1), at(0.4, 0.45), at(0, 0.45),
  ], 40)
}

/** Винт абатмента: головка с гранями и тонкий стержень с резьбой; y = 0 — середина головки. */
export function retainingScrew(length: number, radius: number): THREE.Group {
  const group = new THREE.Group()
  const head = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.2], [0.5, 0.2], [0.55, 0.34], [0.92, 0.34], [1, 0.28], [1, -0.28], [0.9, -0.36], [0, -0.36]].map(([r, h]) => new THREE.Vector2(r! * radius, h! * radius * 2.2)), 6 * 6))
  const pitch = length / 11
  const rod = new THREE.Mesh(turned(110, 24, (v) => -radius * 0.7 - v * length, (v, a) => {
    const on = smooth(0.35, 0.42, v) * (1 - smooth(0.96, 1, v))
    return radius * (0.44 + 0.2 * on * crest((v * length) / pitch + a / (Math.PI * 2))) * Math.sqrt(1 - smooth(0.97, 1, v))
  }))
  group.add(head, rod)
  return group
}
