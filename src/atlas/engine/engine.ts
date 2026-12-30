import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import type { AtlasMode, AtlasView, PartId, WisdomPosition } from '../content'
import { ALL_FDI, isUpper } from '../fdi'
import type { BiteType } from '../geometry/bite'
import { watchVisible } from '../../lib/visibleLoop'
import { loadEvenJaw } from '../../jaw3d/scene/evenModel'
import { loadRealJaw, realToothTip } from '../geometry/realJaw'
import { CUT_X, type ToothGroup } from '../geometry/toothModel'
import type { MeshData } from '../geometry/mesher'
import type { GeometryRequest, GeometryResponse } from '../geometry/worker'
import type { ArchId } from '../geometry/archModel'
import { setPatientCrowding, type OrthoView, type ToothPose } from '../geometry/orthoModel'
import { createArchScene, type ArchScene } from './archScene'
import { createMovementScene, type MovementScene } from './movementScene'
import { createRealBracesScene, type RealBracesScene } from './realBracesScene'
import { createRealJawScene, type JawPaint, type RealJawScene } from './realJawScene'
import { createRealWisdomScene, type RealWisdomScene } from './realWisdomScene'
import { createMaterials, type Materials } from './materials'
import { clampMove, lookAround } from './moveLimits'
import { createPost } from './post'
import { createToothScene, TIMELINE } from './toothScene'

/** Точка метки на экране (в CSS-пикселях холста) и видна ли она с этой стороны. */
export interface ScreenPoint {
  x: number
  y: number
  visible: boolean
}

export interface EngineCallbacks {
  /** Каждый кадр: где метки и какой шаг ролика. Обновлять DOM напрямую, без setState. */
  onFrame(points: ScreenPoint[], step: number): void
  onLoading(loading: boolean): void
  onPickTooth(fdi: number): void
  onPickPart(part: PartId): void
  onError(message: string): void
}

/** Управление 3D-сценой из React. */
export interface OrthoEditHandlers {
  onSelect(fdi: number | null): void
  onChange(poses: Record<number, ToothPose>): void
}

export interface AtlasEngine {
  setView(view: AtlasView): void
  setMode(mode: AtlasMode): void
  setCariesStage(stage: number): void
  setPart(part: PartId | null): void
  setTooth(fdi: number | null): void
  setWisdom(pos: WisdomPosition): void
  setRoots(show: boolean): void
  /** Вид прикуса на «Челюсти» (переход плавный). */
  setBite(bite: BiteType): void
  /** Сомкнуть (true) или раскрыть челюсти — плавно; без анимаций в системе — сразу. */
  setClosed(closed: boolean): void
  /** Точки меток (координаты модели). */
  setAnchors(points: readonly (readonly [number, number, number])[]): void
  /** «Импланты»: сценарий (All-on-4 снизу…) — ролик с первого шага. */
  setArch(id: ArchId): void
  /** «Брекеты»: брекеты, элайнеры или «как двигается зуб» — ролик с первого шага. */
  setOrtho(id: OrthoView): void
  /** Кабинет пациента: брекеты на доле лечения a (0 — до, 1 — после); null — обычный ролик. */
  setOrthoFixed(a: number | null): void
  /**
   * Правка зубов руками (CRM, «Ход лечения»): зуб берут мышью или пальцем и двигают по экрану (в плоскости вида), `onChange` —
   * после отпускания, с положениями всех зубов; пустое место — вращение камеры как обычно. null — выключить. Только настоящая анатомия.
   */
  setOrthoEdit(edit: OrthoEditHandlers | null): void
  /** Положения зубов для правки (исходное положение врача) — сцена перерисовывается сразу. */
  setOrthoPoses(poses: Partial<Record<number, ToothPose>>): void
  /** Выбрать зуб (подсветка) или снять выбор. */
  selectOrthoTooth(fdi: number | null): void
  /** Повернуть выбранный зуб вокруг своей оси на deg градусов (кнопки ↺ ↻). */
  rotateOrthoTooth(deg: number): void
  /** Цвет резиночек на замочках: верхняя и нижняя челюсть; null — резиночек нет. */
  setOrthoLigatures(upper: string | null, lower: string | null): void
  /** Шаг ролика (кнопки «назад/дальше»): сыграть только его и ждать. */
  stepTo(step: number): void
  /** «Импланты», только кадры слайдов (tools/learn-art): насквозь жёстко; в атласе — сам по шагам. */
  setXray(on: boolean | null): void
  replay(): void
  resetView(): void
  /** «Двигать»: левая кнопка и один палец двигают модель, а не крутят */
  setMoving(on: boolean): void
  /**
   * Камера точно в позу, без подгонки под панели — для кадров слайдов (tools/learn-art). В CRM не вызывается:
   * там камеру ставит вид и пациент пальцем.
   */
  setCameraPose(pos: readonly [number, number, number], target: readonly [number, number, number], fov?: number): void
  /**
   * Своя сцена вместо зуба и челюстей — те же свет, материалы, тени и камера (кадры презентаций,
   * tools/learn-art). null — обратно к виду атласа. В CRM не вызывается.
   */
  setCustom(make: ((m: Materials) => CustomScene) | null): void
  /**
   * «3D-карта пациента» (medical/Jaw3d.tsx): зубы «Челюсти» цветом по зубной карте (номер FDI → покраска); null — белые.
   * Только на настоящей анатомии; на схеме челюсть остаётся белой.
   */
  setChart(chart: ReadonlyMap<number, JawPaint> | null): void
  /** Откуда смотреть на «Челюсть» и какую показать (заказ лаборатории); null — обычный вид. Только настоящая анатомия. */
  setJawLook(look: JawLook | null): void
  /** Остановить или продолжить отрисовку (витрина на сайте: блок ушёл с экрана — не тратим батарею). */
  setRunning(on: boolean): void
  /** Витрина на сайте: медленное вращение модели (кнопка «▶ Автопоказ» снова включает его после касания). */
  setAutoRotate?(on: boolean): void
  dispose(): void
}

/** Ракурс челюсти: спереди, сбоку (left — слева на экране стоит лицо, видны зубы 1-й и 4-й четвертей) или на жевательную поверхность. */
export interface JawLook {
  from: 'front' | 'left' | 'right' | 'top'
  jaw: 'upper' | 'lower' | 'both'
}

/** Своя сцена для setCustom: корень, кадр анимации (t — секунды с replay) и высота «пола» под тенью. */
export interface CustomScene {
  root: THREE.Object3D
  update(t: number): void
  floorY?: number
  dispose(): void
}

/**
 * Камера по видам: ракурс (откуда смотрим — pos, куда — target), насколько можно отодвинуть (max) и
 * `radius` — насколько можно сдвинуть модель пальцами (единицы сцены). Расстояние «вид целиком» считает
 * fitView по bounding box модели с метками; pos и target — до загрузки модели и для направления взгляда.
 */
const CAMERAS: Record<AtlasView, { pos: [number, number, number]; target: [number, number, number]; max: number; radius: number }> = {
  tooth: { pos: [2.75, 1.1, 5.0], target: [0.1, -0.68, 0], max: 11, radius: 1.45 },
  jaw: { pos: [0, 3.2, 12.4], target: [0, -0.1, -2.4], max: 18, radius: 3.7 },
  // Камера — прямо напротив центра кости (x = 0,5): раньше стояла правее, и сцена уезжала влево
  wisdom: { pos: [0.5, 0.6, 9.4], target: [0.5, -1.0, 0], max: 14, radius: 2.35 },
  // Направление взгляда «Имплантов» и «Брекетов» задаёт сцена (viewDir): снизу смотрим на нижнюю, на верхнюю — снизу
  arch: { pos: [0, 6.5, 10.4], target: [0, -1.2, -2.6], max: 20, radius: 3.7 },
  braces: { pos: [0, 1.2, 11.4], target: [0, 0, -1.2], max: 16, radius: 3.2 },
}
/**
 * Ближе стартового вида — только на 15%: прокрутка тачпадом на ноутбуке — это зум, и модель раньше
 * разрасталась так, что вылезала за кадр (minDistance был ~0,4 от стартового). Стартовый вид и так
 * занимает почти всю высоту: при 0,75 коронка и низ кости уже обрезались (проверено скриншотами).
 */
const MIN_ZOOM = 0.85
/** Насколько стартовая камера дальше точки, куда смотрит. */
const startDistance = (c: (typeof CAMERAS)[AtlasView]) => Math.hypot(c.pos[0] - c.target[0], c.pos[1] - c.target[1], c.pos[2] - c.target[2])

/** Вершины всех зубов челюсти — точки меток для подгонки камеры. */
const JAW_TIPS = ALL_FDI.map(realToothTip)

/** Меш сцены «зуб» → часть атласа (нажали на ткань — открыли её описание). */
const MESH_PART: Record<string, PartId> = {
  enamel: 'enamel', enamelAccess: 'enamel', enamelPrep: 'enamel', dentin: 'dentin', dentinAccess: 'dentin', dentinPrep: 'dentin',
  dentinStump: 'stump', pulp: 'pulp', cementum: 'cementum', pdl: 'pdl', cortical: 'bone', spongy: 'bone', implantCortical: 'bone',
  implantSpongy: 'bone', gum: 'gum', implantGum: 'gum', caries0: 'caries', caries1: 'caries', caries2: 'caries', caries3: 'caries',
  gutta: 'gutta', filling: 'filling', crownCap: 'crown', implantCrown: 'crown',
}

/** Настройки холста. Кадры для презентаций (tools/learn-art): прозрачный фон и обработка всегда (там нет «медленно»). */
export interface EngineOptions {
  /** Студийная обработка: true — всегда, false — никогда; по умолчанию — если устройство не слабое. */
  studio?: boolean
  /** Витрина на сайте: модель медленно вращается сама (до первого касания), без приближения и сдвига — колесо мыши листает страницу. */
  showcase?: boolean
  /** С какого вида начать (по умолчанию — зуб в разрезе). 3D-карта пациента начинает сразу с челюсти: зуб не строим зря. */
  view?: AtlasView
}

export function createAtlasEngine(canvas: HTMLCanvasElement, cb: EngineCallbacks, opts: EngineOptions = {}): AtlasEngine {
  // «Насквозь» на «Имплантах» — сам по шагам; true/false — только кадры слайдов (tools/learn-art)
  let xrayForced: boolean | null = null
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  // Больше 2 — лишняя работа видеокарте без видимой разницы (4K-телевизор и так чёткий).
  // Слабое устройство (мало ядер или памяти) — сразу 1,5: на телефоне разница почти не видна
  // С «студийной» обработкой кадра (AO, свечение, MSAA) каждый пиксель дороже в разы — потолок ниже
  const studioOn = opts.studio ?? (!weakDevice() && !touchScreen())
  let pixelRatio = Math.min(window.devicePixelRatio || 1, weakDevice() || studioOn ? 1.5 : 2)
  renderer.setPixelRatio(pixelRatio)
  renderer.shadowMap.enabled = true
  // VSM — мягкие края теней (у PCF на десне были «ступеньки»)
  renderer.shadowMap.type = THREE.VSMShadowMap
  // Тени пересчитываем, только когда что-то движется (ролик, смена режима): в покое — экономия видеокарты
  renderer.shadowMap.autoUpdate = false
  // Нейтральная тональная кривая (Khronos PBR Neutral): цвета тканей как заданы, без «киношного»
  // пересвета ACES — у него белая эмаль выгорала в пластик, а розовая десна уходила в оранжевый
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04).texture
  scene.environment = env
  scene.environmentIntensity = 0.6

  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  // Двигает модель не OrbitControls, а moveBy ниже: два пальца на телефоне (вместе со щипком), правая кнопка или
  // Shift+мышь на компьютере, кнопка «Двигать» — одним пальцем и левой кнопкой. «Вернуть вид» ставит на место
  controls.enablePan = false
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
  controls.autoRotate = false
  controls.rotateSpeed = 0.7
  // Колесо и тачпад приближают плавнее (по умолчанию 1 — один жест тачпада и модель во весь экран)
  controls.zoomSpeed = 0.4
  if (opts.showcase) {
    // «Уменьшить движение» в системе — модель стоит, пока посетитель не включит автопоказ сам
    controls.autoRotate = !reducedMotion()
    controls.autoRotateSpeed = 1.1
    controls.enableZoom = false
    // Посетитель взял модель сам — больше не крутим за него
    controls.addEventListener('start', () => { controls.autoRotate = false })
  }

  // Свет как на фото в клинике: мягкий ключевой сверху-спереди с тенями, заполняющий с другой стороны
  // (тени не чёрные), контровой сзади. Снизу — тёплый отсвет, как от светлого стола: на светлом фоне тёмный низ модели
  // выглядел грязным (2026-12-30; тот же приём, что в jaw3d/scene/scene.ts)
  const key = new THREE.DirectionalLight('#fff6ec', 2.1)
  key.position.set(3.5, 6, 5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = key.shadow.camera.bottom = -4
  key.shadow.camera.right = key.shadow.camera.top = 4
  key.shadow.camera.near = 1
  key.shadow.camera.far = 25
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.shadow.radius = 6
  key.shadow.blurSamples = 8
  const fill = new THREE.DirectionalLight('#fff1e6', 0.55)
  fill.position.set(-4.5, 1.5, 4)
  const rim = new THREE.DirectionalLight('#dcebff', 0.9)
  rim.position.set(-5, 3, -4)
  const hemi = new THREE.HemisphereLight('#ffffff', '#d9c7b8', 0.6)
  scene.add(key, fill, rim, hemi)
  // Тень на «полу» — лёгкая: сверху под углом она расползалась тёмным пятном на пол-экрана (2026-12-18)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.18 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  // Студийная обработка кадра (объём в щелях, блеск бликов) — post.ts; на слабом устройстве — обычный рендер
  const post = createPost(renderer, scene, camera, { enabled: studioOn })

  const materials = createMaterials()

  // Сетки — в Web Worker; ответы ждём по имени группы
  const worker = new Worker(new URL('../geometry/worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<string, ((r: GeometryResponse) => void)[]>()
  worker.onmessage = (e: MessageEvent<GeometryResponse>) => {
    const list = waiting.get(e.data.group) ?? []
    waiting.delete(e.data.group)
    for (const resolve of list) resolve(e.data)
  }
  worker.onerror = (e) => cb.onError(e.message || 'Не удалось построить модель')
  let disposed = false
  const load = (group: ToothGroup | 'jaw') =>
    new Promise<Map<string, THREE.BufferGeometry>>((resolve, reject) => {
      const list = waiting.get(group) ?? []
      if (!list.length) worker.postMessage({ group } satisfies GeometryRequest)
      list.push((r) => {
        if ('error' in r) return reject(new Error(r.error))
        resolve(new Map(r.meshes.map(([name, mesh]) => [name, toGeometry(mesh)])))
      })
      waiting.set(group, list)
    })

  const tooth = createToothScene(materials, load)
  scene.add(tooth.root)
  let jaw: RealJawScene | null = null
  let wisdom: RealWisdomScene | null = null
  let arch: ArchScene | null = null
  let braces: RealBracesScene | null = null
  /** «Брекеты → Как двигается зуб»: один зуб в кости (всегда настоящая анатомия). */
  let movement: MovementScene | null = null
  let archId: ArchId = 'all4-lower'
  let orthoId: OrthoView = 'braces'
  let orthoFixed: number | null = null
  let orthoLig: [string | null, string | null] = [null, null]
  /** Сцена вида «Брекеты» сейчас: ролик брекетов/элайнеров или «как двигается зуб». */
  const ortho = () => (orthoId === 'movement' ? movement : braces)
  let jawShapes: Promise<Map<string, THREE.BufferGeometry>> | null = null
  const jawGeometry: THREE.BufferGeometry[] = []
  const shapes = () => (jawShapes ??= load('jaw').then((g) => { jawGeometry.push(...g.values()); return g }))

  let view: AtlasView = 'tooth'
  let mode: AtlasMode = 'healthy'
  let tooth_fdi: number | null = null
  let wisdomPos: WisdomPosition = 'vertical'
  let roots = false
  let bite: BiteType = 'normal'
  let closed = false
  let anchors: readonly (readonly [number, number, number])[] = []
  let custom: CustomScene | null = null
  let chart: ReadonlyMap<number, JawPaint> | null = null
  let jawLook: JawLook | null = null
  let customStart = 0
  const t0 = performance.now()
  const now = () => (performance.now() - t0) / 1000
  /** До какого времени сцена «в движении» — пересчитывать тени каждый кадр. */
  let busyUntil = 0
  const busy = (seconds: number) => { busyUntil = Math.max(busyUntil, now() + seconds) }

  const run = (p: Promise<unknown>) => p.catch((e: unknown) => { if (!disposed) cb.onError(e instanceof Error ? e.message : String(e)) })

  /**
   * Сколько ширины холста закрывают легенда (слева) и описание (справа) — они поверх холста. Центр кадра
   * сдвигаем в свободную часть между ними (2026-12-16, владелец: «столько пространства и маленькая челюсть
   * посередине»): модель вписывается во всю свободную ширину, а не в полосу между двумя одинаковыми полями.
   * На телефоне легенды нет, а описание внизу — 0.
   */
  function sideCovers(): { left: number; right: number } {
    const stage = canvas.parentElement
    const out = { left: 0, right: 0 }
    if (!stage) return out
    const s = stage.getBoundingClientRect()
    for (const el of stage.querySelectorAll<HTMLElement>('.atlas-legend, .atlas-info')) {
      const r = el.getBoundingClientRect()
      if (!r.width || r.top > s.top + s.height / 2) continue
      if (r.left - s.left < s.width / 2) out.left = Math.max(out.left, r.right - s.left)
      else out.right = Math.max(out.right, s.right - r.left)
    }
    return out
  }

  /**
   * Сколько пикселей снизу кадра закрывает панель описания (на телефоне она лежит поверх холста внизу).
   * Центр картинки сдвигаем вверх на половину — модель стоит посередине видимой части, а не под панелью.
   */
  function bottomCover(): number {
    const stage = canvas.parentElement
    if (!stage) return 0
    const s = stage.getBoundingClientRect()
    let cover = 0
    for (const el of stage.querySelectorAll<HTMLElement>('.atlas-info, .atlas-legend')) {
      const r = el.getBoundingClientRect()
      if (!r.width || r.top < s.top + s.height / 2) continue
      cover = Math.max(cover, s.bottom - r.top)
    }
    // Сайт: челюсть высокая — её низ закрывала подпись поверх кадра (на телефоне подпись под кадром — не мешает)
    const caption = opts.showcase && view === 'jaw' ? stage.parentElement?.querySelector('.vis-3d-caption')?.getBoundingClientRect() : null
    if (caption?.height) cover = Math.max(cover, s.bottom - caption.top)
    return Math.min(cover, s.height * 0.5)
  }

  /** Куда человек подвинул модель, px экрана (moveBy). */
  let move = { x: 0, y: 0 }
  function applyShift(w: number, h: number) {
    const side = sideCovers()
    const shift = Math.round(bottomCover() / 2 - move.y)
    const shiftX = Math.round((side.right - side.left) / 2 - move.x)
    if (shift !== 0 || shiftX !== 0) camera.setViewOffset(w, h, shiftX, shift, w, h)
    else camera.clearViewOffset()
  }

  /** Куда смотрит камера «вида целиком»: центр модели с метками (считает fitView), до него — из CAMERAS. */
  const home = new THREE.Vector3()

  /** Насколько камера может отойти от центра модели вдоль неё: только приблизив и не дальше радиуса модели. */
  function clampPan() {
    if (custom || fly || !fitted) return
    const away = controls.target.clone().sub(home)
    const limit = CAMERAS[view].radius * 1.1 * lookAround(fitted / camera.position.distanceTo(controls.target))
    if (away.length() <= limit) return
    const back = away.clone().setLength(away.length() - limit)
    controls.target.sub(back)
    camera.position.sub(back)
  }
  /** Модель на экране — в свободной части холста (moveLimits.ts); покрутили или отдалили — проверяем заново. */
  function clampOnScreen() {
    if (custom || !width || !height || (!move.x && !move.y)) return
    const at = new THREE.Vector3()
    camera.updateMatrixWorld()
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
    for (const p of modelPoints(view)) {
      at.copy(p).project(camera)
      const x = (at.x * 0.5 + 0.5) * width - move.x, y = (-at.y * 0.5 + 0.5) * height - move.y
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y)
    }
    if (b.x0 > b.x1) return
    const side = sideCovers()
    move = clampMove(move, b, { x0: side.left, x1: width - side.right, y0: 0, y1: height - bottomCover() })
    applyShift(width, height)
  }
  controls.addEventListener('change', () => { clampPan(); clampOnScreen() })

  /**
   * Подвинуть модель на dx, dy пикселей. Приблизили — камера идёт вдоль модели (рассматривают соседний зуб), остаток
   * и весь сдвиг «вида целиком» — на самом экране: тогда модель крутится на новом месте, а не улетает по дуге.
   */
  function moveBy(dx: number, dy: number) {
    if (custom || !height) return
    fly = null
    userMoved = true
    const perPx = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(controls.target) / height
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    const before = controls.target.clone()
    const step = right.clone().multiplyScalar(-dx * perPx).addScaledVector(up, dy * perPx)
    controls.target.add(step)
    camera.position.add(step)
    clampPan()
    const done = controls.target.clone().sub(before)
    move = { x: move.x + dx + done.dot(right) / perPx, y: move.y + dy - done.dot(up) / perPx }
    applyShift(width, height)
    clampOnScreen()
  }
  /** Пользователь крутил или приближал модель: смена состояния и поворот экрана его вид не сбрасывают. */
  let userMoved = false
  controls.addEventListener('start', () => { userMoved = true })

  /**
   * Точки, которые должны влезть в кадр: углы коробок (bounding box) видимых сеток модели — каждой своя,
   * а не одна общая (у общей угол «коронка по высоте × кость по ширине» висит в воздухе и уменьшает модель).
   * У разреза берём сетки тканей без их собственного сдвига: коронка, абатмент «въезжают» сверху в ролике,
   * и камера не должна отъезжать под их стартовое положение.
   */
  const box = new THREE.Box3()
  function modelPoints(v: AtlasView): THREE.Vector3[] {
    const out: THREE.Vector3[] = []
    const add = (geo: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
      if (!geo.boundingBox) geo.computeBoundingBox()
      box.copy(geo.boundingBox!)
      if (box.isEmpty()) return
      for (let i = 0; i < 8; i++) {
        out.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(matrix))
      }
    }
    if (v === 'tooth') {
      tooth.root.updateMatrixWorld()
      for (const o of tooth.root.children) {
        const mesh = o as THREE.Mesh
        if (mesh.visible && mesh.isMesh && MESH_PART[mesh.name]) add(mesh.geometry, tooth.root.matrixWorld)
      }
      return out
    }
    const root = v === 'jaw' ? jaw?.root : v === 'wisdom' ? wisdom?.root : v === 'arch' ? arch?.root : ortho()?.root
    if (!root) return out
    root.updateMatrixWorld()
    root.traverseVisible((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && !mesh.userData.noFit) add(mesh.geometry, mesh.matrixWorld) })
    return out
  }

  /** Отступ от края кадра, px: до модели и до центра метки (кружок 34 px + зазор; «кость», «десна» — шире). */
  const EDGE = 12
  const LABEL_Y = 26
  const LABEL_X = 40

  /**
   * «Вид целиком» по bounding box: направление камеры — из CAMERAS (ракурс как задуман), центр — середина
   * модели с метками, расстояние — наименьшее, при котором каждая точка (углы коробки и метки) проецируется
   * внутрь кадра с отступом. Для точки на глубине z (к камере) и смещении x вбок условие
   * |x| ≤ (d − z)·tg(fov/2)·aspect·доля, отсюда d ≥ z + |x| / (tg·aspect·доля); по высоте — так же без aspect.
   * Доля — сколько кадра свободно: на компьютере края закрывают легенда и описание, на телефоне ничего.
   * Нет модели (ещё грузится) — стартовое расстояние из CAMERAS.
   */
  const basis = { x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() }
  function fitView(v: AtlasView, front = false): { target: THREE.Vector3; dir: THREE.Vector3; distance: number } {
    const c = CAMERAS[v]
    const dir = new THREE.Vector3(...c.pos).sub(new THREE.Vector3(...c.target)).normalize()
    // Дистальный и мезиальный прикус видно сбоку: челюсть — вполоборота
    // С костью и нервом — тоже вполоборота (слева у пациента): канал под молярами спереди закрывают зубы
    const yaw = v === 'jaw' && !front ? (SIDE_BITES.includes(bite) ? SIDE_YAW : roots ? ROOTS_YAW : 0) : 0
    if (yaw) dir.applyAxisAngle(UP, yaw)
    if (v === 'jaw' && jawLook) dir.copy(JAW_LOOK_DIR[jawLook.from]).setY(JAW_LOOK_DIR[jawLook.from].y * (jawLook.jaw === 'upper' ? -1 : 1))
    if (v === 'arch' && arch) dir.copy(arch.viewDir())
    const o = ortho()
    if (v === 'braces' && o) dir.copy(o.viewDir())
    const fallback = { target: new THREE.Vector3(...c.target), dir, distance: startDistance(c) }
    // Челюсть — всегда по раскрытому положению: смыкание и вид прикуса камеру не двигают
    const model = custom ? [] : v === 'jaw' && jaw ? jaw.withFitPose(() => modelPoints(v)) : modelPoints(v)
    if (!model.length || !width || !height) return fallback
    basis.z.copy(dir)
    basis.x.crossVectors(camera.up, basis.z).normalize()
    basis.y.crossVectors(basis.z, basis.x)
    const pts = model.map((p) => ({ p, label: false }))
    // Челюсть: метка — у выбранного зуба; берём вершины всех зубов, чтобы выбор зуба не двигал камеру
    const tips = JAW_TIPS.filter((_, i) => !jawLook || jawLook.jaw === 'both' || isUpper(ALL_FDI[i]!) === (jawLook.jaw === 'upper'))
    for (const a of v === 'jaw' ? tips : anchors) pts.push({ p: new THREE.Vector3(...a), label: true })
    // Центр: середина размаха точек в плоскости экрана (метки сбоку тоже учтены)
    const center = box.setFromPoints(model).getCenter(new THREE.Vector3())
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const { p } of pts) {
      const q = p.clone().sub(center)
      const x = q.dot(basis.x), y = q.dot(basis.y)
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    }
    const target = center.clone().addScaledVector(basis.x, (x0 + x1) / 2).addScaledVector(basis.y, (y0 + y1) / 2)
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const side = sideCovers()
    const halfW = (width - side.left - side.right) / 2
    const halfH = (height - bottomCover()) / 2
    let d = 0
    for (const { p, label } of pts) {
      const q = p.clone().sub(target)
      const x = Math.abs(q.dot(basis.x)), y = Math.abs(q.dot(basis.y)), z = q.dot(basis.z)
      const fx = Math.max(halfW - (label ? LABEL_X : EDGE), width * 0.15) / (width / 2)
      const fy = Math.max(halfH - (label ? LABEL_Y : EDGE), height * 0.15) / (height / 2)
      d = Math.max(d, z + x / (tan * camera.aspect * fx), z + y / (tan * fy))
    }
    // Вполоборота ветви челюсти шире, и кадр «целиком» отъезжал: зубы мельчали от галочки «Корни, кость и нерв»
    // (владелец, 2026-12-16). Камера не дальше, чем спереди, — зубы того же размера, края ветвей могут уйти за кадр
    // На сайте — наоборот: челюсть должна быть в кадре целиком
    if (yaw && !opts.showcase) d = Math.min(d, fitView(v, true).distance)
    // Кадр считается по углам коробок — у челюсти они пустые, можно ближе
    if (yaw && opts.showcase) d *= 0.9
    return { target, dir, distance: Math.max(d, 0.5) }
  }

  /** Расстояние «вид целиком» для текущего вида; от него — пределы зума. */
  let fitted = 0
  function applyLimits(v: AtlasView, distance: number) {
    fitted = distance
    controls.minDistance = distance * MIN_ZOOM
    // Разрез: не дальше чем на треть от «вида целиком» — иначе зуб мельчал до пятнышка посреди экрана (2026-12-18)
    controls.maxDistance = v === 'tooth' ? distance * 1.35 : Math.max(CAMERAS[v].max, distance * 1.6)
    const orbit = ORBIT[v]
    controls.minPolarAngle = orbit?.polar[0] ?? 0
    controls.maxPolarAngle = orbit?.polar[1] ?? Math.PI
    controls.minAzimuthAngle = orbit?.azimuth[0] ?? -Infinity
    controls.maxAzimuthAngle = orbit?.azimuth[1] ?? Infinity
  }

  /** Плавный облёт камеры к новому «виду целиком» (смена прикуса); null — нет облёта. */
  let fly: { pos0: THREE.Vector3; pos1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; since: number } | null = null
  function flyTo(v: AtlasView) {
    const fit = fitView(v)
    const pos1 = fit.target.clone().addScaledVector(fit.dir, fit.distance)
    home.copy(fit.target)
    applyLimits(v, fit.distance)
    if (reducedMotion()) {
      fly = null
      controls.target.copy(fit.target)
      camera.position.copy(pos1)
      controls.update()
      return
    }
    fly = { pos0: camera.position.clone(), pos1, t0: controls.target.clone(), t1: fit.target, since: now() }
  }
  /** Облёт по дуге вокруг цели (а не по прямой сквозь модель); пользователь взялся за модель — облёт прекращён. */
  function flyStep(t: number) {
    if (!fly) return
    const k = Math.min(1, (t - fly.since) / 1.1)
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
    const target = fly.t0.clone().lerp(fly.t1, e)
    const a = fly.pos0.clone().sub(fly.t0), b = fly.pos1.clone().sub(fly.t1)
    const off = new THREE.Vector3().copy(a).normalize().lerp(b.clone().normalize(), e).normalize().multiplyScalar(a.length() + (b.length() - a.length()) * e)
    controls.target.copy(target)
    camera.position.copy(target).add(off)
    if (k >= 1) fly = null
  }
  controls.addEventListener('start', () => { fly = null })

  /** Камера — в «вид целиком» (смена вида, «Вернуть вид»). */
  function placeCamera(v: AtlasView) {
    fly = null
    if (move.x || move.y) {
      move = { x: 0, y: 0 }
      applyShift(width, height)
    }
    const fit = fitView(v)
    home.copy(fit.target)
    controls.target.copy(fit.target)
    camera.position.copy(fit.target).addScaledVector(fit.dir, fit.distance)
    applyLimits(v, fit.distance)
    userMoved = false
    floor.position.y = v === 'tooth' ? -2.37 : -3.0
    // У челюсти «пола» нет: тень под ней выглядела пятном
    floor.visible = v === 'tooth'
    controls.update()
  }

  /**
   * Модель, метки или размер кадра поменялись (другое состояние, догрузилась челюсть, поворот телефона):
   * вид не трогали — заново «вид целиком»; трогали — сохранить его ракурс и зум относительно нового «целиком».
   */
  function refit() {
    if (custom) return
    if (!userMoved) { placeCamera(view); return }
    const fit = fitView(view)
    if (fitted) {
      const offset = camera.position.clone().sub(controls.target)
      camera.position.copy(controls.target).add(offset.multiplyScalar(fit.distance / fitted))
    }
    home.copy(fit.target)
    applyLimits(view, fit.distance)
    controls.update()
  }

  async function showView(v: AtlasView) {
    view = v
    settle(2.5)
    const showRoots = () => {
      tooth.root.visible = view === 'tooth'
      if (jaw) jaw.root.visible = view === 'jaw'
      if (wisdom) wisdom.root.visible = view === 'wisdom'
      if (arch) arch.root.visible = view === 'arch'
      if (braces) braces.root.visible = view === 'braces' && orthoId !== 'movement'
      if (movement) movement.root.visible = view === 'braces' && orthoId === 'movement'
    }
    showRoots()
    placeCamera(v)
    if (v === 'tooth') {
      cb.onLoading(!tooth.ready)
      await tooth.setMode(mode, now())
      if (view === 'tooth') refit()
      busy((TIMELINE[mode]?.total ?? 0) + 0.5)
      cb.onLoading(false)
      // Остальные режимы — в фоне, чтобы переключение было мгновенным
      void run(tooth.prefetch())
      return
    }
    if ((v === 'jaw' && !jaw) || (v === 'wisdom' && !wisdom) || (v === 'arch' && !arch) || (v === 'braces' && !ortho())) {
      cb.onLoading(true)
      // Настоящие кости и зубы (jaw.glb); «Импланты» берут из модели кость, коронки протеза — из воркера
      const wantMovement = v === 'braces' && orthoId === 'movement'
      // Ровная челюсть с десной — «Челюсть» и «Брекеты»; витрине сайта нужна прозрачная кость, там только настоящая
      const wantEven = !opts.showcase && (v === 'jaw' || (v === 'braces' && !wantMovement))
      const [real, even] = await Promise.all([
        wantEven ? null : loadRealJaw(), wantEven ? loadEvenJaw() : null])
      const g = v === 'arch' ? await shapes() : null
      if (disposed) return
      if (v === 'jaw' && !jaw && (even || real)) {
        jaw = createRealJawScene(materials, (even ?? real)!, { clean: opts.showcase, even: Boolean(even) })
        jaw.setChart(chart)
        jaw.setJaws(jawLook?.jaw ?? 'both')
        jaw.select(tooth_fdi)
        jaw.setRoots(roots)
        jaw.setBite(bite, now(), false)
        jaw.setClosed(closed, now(), false)
        scene.add(jaw.root)
      }
      if (v === 'wisdom' && !wisdom && real) {
        wisdom = createRealWisdomScene(materials, real)
        wisdom.setPosition(wisdomPos, -10)
        scene.add(wisdom.root)
      }
      if (v === 'arch' && !arch && g) {
        arch = createArchScene(materials, g, real)
        arch.setPlan(archId, now())
        arch.setXray(xrayForced)
        scene.add(arch.root)
      }
      if (v === 'braces' && wantMovement && !movement && real) {
        movement = createMovementScene(materials, real)
        movement.replay(now())
        scene.add(movement.root)
      }
      if (v === 'braces' && !wantMovement && !braces && even) {
        braces = createRealBracesScene(even)
        if (orthoId !== 'movement') braces.setPlan(orthoId, now())
        braces.setFixed(orthoFixed)
        braces.setLigatures(orthoLig[0], orthoLig[1])
        scene.add(braces.root)
      }
      cb.onLoading(false)
    } else if (v === 'arch' && arch) arch.replay(now())
    else if (v === 'braces') ortho()?.replay(now())
    busy(v === 'arch' || v === 'braces' ? 30 : 1.2)
    showRoots()
    // Модель догрузилась — теперь её коробка известна
    if (view === v) refit()
  }

  // Размер холста — по родителю; ResizeObserver ловит и поворот планшета, и полноэкранный режим
  let width = 0
  let height = 0
  const resize = () => {
    const parent = canvas.parentElement
    const w = parent?.clientWidth || canvas.clientWidth || 1
    const h = parent?.clientHeight || canvas.clientHeight || 1
    renderer.setSize(w, h, false)
    post.setSize(w, h, pixelRatio)
    camera.aspect = w / h
    // На узком экране (телефон стоя) — отодвинуть камеру, чтобы модель влезла
    camera.fov = w / h < 0.9 ? 42 : 30
    applyShift(w, h)
    camera.updateProjectionMatrix()
    width = w
    height = h
    // Кадр стал уже (или шире), повернули телефон — модель с метками должна влезать
    if (fitted) refit()
  }
  const observer = new ResizeObserver(resize)
  // Описание появилось, пропало или поменяло высоту (другой режим, стадия) — пересчитать сдвиг модели вверх
  const watchPanels = () => {
    for (const el of canvas.parentElement?.querySelectorAll<HTMLElement>('.atlas-info, .atlas-legend') ?? []) observer.observe(el)
  }
  const panels = new MutationObserver(() => { watchPanels(); resize() })
  if (canvas.parentElement) {
    observer.observe(canvas.parentElement)
    watchPanels()
    panels.observe(canvas.parentElement, { childList: true })
  }
  resize()

  // Двигать модель (moveBy): пальцы и кнопка мыши, которыми сейчас тянут
  let moving = false
  const held = new Map<number, { x: number; y: number }>()
  const onMoveDown = (e: PointerEvent) => {
    if (opts.showcase) return
    const drags = e.pointerType === 'touch' || e.button === 2 || (e.button === 0 && (moving || e.shiftKey || e.ctrlKey || e.metaKey))
    if (drags) held.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onMove = (e: PointerEvent) => {
    const from = held.get(e.pointerId)
    if (!from) return
    held.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // Один палец двигает только с кнопкой «Двигать»; двумя — середина между пальцами. Правят дугу — тянут зуб, не модель
    if (!controls.enabled || (e.pointerType === 'touch' && held.size < 2 && !moving)) return
    moveBy((e.clientX - from.x) / held.size, (e.clientY - from.y) / held.size)
  }
  const onMoveUp = (e: PointerEvent) => { held.delete(e.pointerId) }
  canvas.addEventListener('pointerdown', onMoveDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onMoveUp)
  canvas.addEventListener('pointercancel', onMoveUp)

  // Нажатие (не поворот): на челюсти — выбрать зуб, на разрезе — ткань
  const raycaster = new THREE.Raycaster()
  let down: { x: number; y: number } | null = null
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
    down = null
    const r = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    if (view === 'jaw' && jaw) {
      // Кость полупрозрачная и обнимает корни: сначала то, что внутри неё (зуб, нерв, пазуха), кость — если больше ничего
      const hits = raycaster.intersectObjects([...jaw.teeth, ...jaw.pickable()], false)
      const hit = hits.find((h) => h.object.userData.part !== 'jawbone') ?? hits[0]
      if (!hit) return
      if (hit.object.userData.fdi != null) cb.onPickTooth(hit.object.userData.fdi as number)
      else cb.onPickPart(hit.object.userData.part as PartId)
    } else if (view === 'tooth') {
      const hit = raycaster.intersectObjects(tooth.root.children.filter((o) => o.visible), true)[0]
      const part = hit && MESH_PART[hit.object.name]
      if (part) cb.onPickPart(part)
    }
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)

  // Правка зубов руками: взял зуб — двигаешь по экрану; пустое место — камера крутится как обычно
  let edit: OrthoEditHandlers | null = null
  let editPoses: Record<number, ToothPose> = {}
  let editSel: number | null = null
  let drag: { fdi: number; keys: [keyof ToothPose, keyof ToothPose]; s1: [number, number]; s2: [number, number]; x0: number; y0: number; start: ToothPose; shift: boolean } | null = null
  const editScene = () => (view === 'braces' && braces && 'pickables' in braces ? braces : null)
  const ZERO_POSE: ToothPose = { dn: 0, dt: 0, dy: 0, rot: 0 }
  const REACH = 0.8
  const clampPose = (p: ToothPose): ToothPose => ({
    dn: Math.max(-REACH, Math.min(REACH, p.dn)), dt: Math.max(-REACH, Math.min(REACH, p.dt)), dy: Math.max(-REACH, Math.min(REACH, p.dy)),
    rot: Math.max(-60, Math.min(60, p.rot)),
  })
  const applyEdit = () => {
    setPatientCrowding(editPoses)
    editScene()?.setFixed(orthoFixed ?? 0)
    busy(2)
  }
  const selectEdit = (fdi: number | null) => {
    editSel = fdi
    editScene()?.highlight(fdi)
    edit?.onSelect(fdi)
    busy(1)
  }
  const screenPx = (p: THREE.Vector3) => {
    const q = p.clone().project(camera)
    return [(q.x * 0.5 + 0.5) * (canvas.clientWidth || 1), (-q.y * 0.5 + 0.5) * (canvas.clientHeight || 1)] as const
  }
  const onEditDown = (e: PointerEvent) => {
    const sc = editScene()
    if (!edit || !sc || e.button !== 0) return
    const r = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    const hit = raycaster.intersectObjects(sc.pickables(), false)[0]
    if (!hit) return
    const fdi = hit.object.userData.fdi as number
    const ax = sc.axesOf(fdi)
    if (!ax) return
    selectEdit(fdi)
    // Двигаем в плоскости экрана: берём две оси зуба, что лежат ближе к ней (третья — вдоль взгляда)
    const look = camera.getWorldDirection(new THREE.Vector3())
    const axes: [keyof ToothPose, THREE.Vector3][] = [['dn', ax.out], ['dt', ax.along], ['dy', ax.axis]]
    axes.sort((a, b) => Math.abs(a[1].dot(look)) - Math.abs(b[1].dot(look)))
    const o = screenPx(ax.origin)
    const per = (d: THREE.Vector3): [number, number] => { const q = screenPx(ax.origin.clone().addScaledVector(d, 0.5)); return [(q[0] - o[0]) * 2, (q[1] - o[1]) * 2] }
    drag = { fdi, keys: [axes[0]![0], axes[1]![0]], s1: per(axes[0]![1]), s2: per(axes[1]![1]), x0: e.clientX, y0: e.clientY, start: { ...(editPoses[fdi] ?? ZERO_POSE) }, shift: e.shiftKey }
    controls.enabled = false
    try { canvas.setPointerCapture(e.pointerId) } catch { /* без захвата тоже работает */ }
    e.stopImmediatePropagation()
    e.preventDefault()
  }
  const onEditMove = (e: PointerEvent) => {
    if (!drag) return
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0
    const next = { ...drag.start }
    if (drag.shift) {
      // Shift — поворот вокруг оси зуба: вправо — по часовой
      next.rot = drag.start.rot + dx * 0.4
    } else {
      const det = drag.s1[0] * drag.s2[1] - drag.s1[1] * drag.s2[0]
      if (Math.abs(det) < 1e-6) return
      next[drag.keys[0]] = drag.start[drag.keys[0]] + (dx * drag.s2[1] - dy * drag.s2[0]) / det
      next[drag.keys[1]] = drag.start[drag.keys[1]] + (drag.s1[0] * dy - drag.s1[1] * dx) / det
    }
    editPoses[drag.fdi] = clampPose(next)
    applyEdit()
  }
  const onEditUp = (e: PointerEvent) => {
    if (!drag) return
    drag = null
    controls.enabled = true
    try { canvas.releasePointerCapture(e.pointerId) } catch { /* уже отпущен */ }
    edit?.onChange({ ...editPoses })
  }
  canvas.addEventListener('pointerdown', onEditDown, { capture: true })
  canvas.addEventListener('pointermove', onEditMove)
  canvas.addEventListener('pointerup', onEditUp)
  canvas.addEventListener('pointercancel', onEditUp)

  /**
   * Качество под устройство: если кадр стабильно дольше SLOW_FRAME_MS (меньше ~25 кадров в секунду),
   * сначала снижаем плотность пикселей (до 1), потом выключаем тени. Обратно не повышаем — чтобы
   * картинка не «мигала» качеством. Первые секунды после смены вида не считаем: там компиляция шейдеров.
   */
  let lastTs = 0, sum = 0, count = 0, settleUntil = 0
  function settle(seconds: number) {
    settleUntil = Math.max(settleUntil, performance.now() + seconds * 1000)
    sum = count = 0
  }
  function adapt(ts: number) {
    const dt = ts - lastTs
    lastTs = ts
    if (document.hidden || dt > 500 || ts < settleUntil) { sum = count = 0; return }
    sum += dt
    if (++count < 90) return
    const avg = sum / count
    sum = count = 0
    if (avg < SLOW_FRAME_MS) return
    // Первой уходит обработка кадра: она дороже всего, а модель без неё та же
    if (post.on) post.off()
    else if (pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.5)
      renderer.setPixelRatio(pixelRatio)
      resize()
    } else if (renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = false
      scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.needsUpdate = true
      })
    }
    settle(1.5)
  }

  const v3 = new THREE.Vector3()
  const toCam = new THREE.Vector3()
  const frame = (ts: number) => {
    adapt(ts)
    const t = now()
    flyStep(t)
    controls.update()
    let step = 0
    if (custom) {
      tooth.root.visible = false
      if (jaw) jaw.root.visible = false
      if (wisdom) wisdom.root.visible = false
      if (arch) arch.root.visible = false
      if (braces) braces.root.visible = false
      if (movement) movement.root.visible = false
      custom.update(t - customStart)
    } else if (view === 'tooth') step = tooth.update(t)
    else if (view === 'jaw' && jaw) {
      jaw.update(t)
      if (jaw.moving(t)) busy(0.1)
    } else if (view === 'arch' && arch) step = arch.update(t)
    else if (view === 'braces' && ortho()) step = ortho()!.update(t)
    else wisdom?.update(t)
    if (t < busyUntil) renderer.shadowMap.needsUpdate = true
    post.render()
    // Метки: проекция на экран. На разрезе метка лежит на плоскости среза — с обратной стороны не видна
    const w = canvas.clientWidth, h = canvas.clientHeight
    // Челюсть: метка выбранного зуба едет вместе с нижней челюстью (смыкание, вид прикуса)
    // Метки кости и нерва на нижней челюсти — тоже с ней
    const tip = view === 'jaw' && tooth_fdi != null ? realToothTip(tooth_fdi) : null
    const live: readonly (readonly [number, number, number] | null)[] = view === 'jaw' && jaw && !custom
      ? anchors.map((a) => (tip && a[0] === tip[0] && a[1] === tip[1] && a[2] === tip[2] ? jaw!.labelPoint(tooth_fdi!) : jaw!.livePoint(a)))
      // «Как двигается зуб»: выноски ставит сама сцена — зуб едет, кость тает и нарастает, точки едут с ними
      : view === 'braces' && orthoId === 'movement' && movement && !custom ? movement.anchors()
      : anchors
    const points = live.map((a) => {
      // null — выноска не этого шага: скрыта
      if (!a) return { x: 0, y: 0, visible: false }
      const [x, y, z] = a
      v3.set(x, y, z).project(camera)
      let visible = v3.z < 1
      if (view === 'tooth' && !custom) {
        toCam.set(camera.position.x - x, camera.position.y - y, camera.position.z - z)
        visible &&= Math.abs(x - CUT_X) < 0.01 ? toCam.x > 0 : toCam.z > 0
      }
      return { x: (v3.x * 0.5 + 0.5) * w, y: (-v3.y * 0.5 + 0.5) * h, visible }
    })
    cb.onFrame(points, step)
  }

  placeCamera(opts.view ?? 'tooth')
  void run(showView(opts.view ?? 'tooth'))
  renderer.setAnimationLoop(frame)
  // Не видно (вкладка в фоне, холст за экраном) — не рисуем: меньше нагрева и шума вентилятора
  const stopWatching = watchVisible(canvas, (on) => {
    if (disposed) return
    renderer.setAnimationLoop(on ? frame : null)
    if (on) settle(1)
  })

  return {
    setView: (v) => void run(showView(v)),
    setMode(next) {
      mode = next
      if (view === 'tooth') {
        cb.onLoading(true)
        void run(tooth.setMode(next, now()).then(() => {
          if (view === 'tooth') refit()
          busy((TIMELINE[next]?.total ?? 0) + 0.5)
          cb.onLoading(false)
        }))
      }
    },
    setCariesStage(s) {
      tooth.setStage(s)
      busy(0.3)
    },
    setPart: (p) => tooth.setPart(p),
    setTooth(fdi) {
      tooth_fdi = fdi
      jaw?.select(fdi)
    },
    setWisdom(pos) {
      wisdomPos = pos
      wisdom?.setPosition(pos, now())
      if (view === 'wisdom') refit()
      busy(1.2)
    },
    setRoots(show) {
      roots = show
      jaw?.setRoots(show)
      if (view !== 'jaw') return
      // Ракурс поменялся (спереди ↔ вполоборота к нерву) — облететь, если пациент сам не крутил модель
      if (jaw && !userMoved && !custom && !SIDE_BITES.includes(bite)) flyTo('jaw')
      else refit()
    },
    setBite(next) {
      const turn = SIDE_BITES.includes(next) !== SIDE_BITES.includes(bite)
      bite = next
      jaw?.setBite(next, now(), !reducedMotion())
      // Ракурс поменялся (спереди ↔ вполоборота) — облететь, если пациент сам не крутил модель
      if (turn && view === 'jaw' && jaw && !userMoved && !custom) flyTo('jaw')
    },
    setClosed(next) {
      closed = next
      jaw?.setClosed(next, now(), !reducedMotion())
    },
    setAnchors(points) {
      anchors = points
      if (fitted) refit()
    },
    setArch(id) {
      archId = id
      arch?.setPlan(id, now())
      busy(30)
      if (view === 'arch' && arch && !userMoved) flyTo('arch')
      else if (view === 'arch') refit()
    },
    setOrthoFixed(a) {
      orthoFixed = a
      braces?.setFixed(a)
      busy(6)
    },
    setOrthoEdit(next) {
      edit = next
      if (!next) { drag = null; controls.enabled = true; editScene()?.highlight(null); editSel = null }
    },
    setOrthoPoses(poses) {
      editPoses = Object.fromEntries(Object.entries(poses).map(([k, v]) => [Number(k), { ...v! }]))
      applyEdit()
    },
    selectOrthoTooth(fdi) { selectEdit(fdi) },
    rotateOrthoTooth(deg) {
      if (editSel == null) return
      const cur = editPoses[editSel] ?? ZERO_POSE
      editPoses[editSel] = clampPose({ ...cur, rot: cur.rot + deg })
      applyEdit()
      edit?.onChange({ ...editPoses })
    },
    setOrthoLigatures(upper, lower) {
      orthoLig = [upper, lower]
      braces?.setLigatures(upper, lower)
      busy(3)
    },
    setOrtho(id) {
      const was = orthoId
      orthoId = id
      if (id !== 'movement') braces?.setPlan(id, now())
      busy(20)
      // Другая сцена (ролик брекетов ↔ один зуб в кости) — показать её: построить, если ещё нет, и подогнать камеру
      if (view === 'braces' && (was === 'movement') !== (id === 'movement')) {
        userMoved = false
        void run(showView('braces'))
      }
    },
    setXray(on) {
      xrayForced = on
      arch?.setXray(on)
      busy(0.3)
    },
    stepTo(step) {
      if (view === 'tooth') { tooth.seek(step, now()); busy(4) }
      else if (view === 'arch') { arch?.stepTo(step, now()); busy(6) }
      else if (view === 'braces') { ortho()?.stepTo(step, now()); busy(6) }
    },
    replay() {
      customStart = now()
      tooth.replay(now())
      arch?.replay(now())
      braces?.replay(now())
      movement?.replay(now())
      busy(Math.max(TIMELINE[mode]?.total ?? 0, view === 'arch' || view === 'braces' ? 30 : 0) + 0.5)
    },
    resetView: () => placeCamera(view),
    setMoving(on) {
      moving = on
      controls.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE
      controls.touches.ONE = on ? null : THREE.TOUCH.ROTATE
    },
    setCameraPose(pos, target, fov) {
      // Точно в позу: пределы зума атласа (от «вида целиком») здесь не действуют — иначе камера отъезжала
      controls.minDistance = 0
      controls.maxDistance = Infinity
      controls.target.set(...target)
      camera.position.set(...pos)
      if (fov) camera.fov = fov
      camera.updateProjectionMatrix()
      controls.update()
      busy(0.3)
    },
    setCustom(make) {
      if (custom) { scene.remove(custom.root); custom.dispose() }
      custom = make ? make(materials) : null
      if (custom) {
        scene.add(custom.root)
        floor.position.y = custom.floorY ?? -2.37
        floor.visible = custom.floorY !== undefined || view === 'tooth'
        customStart = now()
      } else void run(showView(view))
      busy(0.5)
    },
    setChart(next) {
      chart = next
      jaw?.setChart(next)
      busy(0.3)
    },
    setJawLook(next) {
      jawLook = next
      jaw?.setJaws(next?.jaw ?? 'both')
      userMoved = false
      if (view === 'jaw' && jaw && !custom) flyTo('jaw')
    },
    setAutoRotate(on) {
      if (opts.showcase) controls.autoRotate = on
    },
    setRunning(on) {
      if (!disposed) renderer.setAnimationLoop(on ? frame : null)
    },
    dispose() {
      disposed = true
      custom?.dispose()
      renderer.setAnimationLoop(null)
      stopWatching()
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onMoveDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onMoveUp)
      canvas.removeEventListener('pointercancel', onMoveUp)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerdown', onEditDown, { capture: true })
      canvas.removeEventListener('pointermove', onEditMove)
      canvas.removeEventListener('pointerup', onEditUp)
      canvas.removeEventListener('pointercancel', onEditUp)
      worker.terminate()
      controls.dispose()
      panels.disconnect()
      tooth.dispose()
      jaw?.dispose()
      wisdom?.dispose()
      arch?.dispose()
      braces?.dispose()
      movement?.dispose()
      for (const g of jawGeometry) g.dispose()
      materials.dispose()
      floor.geometry.dispose()
      ;(floor.material as THREE.Material).dispose()
      env.dispose()
      pmrem.dispose()
      room.dispose()
      post.dispose()
      renderer.dispose()
      // Освободить контекст WebGL сразу: у браузера их лимит (~16), атлас могут открывать много раз
      renderer.forceContextLoss()
    },
  }
}

const UP = new THREE.Vector3(0, 1, 0)
/**
 * Разрез: докуда можно повернуть (радианы; угол от вертикали и поворот вокруг оси зуба). Срез смотрит на +x и +z —
 * за этими пределами слоёв уже не видно, а сверху метки сбивались в кучу над коронкой (2026-12-18, скриншот владельца).
 */
const ORBIT: Partial<Record<AtlasView, { polar: [number, number]; azimuth: [number, number] }>> = {
  tooth: { polar: [0.7, 1.85], azimuth: [-0.15, 1.05] },
}
/** Куда от челюсти отойти камере; сверху — чуть спереди, иначе «верх» кадра не определён. У верхней челюсти смотрим снизу. */
const JAW_LOOK_DIR: Record<JawLook['from'], THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.12, 1).normalize(), left: new THREE.Vector3(-1, 0.12, 0.35).normalize(),
  right: new THREE.Vector3(1, 0.12, 0.35).normalize(), top: new THREE.Vector3(0, 1, 0.12).normalize(),
}
/** Прикусы, которые показываем вполоборота (сдвиг челюсти вперёд-назад спереди не виден), и угол поворота. */
const SIDE_BITES: readonly BiteType[] = ['distal', 'mesial']
const SIDE_YAW = 1.2
/** «Корни и нерв»: поворот к левой стороне пациента — видно тело челюсти и канал под молярами. */
const ROOTS_YAW = 0.75

/** В системе выключены анимации — переходы челюстей сразу в конечное положение. */
function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Кадр дольше этого (мс) в среднем — снижаем качество. 40 мс ≈ 25 кадров в секунду. */
const SLOW_FRAME_MS = 40

/** Слабое устройство по косвенным признакам: мало ядер процессора или памяти (телефоны попроще, ТВ-приставки). */
function weakDevice(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 3
}

/** Телефон или планшет (основной указатель — палец): видеокарта слабее, батарея и нагрев важнее «студийной» картинки. */
function touchScreen(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

function toGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3))
  if (m.uvs) g.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2))
  if (m.colors) g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3))
  if (m.ao) g.setAttribute('ao', new THREE.BufferAttribute(m.ao, 1))
  g.setIndex(new THREE.BufferAttribute(m.indices, 1))
  g.computeBoundingSphere()
  return g
}
