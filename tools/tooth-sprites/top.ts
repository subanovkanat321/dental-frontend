/**
 * Зубы сверху (жевательная поверхность) — «Дуга» карты зубов и кружок поверхностей: девять форм 3D-атласа
 * (src/atlas/geometry/jawModel.ts) той же белой эмалью и в том же свете, что вид сбоку (look.ts). Настоящие формы здесь хуже:
 * сетка модели упрощена, фиссур на ней не видно. Корни не рисуем — сверху их не видно.
 *
 * Верхний зуб — первая четверть: щёчная сторона сверху, мезиальная справа; нижний — третья: щёчная снизу, мезиальная слева
 * (как у кружка поверхностей, toothStates.surfaceLayout). Зубы чётных четвертей — зеркало картинки.
 */
import * as THREE from 'three'

import { SHAPES, type JawShape } from '../../src/atlas/geometry/jawModel'
import { makeGrid, sample, surfaceNets } from '../../src/atlas/geometry/mesher'
import { ENAMEL, lin, type Look } from './look'

/** Порядок форм в полосе — его же читает src/medical/toothSprites.ts. */
const ORDER: JawShape[] = ['incisorUpperCentral', 'incisorUpperLateral', 'canineUpper', 'premolarUpper', 'molarUpper',
  'incisorLower', 'canineLower', 'premolarLower', 'molarLower']
/** Клетка полосы, px, и сколько в ней единиц модели от середины до края. */
const CELL = 200
const HALF = 0.68

const upper = (s: JawShape) => s.endsWith('Upper') || s.startsWith('incisorUpper')

/** Коронка жевательной поверхностью к зрителю: x — вправо, y — вверх, z — к зрителю. */
function crown(shape: JawShape): THREE.BufferGeometry {
  // Срез у шейки: ниже — корень
  const g = makeGrid([-0.8, -0.05, -0.8], [0.8, 1.2, 0.8], 0.012)
  const mesh = surfaceNets(g, sample(g, SHAPES[shape]))
  const turn = ([x, y, z]: [number, number, number]) => (upper(shape) ? [-x, z, y] : [x, -z, y])
  const triples = (from: Float32Array, k = 1) => Float32Array.from({ length: from.length }, (_, i) => turn([from[i - (i % 3)]!, from[i - (i % 3) + 1]!, from[i - (i % 3) + 2]!])[i % 3]! * k)
  const color = new Float32Array(mesh.positions.length)
  for (let v = 0; v < color.length / 3; v++) {
    // Фиссуры и ямки — тёплая тень: свет до дна не доходит
    const deep = Math.min(1, (1 - (mesh.ao?.[v] ?? 1)) * 1.7)
    ENAMEL.forEach((c, j) => { color[v * 3 + j] = lin(c * (1 - deep * [0.32, 0.44, 0.58][j]!)) })
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(triples(mesh.positions), 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(triples(mesh.normals), 3))
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  return geo
}

/** Где в клетке сам зуб (x, y, ширина, глубина, px) — по прозрачности картинки. */
function boxOf(source: HTMLCanvasElement): [number, number, number, number] {
  const c = document.createElement('canvas'); c.width = CELL; c.height = CELL
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, CELL, CELL)
  const { data } = g.getImageData(0, 0, CELL, CELL)
  let [x0, y0, x1, y1] = [CELL, CELL, 0, 0]
  for (let i = 0; i < CELL * CELL; i++) {
    if (data[i * 4 + 3]! < 110) continue
    const x = i % CELL, y = Math.floor(i / CELL)
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1)
  }
  return [x0, y0, x1 - x0, y1 - y0]
}

export function drawTop({ renderer, scene, material, uSign }: Look, ss: number): { cell: number; teeth: { name: JawShape; png: string; box: [number, number, number, number] }[] } {
  renderer.setSize(CELL * ss, CELL * ss, false)
  const camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.1, 50)
  camera.position.set(0, 0, 10)
  // Весь зуб — эмаль: «шейку» материала отводим далеко
  uSign.value = 1
  const teeth = ORDER.map((name) => {
    const geo = crown(name), mesh = new THREE.Mesh(geo, material)
    scene.add(mesh)
    renderer.render(scene, camera)
    const out = { name, png: renderer.domElement.toDataURL('image/png'), box: boxOf(renderer.domElement) }
    scene.remove(mesh); geo.dispose()
    return out
  })
  return { cell: CELL, teeth }
}
