import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

import { realTooth, type RealMesh } from '../geometry/realJaw'
import { calloutsAt, MOVE_SHIFT, movementAt } from '../geometry/movementModel'
import type { Materials } from './materials'
import { createPlayer } from './player'
import { ownBone, realToothFrame, realToothGeometry } from './realParts'
import { whiteTooth } from './whiteTooth'

/**
 * «Брекеты → Как двигается зуб» (2026-12-17, владелец: «показать, как зубы двигаются… что-то убирает кость, что-то
 * заполняет»). Один белый зуб (45, настоящая форма BodyParts3D) в кусочке кости, смотрим со щеки. Брекет на дуге мягко
 * давит — по ходу движения кость перед корнем «тает» (клетки светятся оранжевым и исчезают), позади в щель нарастает
 * новая (бирюзовые крупинки становятся костью). Потом связки тянут зуб назад — ретейнер держит.
 *
 * Оси сцены — оси зуба: x — вдоль дуги (сюда едет зуб), y — к коронке (начало — шейка), z — к щеке, к камере.
 * Ход по шагам — чистые формулы movementModel.ts (их проверяют тесты).
 */

const FDI = 45
const BONE_TOP = -0.14
const GAP = 0.035
const DURATIONS = [1.8, 3.2, 3.2, 3.8, 4.4] as const
const PRESSURE = new THREE.Color('#ff8a4c')
const FRESH = new THREE.Color('#22c5ad')
const FIBER = new THREE.Color('#d9a441')
const PULL = new THREE.Color('#ff6f8f')

interface Grain { x: number; y: number; z: number; edge: number; seed: number }

export function createMovementScene(m: Materials, meshes: Map<string, RealMesh>) {
  const t = realTooth(FDI)!
  const src = realToothGeometry(FDI, meshes)
  if (!src) throw new Error('Нет модели зуба')
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }
  const own = <T extends THREE.Material>(x: T): T => { mats.push(x); return x }

  // Зуб — в своих осях, шейка в начале координат (как у «большого зуба»)
  const f = realToothFrame(FDI)
  const toLocal = new THREE.Matrix4().makeBasis(f.along, f.axis, f.out).transpose()
    .multiply(new THREE.Matrix4().makeTranslation(-f.neck.x, -f.neck.y, -f.neck.z))
  const geo = keep(src)
  geo.applyMatrix4(toLocal)
  geo.deleteAttribute('color')
  geo.computeBoundingBox()
  const bb = geo.boundingBox!
  const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2
  geo.translate(-cx, 0, -cz)
  geo.computeBoundingBox()
  const apex = geo.boundingBox!.min.y
  const top = geo.boundingBox!.max.y
  const halfW = (geo.boundingBox!.max.x - geo.boundingBox!.min.x) / 2
  const halfD = (geo.boundingBox!.max.z - geo.boundingBox!.min.z) / 2

  // Края корня по высоте: левый и правый (по x) — по ним кладём крупинки кости и связки
  const ROWS = 16
  const rows = Array.from({ length: ROWS }, (_, i) => BONE_TOP - 0.05 - (i / (ROWS - 1)) * (BONE_TOP - 0.05 - apex - 0.06))
  const left = rows.map(() => Infinity), right = rows.map(() => -Infinity), zLo = rows.map(() => Infinity), zHi = rows.map(() => -Infinity)
  {
    const p = geo.getAttribute('position') as THREE.BufferAttribute
    const step = Math.abs(rows[1]! - rows[0]!)
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const r = Math.round((rows[0]! - y) / step)
      if (r < 0 || r >= ROWS || Math.abs(rows[r]! - y) > step * 0.6) continue
      left[r] = Math.min(left[r]!, p.getX(i)); right[r] = Math.max(right[r]!, p.getX(i))
      zLo[r] = Math.min(zLo[r]!, p.getZ(i)); zHi[r] = Math.max(zHi[r]!, p.getZ(i))
    }
    // Пустые ряды (у верхушки) — по соседу
    for (let r = 0; r < ROWS; r++) if (!Number.isFinite(left[r]!)) {
      const n = r > 0 ? r - 1 : r + 1
      left[r] = left[n]!; right[r] = right[n]!; zLo[r] = zLo[n]!; zHi[r] = zHi[n]!
    }
  }
  const shift = MOVE_SHIFT * halfW * 2
  /** Толщина «стенки лунки» из крупинок за пределами хода зуба и сколько столбиков крупинок по x. */
  const WALL = 0.18, COLS = 8

  const root = new THREE.Group()
  const tooth = new THREE.Group()
  root.add(tooth)

  // Тёплый и плотнее, чем был на тёмном фоне: белый прозрачный корень на светлой сцене терялся
  const glass = own(whiteTooth(new THREE.MeshPhysicalMaterial({
    color: '#f7e8c8', emissive: '#c9a86a', emissiveIntensity: 0.12, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2,
    transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
  })))
  const body = new THREE.Mesh(geo, glass)
  body.renderOrder = 5
  tooth.add(body)

  // Кость — кусок альвеолярного отростка, как срез челюсти (2026-12-18, владелец: «не коробкой»): в поперечнике у гребня
  // узкий, книзу шире, дно скруглено; вдоль дуги — с запасом на ход зуба, торцы скруглены
  const boneW = halfW * 2 + shift * 2 + 0.9
  const crest = halfD + 0.14
  const wide = halfD + 0.42
  const bottom = apex - 0.42
  const boneGeo = keep(alongArch(profile([
    [crest, BONE_TOP], [crest + 0.12, BONE_TOP - 0.3], [wide, (BONE_TOP + bottom) / 2], [wide * 0.92, bottom + 0.32], [wide * 0.55, bottom + 0.04], [0, bottom],
  ]), boneW, 0.08))
  boneGeo.translate(shift / 2, 0, 0)
  const bone = own(ownBone(m.jawBone, 0.26))
  const boneMesh = new THREE.Mesh(boneGeo, bone)
  boneMesh.renderOrder = 6
  root.add(boneMesh)
  // Десна — валик над гребнем кости и вниз по её бокам (как на срезе челюсти), а не полоса
  const gumGeo = keep(alongArch(profile([
    [crest + 0.05, BONE_TOP + 0.1], [crest + 0.12, BONE_TOP - 0.02], [crest + 0.16, BONE_TOP - 0.2], [crest + 0.12, BONE_TOP - 0.27],
    [crest + 0.06, BONE_TOP - 0.15], [crest + 0.01, BONE_TOP - 0.01], [crest - 0.08, BONE_TOP + 0.02], [0, BONE_TOP + 0.03],
  ], [0, BONE_TOP + 0.15]), boneW, 0.05))
  gumGeo.translate(shift / 2, 0, 0)
  const gum = new THREE.Mesh(gumGeo, own(new THREE.MeshStandardMaterial({
    color: '#ff9db2', emissive: '#ff6f8f', emissiveIntensity: 0.22, roughness: 0.6, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
  })))
  gum.renderOrder = 7
  gum.userData.noFit = true
  root.add(gum)

  // Крупинки: перед корнем (по ходу) — кость, которая «растает»; позади — щель, где вырастет новая
  const grains = (side: 1 | -1): Grain[] => {
    const out: Grain[] = []
    let seed = 1
    for (let r = 0; r < ROWS; r++) {
      const edge = side > 0 ? right[r]! + GAP : left[r]! - GAP
      const z0 = zLo[r]! + 0.03, z1 = zHi[r]! - 0.03
      for (let k = 0; k < COLS; k++) {
        for (let j = 0; j < 4; j++) {
          seed = (seed * 16807) % 2147483647
          const jit = (seed / 2147483647 - 0.5) * 0.03
          // Стенка лунки: перед корнем — полоса в ход зуба и ещё WALL кости дальше; позади — WALL старой кости и щель,
          // которую освободит корень
          const x = side > 0 ? edge + ((k + 0.5) / COLS) * (shift + WALL) : edge - WALL + ((k + 0.5) / COLS) * (shift + WALL)
          out.push({ x: x + jit, y: rows[r]! + jit, z: z0 + ((j + 0.5) / 4) * (z1 - z0), edge, seed: seed / 2147483647 })
        }
      }
    }
    return out
  }
  const ahead = grains(1)
  const behind = grains(-1)
  const grainGeo = keep(new THREE.IcosahedronGeometry(0.036, 1))
  const grainMat = (glow: number) => own(new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: '#ffffff', emissiveIntensity: glow, transparent: true, opacity: 0.9 }))
  const aheadMesh = new THREE.InstancedMesh(grainGeo, grainMat(0.15), ahead.length)
  const behindMesh = new THREE.InstancedMesh(grainGeo, grainMat(0.2), behind.length)
  for (const im of [aheadMesh, behindMesh]) {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    im.renderOrder = 4
    im.userData.noFit = true
    root.add(im)
  }
  const boneColor = new THREE.Color('#6f9cf0')

  // Связки (периодонт): короткие нити от корня к кости по обе стороны; в конце — розовые, тянут назад
  const FIB = ROWS - 2
  const fiberPos = new Float32Array(FIB * 2 * 2 * 3)
  const fiberCol = new Float32Array(FIB * 2 * 2 * 3)
  const fiberGeo = keep(new THREE.BufferGeometry())
  fiberGeo.setAttribute('position', new THREE.BufferAttribute(fiberPos, 3))
  fiberGeo.setAttribute('color', new THREE.BufferAttribute(fiberCol, 3))
  // Цвет нитей — по вершинам: по ходу зуба связки сжаты (оранжевые), позади натянуты (светлые), в конце тянут назад (розовые)
  const fiberMat = own(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }))
  const fibers = new THREE.LineSegments(fiberGeo, fiberMat)
  fibers.renderOrder = 8
  fibers.userData.noFit = true
  root.add(fibers)

  // Брекет на щёчной стороне коронки и дуга через него (дуга длинная, стоит; зуб едет вдоль неё)
  const metal = own(new THREE.MeshPhysicalMaterial({ color: '#d4d9de', metalness: 1, roughness: 0.25 }))
  const bracketY = t.crownH * 0.45
  const bracket = new THREE.Group()
  const bz = halfD + 0.02
  bracket.add(new THREE.Mesh(keep(new RoundedBoxGeometry(0.34, 0.3, 0.1, 2, 0.035)), metal))
  const wing = new THREE.Mesh(keep(new THREE.BoxGeometry(0.4, 0.06, 0.07)), metal)
  wing.position.z = 0.05
  bracket.add(wing)
  bracket.position.set(0, bracketY, bz)
  tooth.add(bracket)
  const wire = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.026, 0.026, boneW + 1.2, 12)), own(new THREE.MeshPhysicalMaterial({ color: '#c9ced4', metalness: 1, roughness: 0.2 })))
  wire.rotation.z = Math.PI / 2
  wire.position.set(shift / 2, bracketY, bz + 0.07)
  wire.userData.noFit = true
  root.add(wire)

  // Стрелка силы — у коронки, по ходу движения
  const arrowMat = own(new THREE.MeshBasicMaterial({ color: PRESSURE, transparent: true, opacity: 0.95, depthTest: false }))
  const arrow = new THREE.Group()
  const shaft = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 12)), arrowMat)
  shaft.rotation.z = -Math.PI / 2
  shaft.position.x = 0.275
  const head = new THREE.Mesh(keep(new THREE.ConeGeometry(0.11, 0.24, 16)), arrowMat)
  head.rotation.z = -Math.PI / 2
  head.position.x = 0.67
  arrow.add(shaft, head)
  arrow.position.set(halfW + 0.12, top * 0.62, bz)
  arrow.renderOrder = 20
  arrow.userData.noFit = true
  tooth.add(arrow)

  // Ретейнер — тонкая проволока с языка по коронке (видна сквозь зуб)
  // Рисуем поверх зуба (прозрачный, после него): за полупрозрачной эмалью проволоку иначе не видно
  const retainer = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.028, 0.028, halfW * 2 + 0.5, 10)),
    own(new THREE.MeshPhysicalMaterial({ color: '#e3e8ee', metalness: 0.9, roughness: 0.25, emissive: '#9fb4c8', emissiveIntensity: 0.3, transparent: true, opacity: 0.95 })))
  retainer.renderOrder = 9
  retainer.rotation.z = Math.PI / 2
  retainer.position.set(0, t.crownH * 0.3, -halfD - 0.02)
  retainer.userData.noFit = true
  tooth.add(retainer)

  const player = createPlayer(DURATIONS, 2.2)
  const squeezed = new THREE.Color(), stretched = new THREE.Color()
  /** Последний кадр: шаг и где зуб, докуда рассосалась кость, докуда наросла новая — по ним ставим выноски. */
  let last = { step: 0, x: 0, reach: 0, fill: 0 }
  const mid = Math.round(ROWS * 0.45)
  /**
   * Точки выносок (порядок — MOVE_CALLOUTS): давление у стрелки, тающая кость перед корнем, новая — позади, связки,
   * ретейнер. На шаге видны только те, о которых он рассказывает (calloutsAt); остальные — null (скрыты).
   */
  function anchors(): (readonly [number, number, number] | null)[] {
    const on = calloutsAt(last.step)
    const front = zHi[mid]! + 0.05
    const pts: (readonly [number, number, number])[] = [
      [last.x + halfW + 0.85, top * 0.62, bz],
      [right[mid]! + GAP + last.reach + 0.06, rows[mid]!, front],
      [left[mid]! - GAP + last.fill * 0.5, rows[mid + 3]!, front],
      [left[3]! + last.x - 0.05, rows[3]!, front],
      [last.x - halfW * 0.3, t.crownH * 0.3, -halfD - 0.02],
    ]
    return pts.map((p, i) => (on[i] ? p : null))
  }
  const mtx = new THREE.Matrix4()
  const col = new THREE.Color()
  const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b)

  function draw(time: number) {
    const { step, k } = player.update(time)
    const s = movementAt(step, k)
    const x = s.shift * shift
    tooth.position.x = x
    // Брекет и дуга: появляются на первом шаге, уходят на последнем (снимают — ставят ретейнер)
    const on = s.braces
    bracket.visible = on > 0.01
    bracket.scale.setScalar(Math.max(0.01, on))
    wire.visible = on > 0.01
    wire.scale.set(Math.max(0.01, on), 1, Math.max(0.01, on))
    arrow.visible = s.force > 0.01
    arrow.scale.setScalar(0.6 + 0.4 * s.force + 0.06 * Math.sin(time * 5) * s.force)
    arrowMat.opacity = 0.95 * s.force
    retainer.visible = s.retainer > 0.01
    retainer.scale.set(Math.max(0.01, s.retainer), 1, 1)

    // Перед корнем: крупинка светится, когда корень подходит, и тает, когда он у неё. Позади — крупинка появляется
    // бирюзовой, когда корень ушёл, и становится костью
    const work = s.work
    ahead.forEach((g, i) => {
      const front = g.edge + Math.max(x, s.reach * shift)
      const d = g.x - front
      const gone = 1 - smooth(-0.02, 0.06, d)
      const warm = (1 - smooth(0.04, 0.22, d)) * work
      const sc = 1 - gone
      mtx.makeScale(sc, sc, sc).setPosition(g.x, g.y, g.z)
      aheadMesh.setMatrixAt(i, mtx)
      col.copy(boneColor).lerp(PRESSURE, Math.min(1, warm * (0.75 + 0.25 * Math.sin(time * 4 + g.seed * 6))))
      aheadMesh.setColorAt(i, col)
    })
    behind.forEach((g, i) => {
      // Корень ушёл на x — освободилась полоса [edge, edge + x]; кость растёт с отставанием
      const filled = s.fill * shift
      const d = g.edge + filled - g.x
      const grown = smooth(-0.03, 0.08, d)
      // Старая кость (до щели) — сразу кость; новая — бирюзовая, потом «созревает»
      const age = g.x < g.edge ? 1 : smooth(0.08, 0.4, d)
      mtx.makeScale(grown, grown, grown).setPosition(g.x, g.y, g.z)
      behindMesh.setMatrixAt(i, mtx)
      col.copy(FRESH).lerp(boneColor, age)
      behindMesh.setColorAt(i, col)
    })
    for (const im of [aheadMesh, behindMesh]) {
      im.instanceMatrix.needsUpdate = true
      if (im.instanceColor) im.instanceColor.needsUpdate = true
    }

    // Связки: от корня к кости. По ходу — сжаты и греются оранжевым, позади — натянуты; при «отдаче» тянут и розовеют
    let n = 0
    const pulse = 0.7 + 0.3 * Math.sin(time * 6)
    squeezed.copy(FIBER).lerp(PRESSURE, 0.8 * work)
    stretched.copy(FIBER).lerp(PULL, s.pull * pulse)
    for (let r = 1; r < ROWS - 1; r++) {
      const y = rows[r]!, z = (zLo[r]! + zHi[r]!) / 2 + 0.12
      const rootR = right[r]! + x, rootL = left[r]! + x
      const wallR = right[r]! + GAP + Math.max(x, s.reach * shift)
      const wallL = left[r]! - GAP + s.fill * shift
      fiberPos.set([rootR, y, z, wallR, y + 0.02, z, rootL, y, z, Math.min(wallL, rootL - 0.01), y + 0.02, z], n)
      fiberCol.set([squeezed.r, squeezed.g, squeezed.b, squeezed.r, squeezed.g, squeezed.b, stretched.r, stretched.g, stretched.b, stretched.r, stretched.g, stretched.b], n)
      n += 12
    }
    fiberGeo.getAttribute('position').needsUpdate = true
    fiberGeo.getAttribute('color').needsUpdate = true
    last = { step, x, reach: s.reach * shift, fill: s.fill * shift }
    return step
  }

  return {
    root,
    setPlan(_id: unknown, time: number) { player.start(time) },
    replay(time: number) { player.start(time) },
    stepTo(step: number, time: number) { player.go(step, time) },
    // Вполоборота со щеки и чуть сверху (2026-12-18): видно, что кость — объёмный отросток, а зуб едет вдоль дуги
    viewDir: () => new THREE.Vector3(0.42, 0.3, 1).normalize(),
    anchors,
    update: draw,
    dispose() {
      for (const g of geos) g.dispose()
      for (const x of mats) x.dispose()
      aheadMesh.dispose()
      behindMesh.dispose()
    },
  }
}
export type MovementScene = ReturnType<typeof createMovementScene>

/**
 * Поперечник отростка: правая половина [z, y] сверху вниз (центр — z = 0), левая — зеркально; apex — верхняя точка
 * между половинами (у десны — валик над гребнем). Гладкий контур — сплайн через точки.
 */
function profile(half: readonly (readonly [number, number])[], apex?: readonly [number, number]): THREE.Shape {
  const right = half.map(([z, y]) => new THREE.Vector2(z, y))
  const left = [...half].reverse().map(([z, y]) => new THREE.Vector2(-z, y))
  const pts = [...(apex ? [new THREE.Vector2(apex[0], apex[1])] : []), ...right, ...left.filter((p) => p.x !== 0)]
  // Замкнутый гладкий контур
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, 'centripetal')
  return new THREE.Shape(curve.getPoints(96).map((p) => new THREE.Vector2(p.x, p.y)))
}

/** Вытянуть поперечник вдоль дуги (ось x сцены) на длину len со скруглёнными торцами (bevel), по центру x = 0. */
function alongArch(shape: THREE.Shape, len: number, round: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: len - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelSegments: 4, curveSegments: 96 })
  // Выдавливание идёт по z; поворот на 90° вокруг y кладёт его вдоль x (z контура → −x… и x контура → z)
  g.rotateY(Math.PI / 2)
  g.computeBoundingBox()
  const bb = g.boundingBox!
  g.translate(-(bb.min.x + bb.max.x) / 2, 0, 0)
  g.computeVertexNormals()
  return g
}
