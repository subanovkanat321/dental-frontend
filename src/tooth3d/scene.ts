import * as THREE from 'three'

import { cropCrown, realToothFrame, realToothGeometry, taperedTube } from '../atlas/engine/realParts'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { bakeMatrix, cutCap, insetSurface, porcelain, smoothSurface } from '../atlas/engine/porcelain'
import { watchVisible } from '../lib/visibleLoop'
import { loadRealJaw, realTooth, type RealMesh } from '../atlas/geometry/realJaw'
import { CUT_STEPS, TOOTH3D_COLORS, type StoryStep } from '../medical/bigToothText'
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
/**
 * Зуб — матовый фарфор в «студии» (2026-12-17, владелец: «такие зубы, когда пациент будет видеть своё лечение» —
 * сайт-пример с фарфоровыми 3D-зубами): тёплая слоновая кость эмали, корень чуть желтее. Что внутри (нерв, каналы) —
 * в режиме «Разрез»: половина зуба срезана, видно слои — эмаль, дентин, пульпа. Раньше — полупрозрачный «рентген».
 */
const ENAMEL = '#f4f0e7', ROOT = '#eadcc2', ENAMEL_CUT = '#fbf9f4', DENTIN = '#f3c890', TOOTH_OPACITY = 1
/** Срез пульпы — тот же цвет, что у живого нерва в легенде, но сплошной, без свечения */
const PULP_CUT = '#ec7d86'
/** Удалённый зуб — тёмный сине-серый контур (на светлом фоне студии; прежний светлый «рентген» сливался в белый зуб) */
const GONE = '#3f5866'

/**
 * Удалённый зуб: кромка силуэта и косая штриховка (по краю — плотнее, в середине — почти пусто), без свечения. opacity материала
 * ведёт «таяние» в рассказе «удалили»: 1 — зуб ещё целый, 0.1 и ниже — один контур.
 */
function ghost(mat: THREE.MeshPhysicalMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float ghostEdge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.4);
      // Косая штриховка — как «нет зуба» на чертеже: пустой контур на светлом фоне читался как белый зуб
      float ghostHatch = step(0.55, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0));
      diffuseColor.a = clamp(max(diffuseColor.a - 0.1, 0.0) / 0.9 + 0.04 + ghostHatch * 0.1 + ghostEdge * 0.45, 0.0, 1.0);
      #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => 'tooth-ghost'
}

/** Молочный зуб (51–85) рисуем формой постоянного того же места, поменьше: отдельных моделей молочных нет. */
export function modelOf(n: number): { fdi: number; scale: number } | null {
  const q = Math.floor(n / 10), p = n % 10
  if (q >= 1 && q <= 4 && p >= 1 && p <= 8) return { fdi: n, scale: 1 }
  if (q >= 5 && q <= 8 && p >= 1 && p <= 5) return { fdi: (q - 4) * 10 + (p === 5 ? 6 : p), scale: 0.78 }
  return null
}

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

/**
 * Абатмент (2026-12-17, «имплант по частям»): переходник между винтом и коронкой — воротник у шейки и сужающийся
 * столбик, на который садится коронка. В собранном виде спрятан под коронкой.
 */
function abutmentBody(height: number, radius: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0, 0.06), new THREE.Vector2(radius * 0.95, 0.06), new THREE.Vector2(radius * 1.05, 0.06 + height * 0.12),
    new THREE.Vector2(radius * 0.92, 0.06 + height * 0.2), new THREE.Vector2(radius * 0.62, 0.06 + height * 0.92),
    new THREE.Vector2(radius * 0.5, 0.06 + height), new THREE.Vector2(0, 0.06 + height),
  ]
  return new THREE.LatheGeometry(pts, 32)
}

/** Подписи частей зуба на 3D (2026-12-17, владелец: «обычному человеку чуть понятнее»): тексты — на языке экрана. */
export interface ToothPartTexts {
  visible: string; crown: string; implantCrown: string; gum: string; root: string; implant: string
  nerve: string; canalsFilled: string; nerveRemoved: string
  /** «По частям» у импланта: переходник между винтом и коронкой */
  abutment: string
}
export const TOOTH_PART_RU: ToothPartTexts = {
  visible: 'Видно во рту', crown: 'Коронка', implantCrown: 'Коронка на импланте', gum: 'Десна', root: 'Корень — в кости',
  implant: 'Имплант вместо корня', nerve: 'Нерв', canalsFilled: 'Каналы запломбированы', nerveRemoved: 'Нерв удалён',
  abutment: 'Абатмент — переходник',
}
/** Подпись на экране: точка на зубе (доли ширины и высоты canvas), откуда тянуть линию, и сторона текста. */
export interface ToothPartLabel { key: string; text: string; x: number; y: number; tx: number; side: 'left' | 'right' }

export interface ToothView {
  /** Поворот пальцем/мышью: смещение в пикселях. */
  drag(dx: number, dy: number): void
  /**
   * «Как лечили»: шаги по очереди (появление ~1.4 с, пауза ~2 с), onStep — номер шага, onEnd — рассказ кончился
   * (зуб снова как на карте). Неизвестные сцене шаги — просто пауза с подписью.
   */
  play(steps: readonly StoryStep[], onStep: (i: number) => void, onEnd: () => void): void
  /** Прервать рассказ: зуб плавно возвращается к виду по карте. */
  stop(): void
  /** «Разрез»: половина зуба срезана, к зрителю — срез (эмаль, дентин, пульпа). */
  setSection(on: boolean): void
  /** Сейчас в разрезе (свой выбор или рассказ про нерв и каналы включил его сам) */
  readonly section: boolean
  /** Имплант «по частям»: коронка, абатмент и винт разъезжаются по вертикали (пружиной); у других зубов — ничего */
  setExploded(on: boolean): void
  /** Подписи частей зуба каждый кадр (null — убрать подписи). */
  onLabels(cb: ((labels: ToothPartLabel[]) => void) | null, texts?: ToothPartTexts): void
  resize(width: number, height: number): void
  dispose(): void
}

/**
 * Сцена в canvas: зуб крупно, медленно вращается (без вращения, если в системе «уменьшить движение»).
 * meshes — разобранный jaw.glb; по умолчанию скачивается сам.
 */
export async function createToothView(canvas: HTMLCanvasElement, number: number, look: ToothLook, opts: { still?: boolean; meshes?: Map<string, RealMesh>; section?: boolean; exploded?: boolean } = {}): Promise<ToothView> {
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
  bakeMatrix(src, toLocal)
  // Грани и ступеньки модели сглаживаем: фарфор при мягком свете показывает каждую грань
  const tooth = keep(smoothSurface(src))
  src.dispose()
  const box = crownBox(tooth)
  const t = realTooth(model.fdi)!
  const state = look.state ?? 'HEALTHY'
  const missing = state === 'MISSING'
  const implant = state === 'IMPLANT'

  const root = new THREE.Group()
  const pivot = new THREE.Group()
  pivot.add(root)

  // Срез «Разреза»: в осях зуба остаётся язычная половина (z ≤ середины коронки), к зрителю — срез. Выключен —
  // плоскость далеко, ничего не режет. В мир — каждый кадр (зуб вращается)
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6)
  const cutWorld = new THREE.Plane()
  const cut = [cutWorld]

  // Нет зуба — только тёмный пунктир-силуэт по краю, середина прозрачная (2026-12-17: «рентген» на светлом фоне читался как
  // целый белый зуб — владелец: «в 3D здоровый зуб стоит»); есть — фарфор (изнанка в разрезе — эмаль сверху, дентин ниже)
  const glass = missing
    ? own(new THREE.MeshPhysicalMaterial({
      color: GONE, roughness: 0.9, metalness: 0,
      transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide,
    }))
    : own(new THREE.MeshStandardMaterial({ color: ENAMEL, roughness: 0.5, transparent: true, opacity: implant ? 0 : TOOTH_OPACITY, side: THREE.DoubleSide }))
  const toothLook = missing ? null : porcelain(glass as THREE.MeshStandardMaterial, { root: ROOT, capTop: ENAMEL_CUT, capRoot: DENTIN })
  if (missing) ghost(glass as THREE.MeshPhysicalMaterial)
  glass.clippingPlanes = cut
  // У импланта своего зуба нет: стекло прозрачно до нуля — нужно только рассказу плана «удалим зуб → имплант»
  glass.visible = !implant
  const body = new THREE.Mesh(tooth, glass)
  body.renderOrder = 5
  root.add(body)
  // Дентин: слой под эмалью, виден только в разрезе (снаружи его закрывает эмаль)
  const dentin = !missing && !implant ? new THREE.Mesh(keep(insetSurface(tooth, Math.min(box.top * 0.17, Math.min(box.hw, box.hd) * 0.2))), own(cutCap(DENTIN))) : null
  if (dentin) {
    (dentin.material as THREE.Material).clippingPlanes = cut
    dentin.renderOrder = 3
    root.add(dentin)
  }

  const solid = (color: string, opacity = 0.92, glow = 0.45) => own(new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: glow, roughness: 0.45, metalness: 0.05, transparent: opacity < 1, opacity,
  }))
  // Пульпа и каналы: сплошные, срезанные — плоской заливкой (виден срез, а не пустая трубка)
  const pulpSolid = (color: string, opacity = 1) => {
    const m = solid(color, opacity, 0.35)
    m.side = THREE.DoubleSide
    m.transparent = true
    return m
  }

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
    pulpMat = endo === 'PULP_REMOVED' ? pulpSolid(COLORS.endo, 0.45) : pulpSolid(endo === 'NONE' ? PULP_CUT : COLORS.endo)
    pulpSet(pulpMat)
    // Рассказ: до лечения каналов внутри был живой (потом воспалённый) нерв
    if (endo !== 'NONE') {
      livePulp = pulpSolid(PULP_CUT)
      livePulp.visible = false
      pulpSet(livePulp)
    }
  }

  // Пятна на поверхностях: кариес — поменьше, пломба/лечение — шире
  const spotColor = state === 'CARIES' ? COLORS.caries : state === 'FILLING' ? COLORS.filling : state === 'TREATING' ? COLORS.treating : null
  const surfaces = look.surfaces?.length ? look.surfaces : (['O'] as const)
  const spotMesh = (color: string, caries: boolean, size = caries ? 0.8 : 0.9) => {
    const g = keep(spots(tooth, surfaces.map((x) => spotCentre(x, box)), Math.max(box.hw, box.hd) * size, color))
    const mat = own(new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, depthWrite: false, roughness: caries ? 0.85 : 0.4, emissive: color, emissiveIntensity: caries ? 0 : 0.12,
      polygonOffset: true, polygonOffsetFactor: -2, clippingPlanes: cut,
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
  // После «Кариес убрали» — очищенная полость (матовый дентин) до пломбы или коронки, чтобы не выглядело здоровым зубом
  // Меньше пятна кариеса и тёмная матовая: ямка, а не жёлтая подсветка во всю жевательную поверхность (владелец, 2026-12-18)
  const cavity = oldCaries ? spotMesh(COLORS.cavity, true, 0.55) : null
  if (cavity) cavity.visible = false

  let capMat: THREE.MeshStandardMaterial | null = null
  let ghostMat: THREE.MeshBasicMaterial | null = null
  let capMesh: THREE.Mesh | null = null
  let screw: THREE.Mesh | null = null
  let abutment: THREE.Mesh | null = null
  // «По частям»: у каждой части импланта своя подвеска — разъезд не мешает рассказу двигать сами части
  const capRig = new THREE.Group(), abutRig = new THREE.Group(), screwRig = new THREE.Group()
  root.add(capRig, abutRig, screwRig)
  // Коронка (и коронка на импланте): та же коронка зуба, чуть больше, «керамика»
  if (state === 'CROWN' || implant) {
    const whole = keep(realToothGeometry(model.fdi, meshes)!)
    const cap = keep(cropCrown(whole, model.fdi, -0.02))
    bakeMatrix(cap, toLocal)
    cap.translate(-box.cx, 0, -box.cz)
    cap.scale(1.06, 1.04, 1.06)
    cap.translate(box.cx, 0, box.cz)
    const smoothCap = keep(smoothSurface(cap, 4))
    cap.copy(smoothCap)
    // Коронка — глазурованная керамика: белее и с более ярким бликом, чем эмаль, — видно, где коронка, а где свой зуб
    capMat = own(new THREE.MeshStandardMaterial({ color: COLORS.crown, roughness: 0.3, transparent: true, opacity: 1, side: THREE.DoubleSide, clippingPlanes: cut }))
    porcelain(capMat, { gloss: 1.8, capTop: COLORS.crown })
    capMesh = new THREE.Mesh(cap, capMat)
    capMesh.renderOrder = 7
    capRig.add(capMesh)
  }
  if (implant) {
    // Титан: металл с отражением «комнаты» (карта окружения ниже)
    screw = new THREE.Mesh(keep(implantBody(t.rootLen * 0.85, Math.min(box.hw, box.hd) * 0.42)), own(new THREE.MeshStandardMaterial({
      color: '#c9ced3', metalness: 1, roughness: 0.32,
    })))
    screw.position.set(box.cx, 0, box.cz)
    screwRig.add(screw)
    // Абатмент — титан потемнее и чуть золотистый: на разобранном виде видно три разные части
    const r = Math.min(box.hw, box.hd) * 0.42
    abutment = new THREE.Mesh(keep(abutmentBody(box.top * 0.5, r)), own(new THREE.MeshStandardMaterial({ color: '#d8c59c', metalness: 1, roughness: 0.28 })))
    abutment.position.set(box.cx, 0, box.cz)
    abutRig.add(abutment)
    // Контур «бывшего» корня — еле видно, чтобы было понятно, где стоял зуб
    ghostMat = own(new THREE.MeshBasicMaterial({ color: '#7d93a6', transparent: true, opacity: 0.1, depthWrite: false }))
    root.add(new THREE.Mesh(tooth, ghostMat))
  }

  // Все зубы — коронкой вверх, как на картинках (2026-12-17): верхний «вверх ногами», как во рту, человеку непонятен
  root.scale.setScalar(model.scale)

  const scene = new THREE.Scene()
  scene.add(pivot)
  // Свет нужен только «обычным» материалам (пятна, пульпа, титан): фарфор светит сам (porcelain.ts)
  scene.add(new THREE.AmbientLight('#ffffff', 0.7))
  const key = new THREE.DirectionalLight('#ffffff', 1.5)
  key.position.set(-2, 4, 4)
  scene.add(key)
  const fillLight = new THREE.DirectionalLight('#eef6ff', 0.6)
  fillLight.position.set(3, 1, 2)
  scene.add(fillLight)

  // Кадр: зуб целиком по сфере вокруг него
  const bounds = new THREE.Box3().setFromObject(root)
  const centre = bounds.getCenter(new THREE.Vector3())
  root.position.sub(centre)
  const radius = bounds.getSize(new THREE.Vector3()).length() / 2
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100)
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(15)) * 0.92
  camera.position.set(0, radius * 0.15, dist)
  camera.lookAt(0, 0, 0)

  // Десна: мягкое розовое кольцо на уровне шейки — видно, что над десной, а что спрятано в кости (в кадр не входит)
  const gumR = Math.max(box.hw, box.hd)
  // Розовое свечение: у зуба плотнее, к краю тает (прозрачность по вершинам)
  const gumGeo = keep(new THREE.RingGeometry(gumR * 0.5, gumR * 2.2, 64, 10))
  {
    const pos = gumGeo.getAttribute('position') as THREE.BufferAttribute
    const rgba = new Float32Array(pos.count * 4)
    const c = new THREE.Color('#f4a3b1')
    for (let i = 0; i < pos.count; i++) {
      // Ярче всего у края зуба, к центру (внутри зуба) и наружу — тает: без тёмной «дыры» под коронкой
      const d = Math.hypot(pos.getX(i), pos.getY(i)) / gumR
      const a = d < 1.05 ? THREE.MathUtils.smoothstep(d, 0.5, 1.05) * 0.5 : 0.5 * (1 - THREE.MathUtils.smoothstep(d, 1.05, 2.2))
      rgba.set([c.r, c.g, c.b, a], i * 4)
    }
    gumGeo.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
  }
  const gumMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: cut }))
  const gum = new THREE.Mesh(gumGeo, gumMat)
  gum.rotation.x = -Math.PI / 2
  gum.scale.set(1, box.hd / Math.max(box.hw, 1e-3) * 0.9 + 0.1, 1)
  gum.position.set(box.cx, -0.02, box.cz)
  gum.renderOrder = 1
  root.add(gum)
  // Нет зуба — тёмная «лунка» в десне на месте шейки: сразу видно, что зуба здесь нет
  let socketMat: THREE.MeshBasicMaterial | null = null
  if (missing) {
    const socketGeo = keep(new THREE.CircleGeometry(gumR * 0.62, 48, 0))
    const pos = socketGeo.getAttribute('position') as THREE.BufferAttribute
    const rgba = new Float32Array(pos.count * 4)
    const c = new THREE.Color('#7a3341')
    for (let i = 0; i < pos.count; i++) {
      const d = Math.hypot(pos.getX(i), pos.getY(i)) / (gumR * 0.62)
      rgba.set([c.r, c.g, c.b, 0.75 * (1 - THREE.MathUtils.smoothstep(d, 0.55, 1))], i * 4)
    }
    socketGeo.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
    socketMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    const socket = new THREE.Mesh(socketGeo, socketMat)
    socket.rotation.x = -Math.PI / 2
    socket.scale.set(box.hw / gumR * 1.3, box.hd / gumR * 1.3, 1)
    socket.position.set(box.cx, 0, box.cz)
    socket.renderOrder = 2
    root.add(socket)
  }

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
    fade(spotMat, 0); fade(oldCaries, 0); fade(cavity, 0); fade(livePulp, 0)
    if (endo !== 'NONE') fade(pulpMat, 0)
    if (state === 'CROWN' || implant) fade(capMat, 0)
    if (screw) screw.visible = false
    if (abutment) abutment.visible = false
    fillLevel = -1e6
    if (toothLook) toothLook.glow.value = 0
    stump(0)
  }
  // Плавно, как в видео: медленный разгон и мягкая остановка (раньше — рывок в начале шага)
  const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2)
  // «Удалим зуб» (план): зуб сначала на месте, потом гаснет до контура — у отсутствующего и у импланта
  const TOOTH_GLASS = new THREE.Color(ENAMEL), GONE_GLASS = new THREE.Color(missing ? GONE : ENAMEL)
  const extract = (p: number) => {
    const k = ease(p)
    if (!missing && !implant) return
    glass.opacity = TOOTH_OPACITY + ((missing ? 0.1 : 0) - TOOTH_OPACITY) * k
    glass.visible = glass.opacity > 0.001
    // Полупрозрачный фарфор не пишет глубину — иначе сквозь тающий зуб не видно имплант
    glass.depthWrite = glass.opacity > 0.99
    if (!toothLook) glass.color.copy(TOOTH_GLASS).lerp(GONE_GLASS, k)
    if (socketMat) socketMat.opacity = k
  }
  // «Обточим зуб» под коронку: свой зуб желтеет до «культи» (открытый дентин) — видно, что его подготовили,
  // и белая коронка потом заметно отличается (2026-12-17, владелец: «бежевый и хоп стал белым»)
  const STUMP = new THREE.Color('#D6B577'), ENAMEL_COLOR = new THREE.Color(ENAMEL)
  const stump = (k: number) => { if (toothLook && !implant) glass.color.copy(ENAMEL_COLOR).lerp(STUMP, k) }
  // Коронка сразу непрозрачная и высоко над зубом, затем медленно опускается и садится на культю
  const crownDown = (p: number) => {
    fade(capMat, Math.min(1, p / 0.12))
    if (capMesh) capMesh.position.y = capY + lift * (1 - ease(Math.min(1, p / 0.85)))
  }
  const after = () => {
    stump(0)
    for (const [m, o] of finalOpacity) { m.opacity = o; m.visible = true }
    if (oldCaries) oldCaries.visible = false
    if (cavity) cavity.visible = false
    if (livePulp) livePulp.visible = false
    if (capMesh) capMesh.position.y = capY
    if (screw) { screw.visible = true; screw.position.y = 0; screw.rotation.y = 0 }
    if (abutment) abutment.visible = true
    extract(1)
    fillLevel = -1e6
    if (toothLook) toothLook.glow.value = 0
  }
  const show: Partial<Record<StoryStep, (p: number, time: number) => void>> = {
    caries: (p) => { fade(cavity, 0); fade(oldCaries, ease(p)) },
    clean: (p) => { fade(oldCaries, 1 - ease(p)); fade(cavity, ease(p)) },
    pulpitis: (p, time) => {
      fade(livePulp, 1)
      // Воспаление: нерв краснеет и «пульсирует»
      if (livePulp) {
        livePulp.color.set(COLORS.pulp).lerp(new THREE.Color('#ff3b4e'), ease(p))
        livePulp.emissive.copy(livePulp.color)
        livePulp.emissiveIntensity = 0.5 + 0.35 * ease(p) * (0.5 + 0.5 * Math.sin(time * 3))
      }
    },
    nerve: (p) => { fade(livePulp, 1 - ease(p)); if (endo === 'PULP_REMOVED') fade(pulpMat, ease(p)) },
    canals: (p) => {
      fade(pulpMat, 1)
      fillLevel = box.top * 0.45 + (apexY - 0.05 - box.top * 0.45) * ease(p)
    },
    fill: (p) => { fade(cavity, 1 - ease(p)); fade(spotMat, ease(p)) },
    prep: (p, time) => {
      if (toothLook) toothLook.glow.value = Math.sin(Math.PI * p) * (0.6 + 0.4 * Math.sin(time * 2.5))
      stump(ease(p))
    },
    crown: (p) => { stump(1); fade(cavity, 1 - ease(p)); crownDown(p) },
    extract,
    implant: (p) => {
      if (!screw) return
      screw.visible = true
      screw.position.y = t.rootLen * 0.9 * (1 - ease(p))
      screw.rotation.y = -(1 - ease(p)) * Math.PI * 6
    },
    // Сначала абатмент на винт, потом коронка сверху
    implantCrown: (p) => {
      if (abutment) abutment.visible = p > 0.05
      crownDown(p)
    },
  }
  const RISE = 2000, HOLD = 1700, BLEND = 900
  let story: { steps: readonly StoryStep[]; start: number; at: number; onStep: (i: number) => void; onEnd: () => void } | null = null
  // Перетекание между видами (в начале рассказа — к «до лечения», при «Стоп» — обратно к карте): прозрачности плавно
  const snapshot = () => new Map<THREE.Material, number>([...finalOpacity.keys()].map((m) => [m, m.visible ? m.opacity : 0]))
  let blend: { from: Map<THREE.Material, number>; to: Map<THREE.Material, number>; start: number } | null = null
  const blendTo = (apply: () => void, now: number) => {
    const from = snapshot()
    apply()
    const to = snapshot()
    if (still) return
    for (const [m, o] of from) { m.opacity = o; m.visible = o > 0.001 }
    blend = { from, to, start: now }
  }
  const tickBlend = (now: number) => {
    if (!blend) return
    const k = ease(Math.min(1, (now - blend.start) / BLEND))
    for (const [m, a] of blend.from) {
      const o = a + ((blend.to.get(m) ?? a) - a) * k
      m.opacity = o
      m.visible = o > 0.001
    }
    if (k >= 1) blend = null
  }
  const tick = (now: number) => {
    tickBlend(now)
    if (!story) return
    const el = now - story.start
    if (el < 0) return
    const i = Math.floor(el / (RISE + HOLD))
    if (i >= story.steps.length) { const end = story.onEnd; story = null; after(); end(); return }
    if (i !== story.at) {
      // Шаг пропущен (вкладка спала) — довести прошлые до конца
      for (let k = Math.max(0, story.at); k < i; k++) show[story.steps[k]!]?.(1, now / 1000)
      story.at = i
      storySection = CUT_STEPS.has(story.steps[i]!)
      story.onStep(i)
    }
    const p = still ? 1 : Math.min(1, (el - i * (RISE + HOLD)) / RISE)
    show[story.steps[i]!]?.(p, now / 1000)
  }

  // Подписи частей: точка на оси зуба (вращение вокруг оси её не уводит), текст — сбоку за краем зуба
  let labelCb: ((l: ToothPartLabel[]) => void) | null = null
  let labelTexts = TOOTH_PART_RU
  const rootBottom = missing || implant || !canalGeos.length ? -t.rootLen * 0.55 : apexY * 0.55
  const camRight = new THREE.Vector3()
  const toScreen = (v: THREE.Vector3) => { const p = v.clone().project(camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } }
  const labels = (): ToothPartLabel[] => {
    const tx = labelTexts
    const out: ToothPartLabel[] = []
    camRight.setFromMatrixColumn(camera.matrixWorld, 0)
    // reach — насколько от оси зуба точка (доля ширины десны): точка лежит на зубе, а не в воздухе рядом
    const add = (key: string, text: string | null, y: number, side: 'left' | 'right', inside = false, reach = 1.15) => {
      if (!text) return
      const at = root.localToWorld(new THREE.Vector3(box.cx, y, box.cz))
      const edge = at.clone().addScaledVector(camRight, (side === 'right' ? 1 : -1) * gumR * model.scale * reach)
      const a = toScreen(inside ? at : edge), e = toScreen(edge)
      out.push({ key, text, x: a.x, y: a.y, tx: e.x, side })
    }
    // Во время рассказа зуб меняется — подписываем только то, что не меняется (десну)
    const playing = story != null
    // Имплант по частям: три подписи — коронка, абатмент, имплант
    if (implant && !playing && explodeK > 0.85) {
      add('top', tx.crown, capRig.position.y + box.top * 0.62, 'right', false, 0.75)
      add('abut', tx.abutment, abutRig.position.y + box.top * 0.3, 'left', false, 0.3)
      add('root', tx.implant, screwRig.position.y + rootBottom, 'right', false, 0.3)
      return out
    }
    add('gum', tx.gum, -0.02, 'left', false, 1.25)
    if (playing) return out
    add('top', state === 'CROWN' ? tx.crown : implant ? tx.implantCrown : missing ? null : tx.visible, box.top * 0.62, 'right', false, 0.75)
    add('root', missing ? null : implant ? tx.implant : tx.root, rootBottom, 'right', false, 0.3)
    // Нерв и каналы — только в разрезе: снаружи их не видно, подпись указывала бы на эмаль
    if (!missing && !implant && cutK > 0.9) add('inner', endo === 'CANALS_FILLED' ? tx.canalsFilled : endo === 'PULP_REMOVED' ? tx.nerveRemoved : tx.nerve, box.top * 0.24, 'right', true)
    return out
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.localClippingEnabled = true
  if (pulpMat) pulpMat.clippingPlanes = [worldPlane, cutWorld]
  if (livePulp) livePulp.clippingPlanes = cut
  // Отражения для титана импланта — «комната» с мягким светом, без внешних файлов
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  pmrem.dispose()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (navigator.hardwareConcurrency || 8) <= 4 ? 1.5 : 2))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const still = opts.still ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // Рассказ «Как лечили» — зуб поворачивается к месту лечения и стоит, а не крутится (владелец, 2026-12-18: «показать
  // именно то, что лечили»). Направление — сумма сторон пятна: сверху (O) — смотрим на жевательную поверхность
  const focus = (() => {
    const v = new THREE.Vector3()
    for (const x of surfaces) v.add(x === 'O' ? new THREE.Vector3(0, 1, 0) : spotCentre(x, box).sub(new THREE.Vector3(box.cx, box.top * 0.55, box.cz)).setY(0).normalize())
    const flat = Math.hypot(v.x, v.z)
    return { yaw: flat < 0.1 ? -0.5 : Math.atan2(-v.x, v.z), pitch: flat < 0.1 ? 0.85 : v.y > 0 ? 0.5 : 0.2 }
  })()
  // Чуть сверху: видно жевательную поверхность и бока
  let yaw = -0.5, pitch = 0.32, lastDrag = -Infinity, raf = 0, last = performance.now()
  let dead = false
  // «Разрез»: свой выбор и «рассказу нужен разрез» (нерв и каналы видно только в разрезе)
  let sectionPick = opts.section ?? false
  let storySection = false
  const sectionOn = () => !missing && !implant && (sectionPick || storySection)
  // Срез появляется плавно: плоскость «въезжает» от края зуба к середине
  let cutK = sectionOn() ? 1 : 0
  // «По частям» (имплант): пружина с лёгким перелётом, как в сайте-примере; во время рассказа — собран
  let explodePick = opts.exploded ?? false
  const explodeOn = () => implant && explodePick && story == null
  let explodeK = explodeOn() ? 1 : 0, explodeV = 0
  const rootY = root.position.y
  const cutFar = Math.max(box.hd, box.hw) * 2.5
  const frame = (now: number) => {
    if (dead) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const want = sectionOn() ? 1 : 0
    cutK = still ? want : cutK + (want - cutK) * Math.min(1, dt * 4)
    if (implant) {
      const goal = explodeOn() ? 1 : 0
      if (still) { explodeK = goal; explodeV = 0 } else {
        explodeV += ((goal - explodeK) * 70 - explodeV * 11) * dt
        explodeK += explodeV * dt
      }
      // Коронка — вверх, абатмент — чуть выше шейки, винт — чуть вниз; вся группа опускается, чтобы влезть в кадр
      capRig.position.y = explodeK * box.top * 1.2
      abutRig.position.y = explodeK * box.top * 0.36
      screwRig.position.y = -explodeK * box.top * 0.1
      root.position.y = rootY - explodeK * box.top * 0.74 * model.scale
      pivot.scale.setScalar(1 - 0.2 * explodeK)
      if (ghostMat) ghostMat.opacity = 0.1 * (1 - Math.min(1, Math.max(0, explodeK)))
    }
    const idle = !still && now - lastDrag > 3000
    if (sectionOn()) {
      // В разрезе срез — к зрителю: зуб медленно покачивается, а не крутится (срез не уходит за спину)
      if (idle) {
        const target = 0.38 * Math.sin(now / 2600)
        // Кратчайший путь к срезу — по модулю полного оборота
        const d = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw))
        yaw += d * Math.min(1, dt * 1.5)
        pitch += (0.14 - pitch) * Math.min(1, dt * 1.5)
      }
    } else if (story != null && !implant && !missing) {
      // Рассказ: к месту лечения кратчайшим путём и замереть; потянули пальцем — смотрит сам, пока не отпустит на 3 с
      if (idle) {
        const d = Math.atan2(Math.sin(focus.yaw - yaw), Math.cos(focus.yaw - yaw))
        yaw += d * Math.min(1, dt * 2.5)
        pitch += (focus.pitch - pitch) * Math.min(1, dt * 2.5)
      }
    } else if (idle) yaw += dt * 0.35 // Само вращается, пока не трогают (3 с после касания — ждёт)
    pivot.rotation.set(pitch, yaw, 0)
    tick(now)
    pivot.updateMatrixWorld(true)
    fillPlane.constant = -fillLevel
    worldPlane.copy(fillPlane).applyMatrix4(root.matrixWorld)
    // Режем по середине коронки (к щеке — срезано); выключено — плоскость за зубом, ничего не режет
    cutPlane.constant = cutK < 0.001 ? 1e6 : box.cz + (1 - cutK) * cutFar
    cutWorld.copy(cutPlane).applyMatrix4(root.matrixWorld)
    // В разрезе розовая дымка десны легла бы полосой поперёк среза — почти убираем
    gumMat.opacity = 1 - 0.8 * Math.max(cutK, implant ? Math.min(1, Math.max(0, explodeK)) : 0)
    renderer.render(scene, camera)
    if (labelCb) labelCb(labels())
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  // Не видно (вкладка в фоне, зуб прокручен за экран) — кадры не рисуем
  const stopWatching = watchVisible(canvas, (on) => {
    if (dead) return
    cancelAnimationFrame(raf)
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame) }
  })

  return {
    drag(dx, dy) {
      lastDrag = performance.now()
      yaw += dx * 0.01
      pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * 0.01))
    },
    play(steps, onStep, onEnd) {
      const now = performance.now()
      // Нерв и каналы видны только в разрезе — на этих шагах разрез включается сам, на остальных (кариес, пломба) зуб целый
      storySection = steps[0] != null && CUT_STEPS.has(steps[0])
      blendTo(() => {
        after()
        before()
        // Подготовка к первому шагу: всё, что «до» него, уже на месте (например, живой нерв до воспаления)
        if (steps.includes('pulpitis') && !steps.includes('caries')) fade(livePulp, 1)
        if (steps.includes('caries') && endo !== 'NONE') fade(livePulp, 1)
        if (steps.includes('extract')) extract(0)
      }, now)
      // Первый шаг — когда зуб перетёк к «до лечения»
      story = { steps, start: now + (still ? 0 : BLEND), at: -1, onStep, onEnd: () => { storySection = false; onEnd() } }
    },
    stop() {
      if (!story) return
      story = null
      storySection = false
      blendTo(after, performance.now())
    },
    setSection(on) { sectionPick = on },
    setExploded(on) { explodePick = on },
    get section() { return sectionOn() },
    onLabels(cb, texts = TOOTH_PART_RU) {
      labelCb = cb
      labelTexts = texts
    },
    resize(width, height) {
      if (width <= 0 || height <= 0) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      // Узкий экран: отодвинуть камеру, чтобы зуб влез по ширине
      const fit = camera.aspect < 1 ? 1 / camera.aspect : 1
      // ×1.1 — место по краям для подписей частей зуба
      camera.position.set(0, radius * 0.15, dist * 1.1 * Math.max(1, fit * 0.8))
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
    },
    dispose() {
      dead = true
      stopWatching()
      cancelAnimationFrame(raf)
      for (const g of new Set(geos)) g.dispose()
      for (const m of mats) m.dispose()
      envTex.dispose()
      // Без forceContextLoss: canvas тот же, следующая сцена (другое состояние зуба, двойной эффект React в dev)
      // берёт с него тот же WebGL-контекст — «потеря» убила бы и её. Контекст уйдёт вместе с canvas.
      renderer.dispose()
    },
  }
}
