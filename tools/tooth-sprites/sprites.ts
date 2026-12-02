/**
 * Спрайты зубов для зубной формулы CRM: девять настоящих форм зубов 3D-атласа (BodyParts3D,
 * src/atlas/geometry/realTeeth.ts) тем же материалом эмали, что в атласе, — в две картинки-полосы:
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
import { applySurface } from '../../src/atlas/engine/surface'
import { toothColor, type JawShape } from '../../src/atlas/geometry/jawModel'
import type { MeshData } from '../../src/atlas/geometry/mesher'
import { loadRealTeeth, REAL_TEETH } from '../../src/atlas/geometry/realTeeth'
import { smoothstep } from '../../src/atlas/geometry/sdf'

/** Порядок форм в полосе — тот же читает src/medical/toothSprites.ts. */
const ORDER: JawShape[] = ['incisorUpperCentral', 'incisorUpperLateral', 'canineUpper', 'premolarUpper', 'molarUpper',
  'incisorLower', 'canineLower', 'premolarLower', 'molarLower']

/** Корни сжимаем по высоте: в формуле строка зубов не должна быть вдвое выше коронки (коронка — как есть). */
const ROOT_SQUASH = 0.86
/** Кадр вида сбоку в единицах модели (коронкой вверх): шейка на y = 0. Пропорции 40 × 72 — как у рисунка формулы. */
const SIDE = { x: 0.775, top: 1.14, bottom: -1.65 }
/** Кадр вида сверху: квадрат ±0,64. */
const TOP = 0.64
/** Размер клетки полосы, px (в 3 раза больше итогового — скрипт уменьшит со сглаживанием). */
const SIDE_CELL = { w: 360, h: 648 }
const TOP_CELL = 600

type Meta = { neck: number; tip: number; cx: number; hw: number }

function upper(s: JawShape): boolean {
  return s.endsWith('Upper') || s.startsWith('incisorUpper')
}

/**
 * Масштаб картинки: зубы базы крупнее «учебной» модели атласа, а кадр формулы (40 × 72) прежний — пометки
 * состояний привязаны к шейке на тех же местах. Длинные резцы и клыки уменьшены сильнее (иначе режущий край
 * уходит за кадр), жевательные — меньше: в клетке формулы моляр не должен выглядеть мельче резца.
 */
const SPRITE_SCALE: Record<JawShape, number> = {
  incisorUpperCentral: 0.78, incisorUpperLateral: 0.8, canineUpper: 0.8, premolarUpper: 0.88, molarUpper: 0.92,
  incisorLower: 0.82, canineLower: 0.8, premolarLower: 0.88, molarLower: 0.92,
}
/**
 * Корень на картинке немного толще, чем у зуба базы: маленькой картинкой тонкий корень читается как шип. Утолщаем
 * поперёк (x, z), сильнее у шейки — плавно, без кольца на границе.
 */
const ROOT_WIDEN = 0.12

/**
 * Цвет как у зуба на фото, не как в разрезе атласа: корень — светлый тёплый цемент (в атласе он насыщенно-жёлтый,
 * на белой карточке выглядел оранжевым), переход у шейки мягкий.
 */
function color(shape: JawShape, x: number, y: number, z: number, out: Float32Array, o: number): void {
  toothColor(shape, x, y, z, out, o, REAL_TEETH[shape].crownH)
  const root = 1 - smoothstep(-0.16, 0.04, y)
  const lin = (c: number) => c ** 2.2
  const tone = [lin(0.84), lin(0.78), lin(0.67)]
  // Альбедо ниже белого: светлая сторона не упирается в белый, тени читаются (как на фото зуба на белом фоне).
  // Коронка светлее корня: у настоящего зуба эмаль заметно белее цемента — так шейка видна и без линии
  const albedo = 0.86 - 0.08 * root
  for (let k = 0; k < 3; k++) out[o + k] = (out[o + k]! + (tone[k]! - out[o + k]!) * root) * albedo
}

function geometry(shape: JawShape, mesh: MeshData): THREE.BufferGeometry {
  const p = mesh.positions, n = mesh.normals
  const colors = new Float32Array(p.length)
  for (let v = 0; v < p.length; v += 3) {
    const x = p[v]!, y = p[v + 1]!, z = p[v + 2]!
    color(shape, x, y, z, colors, v)
    // Утолщение корня и сжатие его по высоте: позиция ×k, нормаль — обратной матрицей (÷k) и заново единичной
    const w = 1 + ROOT_WIDEN * smoothstep(-0.05, -0.6, y)
    const ky = y < 0 ? ROOT_SQUASH : 1
    const k = SPRITE_SCALE[shape]
    p[v] = x * w * k; p[v + 1] = y * ky * k; p[v + 2] = z * w * k
    n[v]! /= w; n[v + 1]! /= ky; n[v + 2]! /= w
    const l = Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!)
    n[v]! /= l; n[v + 1]! /= l; n[v + 2]! /= l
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
  const h = REAL_TEETH[shape].crownH * SPRITE_SCALE[shape]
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

/** Сколько корней (и каналов на картинке) у формы: верхний премоляр — щёчный и нёбный, моляры — 3 и 2. */
const ROOTS: Record<JawShape, number> = {
  incisorUpperCentral: 1, incisorUpperLateral: 1, canineUpper: 1, premolarUpper: 2, molarUpper: 3,
  incisorLower: 1, canineLower: 1, premolarLower: 1, molarLower: 2,
}

/**
 * Каналы по корням этой картинки — линии от камеры пульпы (середина коронки у шейки) к верхушке каждого корня,
 * в единицах рисунка 40 × 72. Канал идёт по середине корня, поэтому середины ищем в 3D, а не на картинке:
 *   1. вершины нижней (верхушечной) половины корня делим на столько групп, сколько у формы корней (k-средних по x, z) —
 *      так узнаём, где какой корень;
 *   2. режем корень на слои по высоте; в каждом слое вершины относим к ближайшему корню (центры корней уточняются
 *      от слоя к слою — корни наклонены), середина рамки группы — точка канала (вершины лежат на поверхности кольцом,
 *      поэтому середина рамки точнее среднего);
 *   3. линию сглаживаем и проецируем на картинку той же камерой, что рисовала зуб.
 * У шейки корни слиты в общий ствол — там точки разных каналов почти совпадают, линии сходятся к камере пульпы.
 */
function canalPaths(shape: JawShape, mesh: THREE.Mesh, camera: THREE.Camera): [number, number][][] {
  const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  let minY = 0
  for (let i = 0; i < p.count; i++) minY = Math.min(minY, p.getY(i))
  const verts: { x: number; y: number; z: number; t: number }[] = []
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (y < -0.04) verts.push({ x: p.getX(i), y, z: p.getZ(i), t: y / minY })
  }
  const k = ROOTS[shape]
  const kmeans = (pts: { x: number; z: number }[], seeds: { x: number; z: number }[]) => {
    let c = seeds.map((q) => ({ ...q }))
    for (let it = 0; it < 12; it++) {
      const sum = c.map(() => ({ x: 0, z: 0, n: 0 }))
      for (const q of pts) {
        let best = 0
        c.forEach((cc, j) => { if (Math.hypot(q.x - cc.x, q.z - cc.z) < Math.hypot(q.x - c[best]!.x, q.z - c[best]!.z)) best = j })
        sum[best]!.x += q.x; sum[best]!.z += q.z; sum[best]!.n++
      }
      c = c.map((cc, j) => (sum[j]!.n ? { x: sum[j]!.x / sum[j]!.n, z: sum[j]!.z / sum[j]!.n } : cc))
    }
    return c
  }
  // 1. Корни по верхушечной половине: затравки — самые далёкие друг от друга точки
  const apical = verts.filter((q) => q.t > 0.5)
  const seeds = [apical.reduce((a, q) => (q.t > a.t ? q : a))]
  while (seeds.length < k) {
    seeds.push(apical.reduce((a, q) => {
      const d = (w: typeof q) => Math.min(...seeds.map((s0) => Math.hypot(w.x - s0.x, w.z - s0.z)))
      return d(q) > d(a) ? q : a
    }))
  }
  const roots = kmeans(apical, seeds)
  // 2. Слои от верхушки к шейке, центры корней ведём за наклоном
  const BANDS = 16
  const tracks: ({ x: number; y: number; z: number } | null)[][] = roots.map(() => [])
  let centers = roots
  for (let b = BANDS - 1; b >= 0; b--) {
    const t = 0.06 + (b / (BANDS - 1)) * 0.9, half = 0.9 / (BANDS - 1) / 2
    const band = verts.filter((q) => Math.abs(q.t - t) <= half)
    if (band.length >= 4 * k) centers = kmeans(band, centers)
    const groups = centers.map(() => [] as typeof band)
    for (const q of band) {
      let best = 0
      centers.forEach((cc, j) => { if (Math.hypot(q.x - cc.x, q.z - cc.z) < Math.hypot(q.x - centers[best]!.x, q.z - centers[best]!.z)) best = j })
      groups[best]!.push(q)
    }
    // Слитые корни (общий ствол у шейки): группы касаются друг друга — точку не ставим, линия пойдёт от камеры
    // пульпы прямо к месту, где корень отделился (иначе k-средних режет ствол на части и линии перекрещиваются)
    const touching = (a: typeof band, c: typeof band) => a.some((q) => c.some((w) => Math.hypot(q.x - w.x, q.z - w.z) < 0.07))
    groups.forEach((g, j) => {
      if (g.length < 4 || groups.some((o, l) => l !== j && o.length >= 4 && touching(g, o))) { tracks[j]!.push(null); return }
      const xs = g.map((q) => q.x), zs = g.map((q) => q.z)
      tracks[j]!.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: minY * t, z: (Math.min(...zs) + Math.max(...zs)) / 2 })
    })
  }
  const m = sideMetaCache[shape]!
  const r = (n: number) => Math.round(n * 10) / 10
  const chamber: [number, number] = [r(m.cx), r(m.neck + (m.tip - m.neck) * 0.22)]
  const v = new THREE.Vector3()
  return tracks.map((tr) => {
    // От шейки к верхушке; пустые слои (корень уже кончился) — отбросить
    let pts = tr.reverse().filter((q): q is { x: number; y: number; z: number } => q !== null)
    // Первый слой после развилки — на самом её краю, точка там смещена: начинаем со следующего
    if (k > 1) pts = pts.slice(1)
    const smooth = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)]!, c = pts[Math.min(pts.length - 1, i + 1)]!
      return i === 0 || i === pts.length - 1 ? q : { x: (a.x + 2 * q.x + c.x) / 4, y: q.y, z: (a.z + 2 * q.z + c.z) / 4 }
    })
    return [chamber, ...smooth.map((q) => {
      v.set(q.x, q.y, q.z).applyMatrix4(mesh.matrixWorld).project(camera)
      return [r((v.x + 1) / 2 * 40), r((1 - v.y) / 2 * 72)] as [number, number]
    })]
  }).filter((l) => l.length >= 6)
}
const sideMetaCache: Partial<Record<JawShape, Meta>> = {}

async function main() {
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
  const material = createMaterials().toothJaw.clone()
  applySurface(material, { kind: 'tooth', ao: true, sss: 0.12, sssColor: '#f2e4d6' }, 0.45)
  const holder = new THREE.Group()
  scene.add(holder)
  const real = await loadRealTeeth()
  const shapes = ORDER.map((s) => ({ shape: s, geo: geometry(s, real.get(s)!) }))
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
  window.sprites = { order: ORDER, side, top, meta, canals, sideCell: SIDE_CELL, topCell: TOP_CELL }
}

declare global {
  interface Window {
    sprites?: { order: JawShape[]; side: string; top: string; meta: Record<string, Meta>; canals: Record<string, [number, number][][]>; sideCell: { w: number; h: number }; topCell: number }
    spritesError?: string
  }
}

main().catch((e: unknown) => { window.spritesError = String(e) })
