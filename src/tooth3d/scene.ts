import * as THREE from 'three'

import { cropCrown, realToothFrame, realToothGeometry, taperedTube } from '../atlas/engine/realParts'
import { xray } from '../atlas/engine/materials'
import { loadRealJaw, realTooth, type RealMesh } from '../atlas/geometry/realJaw'
import { TOOTH3D_COLORS, type StoryStep } from '../medical/bigToothText'
import type { Surface, ToothEndo, ToothState } from '../medical/toothStates'

/**
 * «Большой зуб» (2026-12-16): один зуб пациента крупно, «как на рентгене» — полупрозрачная эмаль, внутри пульпа и
 * каналы, кариес и пломбы цветными пятнами на своих поверхностях, коронка и имплант. Форма — настоящая, своего номера
 * (BodyParts3D, models/jaw.glb — тот же файл, что у «Челюсти» атласа; CC BY-SA 2.1 JP, models/CREDITS.md). Цвета —
 * как у схемы зубов в тёмной теме (tokens.css, --tooth-*), чтобы «коричневое = кариес» читалось одинаково.
 *
 * Только вид: что на зубе, решает карта (состояние, поверхности, каналы). Модуль грузится лениво вместе с three.js —
 * в чанк CRM не входит.
 */
export interface ToothLook {
  state?: ToothState | null
  surfaces?: readonly Surface[] | null
  endo?: ToothEndo | null
}

const COLORS = TOOTH3D_COLORS

/** Молочный зуб (51–85) рисуем формой постоянного того же места, поменьше: отдельных моделей молочных нет. */
export function modelOf(n: number): { fdi: number; scale: number } | null {
  const q = Math.floor(n / 10), p = n % 10
  if (q >= 1 && q <= 4 && p >= 1 && p <= 8) return { fdi: n, scale: 1 }
  if (q >= 5 && q <= 8 && p >= 1 && p <= 5) return { fdi: (q - 4) * 10 + (p === 5 ? 6 : p), scale: 0.78 }
  return null
}

const isUpperQ = (n: number) => [1, 2, 5, 6].includes(Math.floor(n / 10))

/** Центр пятна на поверхности: доли полуширины/полутолщины/высоты коронки в осях зуба (x — к середине дуги, z — к щеке). */
function spotCentre(s: Surface, b: CrownBox): THREE.Vector3 {
  const mid = b.top * 0.55
  switch (s) {
    case 'O': return new THREE.Vector3(b.cx, b.top * 0.82, b.cz)
    case 'M': return new THREE.Vector3(b.cx + b.hw, mid, b.cz)
    case 'D': return new THREE.Vector3(b.cx - b.hw, mid, b.cz)
    case 'B': return new THREE.Vector3(b.cx, mid, b.cz + b.hd)
    case 'L': return new THREE.Vector3(b.cx, mid, b.cz - b.hd)
  }
}

interface CrownBox { cx: number; cz: number; hw: number; hd: number; top: number }

function crownBox(geo: THREE.BufferGeometry): CrownBox {
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (y < 0.05) continue
    const x = p.getX(i), z = p.getZ(i)
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y)
  }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, top }
}

/**
 * Пятна на поверхностях — мягкие, как на снимке: копия зуба чуть поверх эмали, у каждой вершины своя прозрачность
 * (1 в центре пятна, к краю — 0). Пятен несколько (МОД) — берём самое сильное.
 */
function spots(src: THREE.BufferGeometry, centres: readonly THREE.Vector3[], r: number, color: string): THREE.BufferGeometry {
  const p = src.getAttribute('position') as THREE.BufferAttribute
  const n = src.getAttribute('normal') as THREE.BufferAttribute
  const pos = new Float32Array(p.count * 3)
  const rgba = new Float32Array(p.count * 4)
  const c = new THREE.Color(color)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    pos[i * 3] = x + n.getX(i) * 0.008; pos[i * 3 + 1] = y + n.getY(i) * 0.008; pos[i * 3 + 2] = z + n.getZ(i) * 0.008
    let w = 0
    if (y > 0.02) {
      for (const k of centres) {
        // Сжатое по высоте пятно: на боковой поверхности — овал, а не полоса до шейки
        const d = Math.sqrt((x - k.x) ** 2 + (y - k.y) ** 2 * 1.6 + (z - k.z) ** 2) / r
        w = Math.max(w, 1 - THREE.MathUtils.smoothstep(d, 0.45, 1))
      }
    }
    rgba[i * 4] = c.r; rgba[i * 4 + 1] = c.g; rgba[i * 4 + 2] = c.b; rgba[i * 4 + 3] = Math.min(1, w * 1.15)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', n.clone())
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
  g.setIndex(src.getIndex()!.clone())
  return g
}

/** Канал из модели — ломаная с шумом: сглаживаем (среднее соседей), концы на месте. */
function smooth(pts: THREE.Vector3[], passes = 6): THREE.Vector3[] {
  let cur = pts
  for (let k = 0; k < passes; k++) {
    cur = cur.map((v, i) => (i === 0 || i === cur.length - 1 ? v : v.clone().add(cur[i - 1]!).add(cur[i + 1]!).multiplyScalar(1 / 3)))
  }
  return cur
}

/** Тело импланта: винт с резьбой вдоль оси вниз от шейки. */
function implantBody(length: number, radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0.06), new THREE.Vector2(radius * 1.05, 0.06), new THREE.Vector2(radius * 1.05, 0)]
  const turns = 9
  for (let i = 0; i <= turns * 2; i++) {
    const y = -(i / (turns * 2)) * length * 0.92
    const taper = 1 - 0.35 * Math.max(0, i / (turns * 2) - 0.6) / 0.4
    pts.push(new THREE.Vector2(radius * taper * (i % 2 ? 0.8 : 1), y))
  }
  pts.push(new THREE.Vector2(radius * 0.4, -length), new THREE.Vector2(0, -length))
  return new THREE.LatheGeometry(pts, 32)
}

export interface ToothView {
  /** Поворот пальцем/мышью: смещение в пикселях. */
  drag(dx: number, dy: number): void
  /**
   * «Как лечили»: шаги по очереди (появление ~1.4 с, пауза ~2 с), onStep — номер шага, onEnd — рассказ кончился
   * (зуб снова как на карте). Неизвестные сцене шаги — просто пауза с подписью.
   */
  play(steps: readonly StoryStep[], onStep: (i: number) => void, onEnd: () => void): void
  /** Прервать рассказ: зуб — как на карте. */
  stop(): void
  resize(width: number, height: number): void
  dispose(): void
}

/**
 * Сцена в canvas: зуб крупно, медленно вращается (без вращения, если в системе «уменьшить движение»).
 * meshes — разобранный jaw.glb; по умолчанию скачивается сам.
 */
export async function createToothView(canvas: HTMLCanvasElement, number: number, look: ToothLook, opts: { still?: boolean; meshes?: Map<string, RealMesh> } = {}): Promise<ToothView> {
  const model = modelOf(number)
  if (!model || !realTooth(model.fdi)) throw new Error('Нет модели зуба')
  const meshes = opts.meshes ?? await loadRealJaw()
  const src = realToothGeometry(model.fdi, meshes)
  if (!src) throw new Error('Нет модели зуба')

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }
  const own = <T extends THREE.Material>(m: T): T => { mats.push(m); return m }

  // Оси зуба: x — к середине дуги (мезиально), y — к коронке, z — к щеке/губе; начало — шейка
  const f = realToothFrame(model.fdi)
  const toLocal = new THREE.Matrix4().makeBasis(f.along, f.axis, f.out).transpose()
    .multiply(new THREE.Matrix4().makeTranslation(-f.neck.x, -f.neck.y, -f.neck.z))
  const tooth = keep(src)
  tooth.applyMatrix4(toLocal)
  tooth.deleteAttribute('color')
  const box = crownBox(tooth)
  const t = realTooth(model.fdi)!
  const state = look.state ?? 'HEALTHY'
  const missing = state === 'MISSING'
  const implant = state === 'IMPLANT'

  const root = new THREE.Group()
  const pivot = new THREE.Group()
  pivot.add(root)

  // Зуб «рентгеном»: светлое стекло, края плотнее и светятся голубым (как кость атласа)
  const glass = own(new THREE.MeshPhysicalMaterial({
    color: missing ? '#8090a8' : '#dfe8ff', emissive: '#4f6fd8', emissiveIntensity: 0.35, roughness: 0.3, metalness: 0,
    transparent: true, opacity: missing ? 0.1 : implant ? 0 : 0.34, depthWrite: false, side: THREE.DoubleSide,
  }))
  xray(glass)
  // У импланта своего зуба нет: стекло прозрачно до нуля — нужно только рассказу плана «удалим зуб → имплант»
  glass.visible = !implant
  const body = new THREE.Mesh(tooth, glass)
  body.renderOrder = 5
  root.add(body)

  const solid = (color: string, opacity = 0.92, glow = 0.45) => own(new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: glow, roughness: 0.45, metalness: 0.05, transparent: opacity < 1, opacity,
  }))

  // Внутри: камера пульпы и каналы (по настоящим каналам модели). Нет зуба или имплант — нет и пульпы
  const endo = look.endo ?? 'NONE'
  // Камера пульпы и каналы одним материалом; геометрия общая у «живого» нерва рассказа и у итога
  const chamberGeo = keep(new THREE.SphereGeometry(1, 24, 16))
  const canalGeos = t.canals.flatMap((line) => {
    const raw = line.map((v) => new THREE.Vector3(...v).applyMatrix4(toLocal))
    if (raw.length < 2) return []
    // От камеры пульпы к верхушке: канал начинается в камере, а не висит отдельно под ней
    if (raw[0]!.y < raw[raw.length - 1]!.y) raw.reverse()
    const pts = smooth([new THREE.Vector3(box.cx, box.top * 0.24, box.cz), ...raw])
    return [keep(taperedTube(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 0.045, 0.016))]
  })
  // Самая нижняя точка каналов — докуда «течёт» пломба в рассказе
  const apexY = Math.min(0, ...canalGeos.map((g) => { g.computeBoundingBox(); return g.boundingBox!.min.y }))
  const pulpSet = (mat: THREE.Material): THREE.Mesh[] => {
    const chamber = new THREE.Mesh(chamberGeo, mat)
    chamber.scale.set(box.hw * 0.5, box.top * 0.15, box.hd * 0.45)
    chamber.position.set(box.cx, box.top * 0.24, box.cz)
    const out = [chamber, ...canalGeos.map((g) => new THREE.Mesh(g, mat))]
    for (const m of out) { m.renderOrder = 2; root.add(m) }
    return out
  }
  let pulpMat: THREE.MeshStandardMaterial | null = null
  let livePulp: THREE.MeshStandardMaterial | null = null
  if (!missing && !implant) {
    const color = endo === 'NONE' ? COLORS.pulp : COLORS.endo
    pulpMat = endo === 'PULP_REMOVED' ? solid(COLORS.endo, 0.35, 0.25) : solid(color, endo === 'CANALS_FILLED' ? 0.95 : 0.7, endo === 'CANALS_FILLED' ? 0.8 : 0.5)
    pulpSet(pulpMat)
    // Рассказ: до лечения каналов внутри был живой (потом воспалённый) нерв
    if (endo !== 'NONE') {
      livePulp = solid(COLORS.pulp, 0.7, 0.5)
      livePulp.visible = false
      pulpSet(livePulp)
    }
  }

  // Пятна на поверхностях: кариес — поменьше, пломба/лечение — шире
  const spotColor = state === 'CARIES' ? COLORS.caries : state === 'FILLING' ? COLORS.filling : state === 'TREATING' ? COLORS.treating : null
  const surfaces = look.surfaces?.length ? look.surfaces : (['O'] as const)
  const spotMesh = (color: string, caries: boolean) => {
    const g = keep(spots(tooth, surfaces.map((x) => spotCentre(x, box)), Math.max(box.hw, box.hd) * (caries ? 0.8 : 0.9), color))
    const mat = own(new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, depthWrite: false, roughness: 0.4, emissive: color, emissiveIntensity: caries ? 0.3 : 0.45,
      polygonOffset: true, polygonOffsetFactor: -2,
    }))
    const m = new THREE.Mesh(g, mat)
    m.renderOrder = 6
    root.add(m)
    return mat
  }
  const spotMat = spotColor ? spotMesh(spotColor, state === 'CARIES') : null
  // Рассказ о пломбе начинается с кариеса на тех же поверхностях
  // и в рассказе плана «кариес → коронка» (2026-12-17): кариес под будущей коронкой
  const oldCaries = state === 'FILLING' || (state === 'CROWN' && look.surfaces?.length) ? spotMesh(COLORS.caries, true) : null
  if (oldCaries) oldCaries.visible = false

  let capMat: THREE.MeshStandardMaterial | null = null
  let capMesh: THREE.Mesh | null = null
  let screw: THREE.Mesh | null = null
  // Коронка (и коронка на импланте): та же коронка зуба, чуть больше, «керамика»
  if (state === 'CROWN' || implant) {
    const whole = keep(realToothGeometry(model.fdi, meshes)!)
    const cap = keep(cropCrown(whole, model.fdi, -0.02))
    cap.applyMatrix4(toLocal)
    cap.translate(-box.cx, 0, -box.cz)
    cap.scale(1.06, 1.04, 1.06)
    cap.translate(box.cx, 0, box.cz)
    cap.computeVertexNormals()
    capMat = solid(COLORS.crown, implant ? 0.95 : 0.6, 0.3)
    capMat.side = THREE.DoubleSide
    capMat.depthWrite = implant
    capMesh = new THREE.Mesh(cap, capMat)
    capMesh.renderOrder = 7
    root.add(capMesh)
  }
  if (implant) {
    screw = new THREE.Mesh(keep(implantBody(t.rootLen * 0.85, Math.min(box.hw, box.hd) * 0.42)), own(new THREE.MeshStandardMaterial({
      color: COLORS.implant, metalness: 0.85, roughness: 0.28, emissive: '#334455', emissiveIntensity: 0.4,
    })))
    screw.position.set(box.cx, 0, box.cz)
    root.add(screw)
    // Контур «бывшего» корня — еле видно, чтобы было понятно, где стоял зуб
    const ghost = new THREE.Mesh(tooth, own(new THREE.MeshBasicMaterial({ color: '#6f86c8', transparent: true, opacity: 0.06, depthWrite: false })))
    root.add(ghost)
  }

  // Верхний зуб — коронкой вниз, как во рту
  if (isUpperQ(number)) root.rotation.z = Math.PI
  root.scale.setScalar(model.scale)

  const scene = new THREE.Scene()
  scene.add(pivot)
  scene.add(new THREE.AmbientLight('#ffffff', 0.9))
  const key = new THREE.DirectionalLight('#ffffff', 1.6)
  key.position.set(2, 4, 5)
  scene.add(key)
  const rim = new THREE.DirectionalLight('#7f8cff', 1.4)
  rim.position.set(-3, -1, -4)
  scene.add(rim)

  // Кадр: зуб целиком по сфере вокруг него
  const bounds = new THREE.Box3().setFromObject(root)
  const centre = bounds.getCenter(new THREE.Vector3())
  root.position.sub(centre)
  const radius = bounds.getSize(new THREE.Vector3()).length() / 2
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100)
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(15)) * 0.92
  camera.position.set(0, radius * 0.15, dist)
  camera.lookAt(0, 0, 0)

  // ---------- «Как лечили» ----------
  // Итог (как на карте) запоминаем: рассказ начинает «до лечения» и шаг за шагом возвращает к нему
  const finalOpacity = new Map<THREE.Material, number>(mats.map((m) => [m, m.opacity]))
  const fade = (m: THREE.Material | null, p: number) => {
    if (!m) return
    m.opacity = (finalOpacity.get(m) ?? 1) * p
    m.visible = p > 0.001
  }
  // Пломба каналов «течёт» сверху вниз: плоскость отсечения в осях зуба, в мир — каждый кадр (зуб вращается)
  const fillPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)
  const worldPlane = new THREE.Plane()
  let fillLevel = -1e6
  const capY = capMesh?.position.y ?? 0
  const lift = box.top * 1.4
  const before = () => {
    fade(spotMat, 0); fade(oldCaries, 0); fade(livePulp, 0)
    if (endo !== 'NONE') fade(pulpMat, 0)
    if (state === 'CROWN' || implant) fade(capMat, 0)
    if (screw) screw.visible = false
    fillLevel = -1e6
    glass.emissiveIntensity = 0.35
  }
  const ease = (p: number) => 1 - (1 - p) ** 3
  // «Удалим зуб» (план): зуб сначала на месте, потом гаснет до контура — у отсутствующего и у импланта
  const TOOTH_GLASS = new THREE.Color('#dfe8ff'), GONE_GLASS = new THREE.Color(missing ? '#8090a8' : '#dfe8ff')
  const extract = (p: number) => {
    const k = ease(p)
    if (!missing && !implant) return
    glass.opacity = 0.34 + ((missing ? 0.1 : 0) - 0.34) * k
    glass.visible = glass.opacity > 0.001
    glass.color.copy(TOOTH_GLASS).lerp(GONE_GLASS, k)
  }
  const after = () => {
    for (const [m, o] of finalOpacity) { m.opacity = o; m.visible = true }
    if (oldCaries) oldCaries.visible = false
    if (livePulp) livePulp.visible = false
    if (capMesh) capMesh.position.y = capY
    if (screw) { screw.visible = true; screw.position.y = 0; screw.rotation.y = 0 }
    extract(1)
    fillLevel = -1e6
    glass.emissiveIntensity = 0.35
  }
  const show: Partial<Record<StoryStep, (p: number, time: number) => void>> = {
    caries: (p) => fade(oldCaries, ease(p)),
    clean: (p) => fade(oldCaries, 1 - ease(p)),
    pulpitis: (p, time) => {
      fade(livePulp, 1)
      // Воспаление: нерв краснеет и «пульсирует»
      if (livePulp) {
        livePulp.color.set(COLORS.pulp).lerp(new THREE.Color('#ff3b4e'), ease(p))
        livePulp.emissive.copy(livePulp.color)
        livePulp.emissiveIntensity = 0.5 + 0.35 * ease(p) * (0.5 + 0.5 * Math.sin(time * 6))
      }
    },
    nerve: (p) => { fade(livePulp, 1 - ease(p)); if (endo === 'PULP_REMOVED') fade(pulpMat, ease(p)) },
    canals: (p) => {
      fade(pulpMat, 1)
      fillLevel = box.top * 0.45 + (apexY - 0.05 - box.top * 0.45) * ease(p)
    },
    fill: (p) => fade(spotMat, ease(p)),
    prep: (p, time) => { glass.emissiveIntensity = 0.35 + 0.4 * Math.sin(Math.PI * p) * (0.6 + 0.4 * Math.sin(time * 5)) },
    crown: (p) => { fade(capMat, ease(p)); if (capMesh) capMesh.position.y = capY + lift * (1 - ease(p)) },
    extract,
    implant: (p) => {
      if (!screw) return
      screw.visible = true
      screw.position.y = t.rootLen * 0.9 * (1 - ease(p))
      screw.rotation.y = -(1 - ease(p)) * Math.PI * 6
    },
    implantCrown: (p) => { fade(capMat, ease(p)); if (capMesh) capMesh.position.y = capY + lift * (1 - ease(p)) },
  }
  const RISE = 1400, HOLD = 2100
  let story: { steps: readonly StoryStep[]; start: number; at: number; onStep: (i: number) => void; onEnd: () => void } | null = null
  const tick = (now: number) => {
    if (!story) return
    const el = now - story.start
    const i = Math.floor(el / (RISE + HOLD))
    if (i >= story.steps.length) { const end = story.onEnd; story = null; after(); end(); return }
    if (i !== story.at) {
      // Шаг пропущен (вкладка спала) — довести прошлые до конца
      for (let k = Math.max(0, story.at); k < i; k++) show[story.steps[k]!]?.(1, now / 1000)
      story.at = i
      story.onStep(i)
    }
    const p = still ? 1 : Math.min(1, (el - i * (RISE + HOLD)) / RISE)
    show[story.steps[i]!]?.(p, now / 1000)
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.localClippingEnabled = true
  if (pulpMat) pulpMat.clippingPlanes = [worldPlane]
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const still = opts.still ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // Сверху на нижний зуб, снизу на верхний: жевательная поверхность к зрителю
  let yaw = -0.5, pitch = isUpperQ(number) ? -0.32 : 0.32, lastDrag = -Infinity, raf = 0, last = performance.now()
  let dead = false
  const frame = (now: number) => {
    if (dead) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    // Само вращается, пока не трогают (3 с после касания — ждёт)
    if (!still && now - lastDrag > 3000) yaw += dt * 0.35
    pivot.rotation.set(pitch, yaw, 0)
    tick(now)
    pivot.updateMatrixWorld(true)
    fillPlane.constant = -fillLevel
    worldPlane.copy(fillPlane).applyMatrix4(root.matrixWorld)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    drag(dx, dy) {
      lastDrag = performance.now()
      yaw += dx * 0.01
      pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * 0.01))
    },
    play(steps, onStep, onEnd) {
      before()
      // Подготовка к первому шагу: всё, что «до» него, уже на месте (например, живой нерв до воспаления)
      if (steps.includes('pulpitis') && !steps.includes('caries')) fade(livePulp, 1)
      if (steps.includes('caries') && endo !== 'NONE') fade(livePulp, 1)
      if (steps.includes('extract')) extract(0)
      story = { steps, start: performance.now(), at: -1, onStep, onEnd }
    },
    stop() {
      if (!story) return
      story = null
      after()
    },
    resize(width, height) {
      if (width <= 0 || height <= 0) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      // Узкий экран: отодвинуть камеру, чтобы зуб влез по ширине
      const fit = camera.aspect < 1 ? 1 / camera.aspect : 1
      camera.position.set(0, radius * 0.15, dist * Math.max(1, fit * 0.8))
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
    },
    dispose() {
      dead = true
      cancelAnimationFrame(raf)
      for (const g of new Set(geos)) g.dispose()
      for (const m of mats) m.dispose()
      // Без forceContextLoss: canvas тот же, следующая сцена (другое состояние зуба, двойной эффект React в dev)
      // берёт с него тот же WebGL-контекст — «потеря» убила бы и её. Контекст уйдёт вместе с canvas.
      renderer.dispose()
    },
  }
}
