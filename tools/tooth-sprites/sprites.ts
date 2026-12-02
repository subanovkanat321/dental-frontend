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

import { CROWN_H, makeShapes, type JawShape } from '../../src/atlas/geometry/jawModel'
import { makeGrid, sample, surfaceNets } from '../../src/atlas/geometry/mesher'
import { smoothstep } from '../../src/atlas/geometry/sdf'
import { setSpriteShape, spriteMaterial, spriteToothColor } from './look'

/** Порядок форм в полосе — тот же читает src/medical/toothSprites.ts. */
const ORDER: JawShape[] = ['incisorUpperCentral', 'incisorUpperLateral', 'canineUpper', 'premolarUpper', 'molarUpper',
  'incisorLower', 'canineLower', 'premolarLower', 'molarLower']

/** Корни сжимаем по высоте: в формуле строка зубов не должна быть вдвое выше коронки (коронка — как есть). */
const ROOT_SQUASH = 0.86
/** Кадр вида сбоку в единицах модели (коронкой вверх): шейка на y = 0. Пропорции 40 × 72 — как у рисунка формулы. */
const SIDE = { x: 0.775, top: 1.14, bottom: -1.65 }
/** Кадр вида сверху: квадрат ±0,64. */
const TOP = 0.64
/**
 * Во сколько раз рисуем крупнее итоговой картинки: скрипт уменьшит со сглаживанием (lanczos). Вчетверо, а не втрое —
 * край зуба ровнее и мелкий рельеф эмали не рябит.
 */
const SS = 4
/** Размер клетки полосы, px (итоговая — 120 × 216 и 200 × 200). */
const SIDE_CELL = { w: 120 * SS, h: 216 * SS }
const TOP_CELL = 200 * SS

type Meta = { neck: number; tip: number; cx: number; hw: number }

function upper(s: JawShape): boolean {
  return s.endsWith('Upper') || s.startsWith('incisorUpper')
}

/**
 * Корни в атласе — тонкие конусы (в 3D их держит кость), а маленькой картинкой они читались как шипы, и у шейки
 * была «ступенька» (коронка заметно шире корня). Утолщаем корень сдвигом поверхности поля расстояний наружу:
 * сильнее всего у шейки (коронка плавно переходит в корень, как у настоящего зуба), к верхушке меньше.
 */
const ROOT_WIDEN = 0.28
/** Формы с перетяжкой ниже шейки — как на одобренных картинках (атлас — без неё). */
const SHAPES = makeShapes(1)
const field = (shape: JawShape) => (x: number, y: number, z: number) => {
  // Растягиваем поперёк (сжимаем координаты x, z): непрерывно от шейки, без кольца на границе
  const s = 1 - ROOT_WIDEN * smoothstep(-0.12, -0.5, y)
  return SHAPES[shape](x * s, y, z * s) * s
}

/**
 * Цвет как у зуба на фото, не как в разрезе атласа: корень — светлый тёплый цемент (в атласе он насыщенно-жёлтый,
 * на белой карточке выглядел оранжевым), переход у шейки мягкий.
 */
function color(shape: JawShape, x: number, y: number, z: number, out: Float32Array, o: number): void {
  spriteToothColor(shape, x, y, z, out, o)
  const root = 1 - smoothstep(-0.16, 0.04, y)
  const lin = (c: number) => c ** 2.2
  const tone = [lin(0.86), lin(0.82), lin(0.74)]
  // Альбедо ниже белого: светлая сторона не упирается в белый, тени читаются (как на фото зуба на белом фоне)
  for (let k = 0; k < 3; k++) out[o + k] = (out[o + k]! + (tone[k]! - out[o + k]!) * root) * 0.78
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
      ao[w] = 1 - (1 - ao[w]!) * 0.7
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

/**
 * Каналы по корням этой картинки — линии от камеры пульпы (середина коронки у шейки) к верхушке каждого видимого
 * корня, в единицах рисунка 40 × 72. Корень на картинке — полосы вершин ниже шейки: в каждой полосе по высоте
 * находим группы точек по x (между корнями — щель), середина группы — точка канала; группы соседних полос
 * связываем по ближайшему x. Так каналы идут ровно по корням спрайта: у моляров — по трём (двум) корням,
 * у премоляров — по двум (одному), у резцов и клыков — по одному.
 */
function canalPaths(shape: JawShape, mesh: THREE.Mesh, camera: THREE.Camera): [number, number][][] {
  const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const pts: [number, number, number][] = [] // x, y на картинке и глубина корня (0 — шейка, 1 — верхушка)
  let minY = 0
  for (let i = 0; i < p.count; i++) minY = Math.min(minY, p.getY(i))
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (y > -0.08) continue
    v.set(p.getX(i), y, p.getZ(i)).applyMatrix4(mesh.matrixWorld).project(camera)
    pts.push([(v.x + 1) / 2 * 40, (1 - v.y) / 2 * 72, y / minY])
  }
  const BANDS = 12
  const levels: { x: number; y: number }[][] = []
  for (let b = 0; b < BANDS; b++) {
    const lo = 0.06 + b * 0.072, hi = lo + 0.05
    const band = pts.filter((q) => q[2] >= lo && q[2] < hi).sort((a, c) => a[0] - c[0])
    const groups: [number, number][][] = []
    for (const q of band) {
      const last = groups[groups.length - 1]
      if (last && q[0] - last[last.length - 1]![0] < 0.55) last.push([q[0], q[1]])
      else groups.push([[q[0], q[1]]])
    }
    // Корни, которые на картинке почти слиты (верхний премоляр — щёчный и нёбный, верхний моляр — дистальный щёчный и
    // нёбный): щели нет, а каналы разные. Самую широкую группу делим пополам по x — корни идут рядом
    const expect = shape === 'premolarUpper' ? 2 : shape === 'molarUpper' ? 3 : 1
    if (groups.length > 0 && groups.length < expect && b >= 3) {
      const w = (g: [number, number][]) => g[g.length - 1]![0] - g[0]![0]
      const k = groups.reduce((best, g, i) => (w(g) > w(groups[best]!) ? i : best), 0)
      const g = groups[k]!
      const mid = (g[0]![0] + g[g.length - 1]![0]) / 2
      groups.splice(k, 1, g.filter((q) => q[0] < mid), g.filter((q) => q[0] >= mid))
    }
    levels.push(groups.filter((g) => g.length > 6).map((g) => ({
      x: (g[0]![0] + g[g.length - 1]![0]) / 2,
      y: g.reduce((s, q) => s + q[1], 0) / g.length,
    })))
  }
  // Связать полосы в линии: каждая линия тянется вниз к ближайшей точке следующей полосы
  const lines: { x: number; y: number }[][] = levels[0]!.map((q) => [q])
  for (let b = 1; b < BANDS; b++) {
    const used = new Set<number>()
    for (const line of lines) {
      const end = line[line.length - 1]!
      let best = -1, dist = 2.5
      levels[b]!.forEach((q, k) => { const d = Math.abs(q.x - end.x); if (d < dist) { dist = d; best = k } })
      if (best >= 0) { line.push(levels[b]![best]!); used.add(best) }
    }
    // Корень разделился (моляр: общий ствол → корни) — новая линия от ближайшей
    levels[b]!.forEach((q, k) => {
      if (used.has(k)) return
      const from = lines.map((l) => l[l.length - 1]!).reduce((a, c) => (Math.abs(c.x - q.x) < Math.abs(a.x - q.x) ? c : a))
      lines.push([from, q])
    })
  }
  const m = sideMetaCache[shape]!
  const chamber: [number, number] = [m.cx, m.neck + (m.tip - m.neck) * 0.22]
  const r = (n: number) => Math.round(n * 10) / 10
  // Две линии пришли к одной верхушке — оставляем длинную (короткая срезала угол)
  const ends = lines.filter((l) => l.length >= 6)
  const kept = ends.filter((l, i) => !ends.some((o, j) => j !== i && o.length > l.length
    && Math.hypot(o[o.length - 1]!.x - l[l.length - 1]!.x, o[o.length - 1]!.y - l[l.length - 1]!.y) < 1))
  return kept.map((l) => [chamber, ...l.map((q) => [q.x, q.y] as [number, number])])
    .map((l) => l.map(([x, y]) => [r(x), r(y)] as [number, number]))
}
const sideMetaCache: Partial<Record<JawShape, Meta>> = {}

function main() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.NeutralToneMapping
  // Чуть темнее: иначе светлая эмаль упирается в белый и объём (тени по бокам) пропадает
  renderer.toneMappingExposure = 0.92
  renderer.setScissorTest(true)
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  // Мягкий студийный свет, как у фото зуба на белом: больше рассеянного, ключевой слабее — без резких бликов
  scene.environmentIntensity = 0.14

  // Свет привязан к камере: у вида сбоку и сверху он одинаковый относительно взгляда.
  // Ключевой — сверху и чуть спереди (почти симметрично: картинку зеркалят для другой стороны),
  // заполняющий снизу-спереди, холодный контровой сзади — отделяет край зуба от фона.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50)
  const key = new THREE.DirectionalLight('#fff4e6', 3.2)
  key.position.set(-3, 2.4, 1.7)
  const fill = new THREE.DirectionalLight('#f2f4f8', 0.4)
  fill.position.set(2.5, -1.5, 3)
  const rim = new THREE.DirectionalLight('#e4ecff', 0.55)
  rim.position.set(0, 1.5, -4)
  for (const l of [key, fill, rim]) camera.add(l)
  const target = new THREE.Object3D()
  target.position.set(0, 0, -10)
  camera.add(target)
  for (const l of [key, fill, rim]) l.target = target
  scene.add(camera, new THREE.HemisphereLight('#f4f6fa', '#6a6258', 0.3))

  // Тот же материал, что у зубов атласа, только рассеяние слабее: на маленькой картинке сильное «обёрнутое» освещение
  // съедает тени по бокам, и зуб выглядит плоской заливкой
  const material = spriteMaterial()
  const holder = new THREE.Group()
  scene.add(holder)
  const shapes = ORDER.map((s) => ({ shape: s, geo: geometry(s) }))
  const meta = Object.fromEntries(shapes.map(({ shape, geo }) => [shape, sideMeta(shape, geo)]))
  const canals: Record<string, [number, number][][]> = {}
  Object.assign(sideMetaCache, meta)

  const strip = (cellW: number, cellH: number, pose: (shape: JawShape, mesh: THREE.Mesh) => void,
    after?: (shape: JawShape, mesh: THREE.Mesh) => void) => {
    renderer.setSize(cellW * shapes.length, cellH, false)
    renderer.clear()
    shapes.forEach(({ shape, geo }, i) => {
      holder.clear()
      const mesh = new THREE.Mesh(geo, material)
      holder.add(mesh)
      pose(shape, mesh)
      setSpriteShape(shape)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      renderer.setViewport(i * cellW, 0, cellW, cellH)
      renderer.setScissor(i * cellW, 0, cellW, cellH)
      renderer.render(scene, camera)
      mesh.updateMatrixWorld()
      after?.(shape, mesh)
    })
    return canvas.toDataURL('image/png')
  }

  const side = strip(SIDE_CELL.w, SIDE_CELL.h, (shape, mesh) => {
    const up = upper(shape)
    // Верхний — коронкой вниз (поворот на 180° вокруг оси взгляда, без зеркала)
    // Чуть повёрнут (≈10°) — виден объём, а не плоский силуэт
    // Верхний премоляр повёрнут сильнее: щёчный и нёбный корни расходятся на картинке, видны оба (как на фото)
    // Резцы и клыки — в три четверти: видна выпуклая губная и вогнутая язычная сторона, зуб не «плоская лопатка»
    const turn = shape === 'premolarUpper' ? 0.62 : shape === 'molarUpper' ? 0.3 : shape.startsWith('molar') || shape.startsWith('premolar') ? 0.22 : 0.26
    mesh.rotation.set(0, up ? -turn : turn, up ? Math.PI : 0)
    camera.position.set(0, 0, 10)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 0, 0)
    camera.left = -SIDE.x; camera.right = SIDE.x
    camera.top = up ? -SIDE.bottom : SIDE.top
    camera.bottom = up ? -SIDE.top : SIDE.bottom
  }, (shape, mesh) => { canals[shape] = canalPaths(shape, mesh, camera) })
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
  window.sprites = { order: ORDER, side, top, meta, canals, sideCell: SIDE_CELL, topCell: TOP_CELL, ss: SS }
}

declare global {
  interface Window {
    sprites?: { order: JawShape[]; side: string; top: string; meta: Record<string, Meta>; canals: Record<string, [number, number][][]>; sideCell: { w: number; h: number }; topCell: number; ss: number }
    spritesError?: string
  }
}

try {
  main()
} catch (e) {
  window.spritesError = String(e)
}
