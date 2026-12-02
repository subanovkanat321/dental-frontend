/**
 * Спрайты зубов для зубной формулы CRM: девять форм 3D-атласа (src/atlas/geometry/jawModel.ts) тем же
 * материалом эмали, что в атласе, — в две картинки-полосы:
 *
 *   вид сбоку (с губной/щёчной стороны) с корнями: верхние зубы — коронкой вниз, нижние — коронкой вверх;
 *   вид на жевательную поверхность (окклюзионный) — под кружок поверхностей.
 *
 * Страницу открывает scripts/tooth-sprites.mjs и забирает window.sprites (PNG и размеры коронок).
 * Формула потом показывает картинку, а three.js на экраны формулы не грузится.
 *
 * Сторона: верхняя форма атласа без зеркала — зуб первой четверти (правый верхний), нижняя — третьей
 * (левый нижний). Зубы чётных четвертей формула получает зеркалом картинки по горизонтали.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { createMaterials } from '../../src/atlas/engine/materials'
import { CROWN_H, SHAPES, toothColor, type JawShape } from '../../src/atlas/geometry/jawModel'
import { makeGrid, sample, surfaceNets } from '../../src/atlas/geometry/mesher'
import { smoothstep } from '../../src/atlas/geometry/sdf'

/** Порядок форм в полосе — тот же читает src/medical/toothSprites.ts. */
const ORDER: JawShape[] = ['incisorUpperCentral', 'incisorUpperLateral', 'canineUpper', 'premolarUpper', 'molarUpper',
  'incisorLower', 'canineLower', 'premolarLower', 'molarLower']

/** Корни сжимаем по высоте: в формуле строка зубов не должна быть вдвое выше коронки (коронка — как есть). */
const ROOT_SQUASH = 0.72
/** Кадр вида сбоку в единицах модели (коронкой вверх): шейка на y = 0. Пропорции 40 × 72 — как у рисунка формулы. */
const SIDE = { x: 0.722, top: 1.15, bottom: -1.45 }
/** Кадр вида сверху: квадрат ±0,64. */
const TOP = 0.64
/** Размер клетки полосы, px (в 2 раза больше итогового — скрипт уменьшит со сглаживанием). */
const SIDE_CELL = { w: 240, h: 432 }
const TOP_CELL = 400

type Meta = { neck: number; tip: number; cx: number; hw: number }

function upper(s: JawShape): boolean {
  return s.endsWith('Upper') || s.startsWith('incisorUpper')
}

/**
 * Корни в атласе — тонкие конусы (в 3D их держит кость), а маленькой картинкой они читались как шипы:
 * утолщаем их (сдвиг поверхности поля расстояний наружу) — ниже шейки плавно до ROOT_THICK, верхушка тупее.
 */
const ROOT_THICK = 0.055
const field = (shape: JawShape) => (x: number, y: number, z: number) => SHAPES[shape](x, y, z) - ROOT_THICK * smoothstep(-0.05, -0.6, y)

/**
 * Цвет как у зуба на фото, не как в разрезе атласа: корень — светлый тёплый цемент (в атласе он насыщенно-жёлтый,
 * на белой карточке выглядел оранжевым), переход у шейки мягкий.
 */
function color(shape: JawShape, x: number, y: number, z: number, out: Float32Array, o: number): void {
  toothColor(shape, x, y, z, out, o)
  const root = 1 - smoothstep(-0.16, 0.04, y)
  const lin = (c: number) => c ** 2.2
  const tone = [lin(0.91), lin(0.86), lin(0.76)]
  for (let k = 0; k < 3; k++) out[o + k] = out[o + k]! + (tone[k]! - out[o + k]!) * root
}

function geometry(shape: JawShape): THREE.BufferGeometry {
  const g = makeGrid([-0.8, -2.3, -0.8], [0.8, 1.2, 0.8], 0.014)
  const mesh = surfaceNets(g, sample(g, field(shape)))
  const p = mesh.positions, n = mesh.normals
  const colors = new Float32Array(p.length)
  for (let v = 0; v < p.length; v += 3) {
    color(shape, p[v]!, p[v + 1]!, p[v + 2]!, colors, v)
    if (p[v + 1]! < 0) {
      // Масштаб по y: позиция ×k, нормаль — обратной матрицей (÷k) и заново единичной
      p[v + 1]! *= ROOT_SQUASH
      n[v + 1]! /= ROOT_SQUASH
      const l = Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!)
      n[v]! /= l; n[v + 1]! /= l; n[v + 2]! /= l
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  if (mesh.ao) {
    // Фиссуры и щели — тёплые коричневатые, как у живого зуба, а не серые царапины; затенение мягче
    const ao = mesh.ao
    for (let w = 0; w < ao.length; w++) {
      const d = (1 - ao[w]!) * 0.9
      colors[w * 3]! *= 1 - 0.35 * d
      colors[w * 3 + 1]! *= 1 - 0.5 * d
      colors[w * 3 + 2]! *= 1 - 0.7 * d
      ao[w] = 1 - (1 - ao[w]!) * 0.55
    }
    geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1))
  }
  geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  return geo
}

/** Где на картинке вида сбоку шейка, кончик коронки и середина коронки — в единицах рисунка 40 × 72. */
function sideMeta(shape: JawShape, geo: THREE.BufferGeometry): Meta {
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const h = CROWN_H[shape]
  let lo = Infinity, hi = -Infinity, tipY = 0
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), x = p.getX(i)
    tipY = Math.max(tipY, y)
    if (y > 0.3 * h && y < 0.7 * h) { lo = Math.min(lo, x); hi = Math.max(hi, x) }
  }
  const up = upper(shape)
  // Верхний зуб повёрнут на 180° вокруг оси взгляда: x → −x, y → −y
  const toX = (x: number) => ((up ? -x : x) + SIDE.x) / (2 * SIDE.x) * 40
  const toY = (y: number) => (up ? (-SIDE.bottom + y) : (SIDE.top - y)) / (SIDE.top - SIDE.bottom) * 72
  const r = (v: number) => Math.round(v * 10) / 10
  return { neck: r(toY(0)), tip: r(toY(tipY)), cx: r((toX(lo) + toX(hi)) / 2), hw: r(Math.abs(toX(hi) - toX(lo)) / 2) }
}

function main() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setScissorTest(true)
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.4

  // Свет привязан к камере: у вида сбоку и сверху он одинаковый относительно взгляда.
  // Ключевой — сверху и чуть спереди (почти симметрично: картинку зеркалят для другой стороны),
  // заполняющий снизу-спереди, холодный контровой сзади — отделяет край зуба от фона.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50)
  const key = new THREE.DirectionalLight('#fff6ec', 2.4)
  key.position.set(-2.2, 3, 2.6)
  const fill = new THREE.DirectionalLight('#fff1e6', 0.45)
  fill.position.set(2.5, -1.5, 3)
  const rim = new THREE.DirectionalLight('#cfe0ff', 1.0)
  rim.position.set(0, 1.5, -4)
  for (const l of [key, fill, rim]) camera.add(l)
  const target = new THREE.Object3D()
  target.position.set(0, 0, -10)
  camera.add(target)
  for (const l of [key, fill, rim]) l.target = target
  scene.add(camera, new THREE.HemisphereLight('#eef3ff', '#5a4a40', 0.35))

  const material = createMaterials().toothJaw
  const holder = new THREE.Group()
  scene.add(holder)
  const shapes = ORDER.map((s) => ({ shape: s, geo: geometry(s) }))
  const meta = Object.fromEntries(shapes.map(({ shape, geo }) => [shape, sideMeta(shape, geo)]))

  const strip = (cellW: number, cellH: number, pose: (shape: JawShape, mesh: THREE.Mesh) => void) => {
    renderer.setSize(cellW * shapes.length, cellH, false)
    renderer.clear()
    shapes.forEach(({ shape, geo }, i) => {
      holder.clear()
      const mesh = new THREE.Mesh(geo, material)
      holder.add(mesh)
      pose(shape, mesh)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      renderer.setViewport(i * cellW, 0, cellW, cellH)
      renderer.setScissor(i * cellW, 0, cellW, cellH)
      renderer.render(scene, camera)
    })
    return canvas.toDataURL('image/png')
  }

  const side = strip(SIDE_CELL.w, SIDE_CELL.h, (shape, mesh) => {
    const up = upper(shape)
    // Верхний — коронкой вниз (поворот на 180° вокруг оси взгляда, без зеркала)
    // Чуть повёрнут (≈10°) — виден объём, а не плоский силуэт
    mesh.rotation.set(0, up ? -0.18 : 0.18, up ? Math.PI : 0)
    camera.position.set(0, 0, 10)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 0, 0)
    camera.left = -SIDE.x; camera.right = SIDE.x
    camera.top = up ? -SIDE.bottom : SIDE.top
    camera.bottom = up ? -SIDE.top : SIDE.bottom
  })
  // Сверху свет ниже к поверхности (скользящий) — бугры и ямки объёмнее
  key.position.set(-3, 2.6, 1.6)
  const top = strip(TOP_CELL, TOP_CELL, (shape, mesh) => {
    mesh.rotation.set(0, 0, 0)
    // Смотрим на жевательную поверхность сверху. Верхний (1-я четверть): щёчная сторона сверху, дистальная слева;
    // нижний (3-я четверть): щёчная снизу, дистальная справа — как у кружка поверхностей (toothStates.surfaceLayout)
    camera.position.set(0, 10, 0)
    camera.up.set(0, 0, upper(shape) ? 1 : -1)
    camera.lookAt(0, 0, 0)
    camera.left = -TOP; camera.right = TOP; camera.top = TOP; camera.bottom = -TOP
  })
  window.sprites = { order: ORDER, side, top, meta, sideCell: SIDE_CELL, topCell: TOP_CELL }
}

declare global {
  interface Window {
    sprites?: { order: JawShape[]; side: string; top: string; meta: Record<string, Meta>; sideCell: { w: number; h: number }; topCell: number }
    spritesError?: string
  }
}

try {
  main()
} catch (e) {
  window.spritesError = String(e)
}
