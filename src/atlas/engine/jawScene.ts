import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

import type { WisdomPosition } from '../content'
import { ALL_FDI, fdiToIndex, isUpper } from '../fdi'
import { anteriorShift, ease, upperSideShift, HINGE, lerpPose, lowerMotion, lowerPoint, poseOf, type BiteType, type JawPose } from '../geometry/bite'
import { shapeOf, toothPlacement, toothTip, WISDOM_BONE_TOP, WISDOM_NEIGHBOURS, WISDOM_POSES, WISDOM_SCALE, type JawShape } from '../geometry/jawModel'
import { WISDOM_BONE, WISDOM_CANAL_Y } from '../geometry/boneModel'
import { createLowerBone, createUpperBone, createWisdomCanal } from './boneScene'
import type { Materials } from './materials'
import { cloneSurface, applySurface } from './surface'

/**
 * Обе челюсти: 32 зуба на дуге и десна. Каждый зуб — своя сетка (index = fdiToIndex), чтобы выделять
 * его подсветкой и находить по нажатию (raycast — «луч» из камеры через точку экрана).
 */
export function createJawScene(m: Materials, shapes: Map<string, THREE.BufferGeometry>) {
  const root = new THREE.Group()
  // Верхняя челюсть стоит на месте, нижняя двигается целиком (смыкание, вид прикуса) — своя группа с матрицей
  const upperJaw = new THREE.Group()
  const lowerJaw = new THREE.Group()
  lowerJaw.matrixAutoUpdate = false
  root.add(upperJaw, lowerJaw)
  /** Места зубов и их исходная высота — передние зубы выдвигаются из десны по виду прикуса. */
  const places: { group: THREE.Group; x: number; y: number; z: number; upper: boolean }[] = []
  // Белый зуб + свечение пересвечивается в белый — поэтому выделенный зуб и сам бирюзовый
  const highlight = cloneSurface(m.toothJaw)
  highlight.color.set('#62d8cb')
  highlight.emissive.set('#0e8a80')
  // Свой материал зубов: на «КТ» он полупрозрачный, а m.toothJaw делят другие виды (брекеты, импланты)
  const toothMat = cloneSurface(m.toothJaw)
  // Каналы с пульпой (геометрия «форма:canal» из воркера) — красные, видны сквозь полупрозрачный зуб на «КТ»
  const canalMat = new THREE.MeshStandardMaterial({ color: '#ff2d4f', emissive: '#d0103a', emissiveIntensity: 0.9, roughness: 0.45 })
  const canals: THREE.Mesh[] = []
  const teeth: THREE.Mesh[] = []
  for (const fdi of ALL_FDI) {
    const p = toothPlacement(fdi)
    // Место на дуге — у группы; у самого зуба — свои наклоны и зеркало. Зеркало (масштаб −1 по x)
    // переворачивает и повороты вокруг y и z — поэтому у зеркального зуба их знак обратный
    const place = new THREE.Group()
    place.position.set(p.x, p.y, p.z)
    place.rotation.set(0, p.rotY, p.upper ? Math.PI : 0, 'YXZ')
    const flip = p.mirror ? -1 : 1
    const mesh = new THREE.Mesh(shapes.get(shapeOf(fdi)), toothMat)
    const canalGeo = shapes.get(`${shapeOf(fdi)}:canal`)
    if (canalGeo) {
      const c = new THREE.Mesh(canalGeo, canalMat)
      c.visible = false
      c.raycast = () => {}
      mesh.add(c)
      canals.push(c)
    }
    mesh.rotation.set(p.torque, flip * p.twist, flip * p.tip, 'YXZ')
    mesh.scale.set(flip * p.scale, p.scale, p.scale)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.fdi = fdi
    teeth[fdiToIndex(fdi)!] = mesh
    place.add(mesh)
    places.push({ group: place, x: p.x, y: p.y, z: p.z, upper: p.upper })
    ;(p.upper ? upperJaw : lowerJaw).add(place)
  }
  const gums = [gumGeometry(true, false, GUM_DEEP), gumGeometry(false, false, GUM_DEEP)]
  // Исходные вершины десны: при выдвижении передних зубов десна гнётся вместе с ними (тот же сдвиг по z)
  const gumBase = gums.map((g) => Float32Array.from(g.getAttribute('position').array))
  gums.forEach((geo, i) => {
    const mesh = new THREE.Mesh(geo, m.gumJaw)
    mesh.receiveShadow = true
    ;(i === 0 ? upperJaw : lowerJaw).add(mesh)
  })
  // Кость челюстей с каналом и нервом (нижняя) и пазухами (верхняя). Видна всегда, «как на КТ» (2026-12-16, по примеру
  // Diagnocat): над короткой десной — плотная цветная кость; с «Корнями» — прозрачная, внутри корни, нерв и пазухи
  const bones = [createUpperBone(m, true), createLowerBone(m, true)]
  bones.forEach((b, i) => {
    ;(i === 0 ? upperJaw : lowerJaw).add(b.root)
  })
  const inner = bones.flatMap((b) => b.pickable.filter((o) => o.material !== m.jawBone && o.material !== m.jawBoneUpper))
  // Кость всегда прозрачная, как на КТ (плотная фиолетовая «плита» над розовой десной смотрелась грубо, решение
  // владельца 2026-12-16): в обычном режиме — лёгкое стекло, с «Корнями» — плотнее, и видны нерв, каналы, пазухи
  const boneLook = (show: boolean) => {
    for (const mat of [m.jawBone, m.jawBoneUpper]) {
      mat.color.set(mat === m.jawBone ? '#6f9cf0' : '#b296f2')
      mat.roughness = 0.55
      mat.opacity = show ? 0.42 : 0.2
      mat.transparent = true
      mat.depthWrite = false
      mat.emissiveIntensity = show ? 0.45 : 0.3
      mat.needsUpdate = true
    }
    for (const o of inner) o.visible = show
  }
  boneLook(false)
  // Кость гнётся вместе с передними зубами, как десна: [геометрия, верхняя ли, исходные вершины]
  const bendable = [
    ...gums.map((g, i) => ({ geo: g, upper: i === 0, base: gumBase[i]! })),
    ...bones.flatMap((b, i) => b.bendable.map((g) => ({ geo: g, upper: i === 0, base: Float32Array.from(g.getAttribute('position').array) }))),
  ]
  const pickable = bones.flatMap((b) => b.pickable)
  let roots = false
  let selected: number | null = null

  // Положение челюстей: плавный переход from → to за `duration` секунд с момента `since`
  let bite: BiteType = 'normal'
  let closed = false
  let from: JawPose = poseOf(bite, closed)
  let to: JawPose = from
  let pose: JawPose = from
  let since = -10
  let duration = 0
  /** Сменили вид прикуса при сомкнутых зубах — по пути приоткрыть рот, чтобы зубы не проходили сквозь друг друга. */
  let reopen = 0
  let applied: JawPose | null = null

  const hinge = new THREE.Matrix4()
  const rot = new THREE.Matrix4()
  function apply(p: JawPose) {
    if (applied && (Object.keys(p) as (keyof JawPose)[]).every((k) => Math.abs(p[k] - applied![k]) < 1e-5)) return
    const eChanged = !applied || applied.eU !== p.eU || applied.eL !== p.eL || applied.cU !== p.cU
    applied = p
    const mo = lowerMotion(p)
    // Как lowerPoint: повернуть вокруг оси суставов, затем сдвинуть
    lowerJaw.matrix.makeTranslation(mo.dx, mo.dy + HINGE.y, mo.dz + HINGE.z)
      .multiply(rot.makeRotationY(mo.yaw))
      .multiply(rot.makeRotationX(mo.pitch))
      .multiply(hinge.makeTranslation(0, -HINGE.y, -HINGE.z))
    lowerJaw.matrixWorldNeedsUpdate = true
    if (!eChanged) return
    for (const t of places) {
      t.group.position.y = t.y + anteriorShift(t.z, t.upper, p)
      t.group.position.x = t.x + (t.upper ? upperSideShift(t.x, t.z, p) : 0)
    }
    bendable.forEach(({ geo, upper, base }) => {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute
      const arr = pos.array as Float32Array
      for (let v = 0; v < arr.length; v += 3) {
        arr[v + 1] = base[v + 1]! + anteriorShift(base[v + 2]!, upper, p)
        if (upper) arr[v] = base[v]! + upperSideShift(base[v]!, base[v + 2]!, p)
      }
      pos.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingBox()
      geo.computeBoundingSphere()
    })
  }
  apply(pose)

  function go(next: JawPose, time: number, seconds: number, viaOpen: boolean) {
    from = pose
    to = next
    since = time
    duration = seconds
    reopen = viaOpen ? Math.min(1, from.closed, to.closed) : 0
    if (seconds <= 0) { pose = to; apply(pose) }
  }

  return {
    root,
    teeth,
    /** Кость, нерв, пазуха — для нажатия; пусто, пока они скрыты (луч three.js видимость не проверяет). */
    pickable: () => (roots ? pickable : []),
    select(fdi: number | null) {
      if (selected != null) teeth[selected]!.material = toothMat
      selected = fdi == null ? null : fdiToIndex(fdi)
      if (selected != null) teeth[selected]!.material = highlight
    },
    /** Корни видны сквозь полупрозрачную десну, вместе с ними — кость челюстей, канал с нервом и пазухи. */
    setRoots(show: boolean) {
      roots = show
      boneLook(show)
      // На «КТ» десны почти нет (розовая рядом с цветной костью — «два цвета», владелец 2026-12-16): лишь намёк у шеек
      m.gumJaw.transparent = show
      m.gumJaw.opacity = show ? 0.08 : 1
      m.gumJaw.depthWrite = !show
      m.gumJaw.needsUpdate = true
      // Зубы полупрозрачные — внутри красные каналы, как на снимке КТ
      toothMat.transparent = show
      toothMat.opacity = show ? 0.62 : 1
      toothMat.needsUpdate = true
      for (const c of canals) c.visible = show
    },
    /** Вид прикуса; animate = false — сразу в конечное положение (без анимаций в системе). */
    setBite(next: BiteType, time: number, animate: boolean) {
      if (next === bite) return
      const wasClosed = pose.closed > 0.5
      bite = next
      go(poseOf(bite, closed), time, animate ? 1.1 : 0, wasClosed && closed)
    },
    setClosed(next: boolean, time: number, animate: boolean) {
      if (next === closed) return
      closed = next
      go(poseOf(bite, closed), time, animate ? 0.9 : 0, false)
    },
    /** Идёт ли движение (тени пересчитывать каждый кадр). */
    moving(time: number) {
      return time - since < duration + 0.05
    },
    /**
     * Где метка зуба сейчас: над коронкой; у сомкнутых зубов коронку закрывает другая челюсть — тогда над шейкой,
     * на десне.
     */
    labelPoint(fdi: number): [number, number, number] {
      const [x, y, z] = toothTip(fdi)
      const p = toothPlacement(fdi)
      const upper = isUpper(fdi)
      const shift = anteriorShift(p.z, upper, pose)
      // Над шейкой — со стороны десны (у верхнего зуба выше, у нижнего ниже)
      const gumY = upper ? p.y + 0.32 : p.y - 0.32
      const at: [number, number, number] = [x + (upper ? upperSideShift(p.x, p.z, pose) : 0), y + (gumY - y) * pose.closed + shift, z]
      return upper ? at : lowerPoint(at, pose)
    },
    /** Где сейчас точка модели (метка кости, нерва): нижняя челюсть (y < 0) двигается при смыкании. */
    livePoint(at: readonly [number, number, number]): [number, number, number] {
      return at[1] < 0 ? lowerPoint(at, pose) : [at[0], at[1], at[2]]
    },
    /** На время подгонки камеры — раскрытое положение: смыкание и вид прикуса не двигают камеру. */
    withFitPose<T>(fn: () => T): T {
      const keep = pose
      apply(poseOf('normal', false))
      root.updateMatrixWorld(true)
      try { return fn() } finally { apply(keep); root.updateMatrixWorld(true) }
    },
    update(time: number) {
      highlight.emissiveIntensity = 0.25 + 0.2 * Math.sin(time * 4)
      if (duration > 0 && time - since <= duration + 0.05) {
        const k = ease((time - since) / duration)
        pose = lerpPose(from, to, k)
        if (reopen) pose.closed = Math.max(0, pose.closed - 0.75 * reopen * Math.sin(Math.PI * Math.min(1, (time - since) / duration)))
        apply(pose)
      } else if (pose !== to) {
        pose = to
        apply(pose)
      }
    },
    dispose() {
      for (const g of gums) g.dispose()
      for (const b of bones) b.dispose()
      highlight.dispose()
      toothMat.dispose()
      canalMat.dispose()
    },
  }
}
export type JawScene = ReturnType<typeof createJawScene>

/** Половина ширины десны (к щеке и к языку) у зуба формы — в единицах масштаба зуба. */
const GUM_HALF: Record<JawShape, number> = {
  incisorUpperCentral: 0.62, incisorUpperLateral: 0.66, incisorLower: 0.85, canineUpper: 0.78, canineLower: 0.82,
  premolarUpper: 0.84, premolarLower: 0.82, molarUpper: 0.92, molarLower: 0.9,
}

/**
 * Десна — «валик» вдоль дуги: сечение (к щеке, сверху над шейками, к языку) протягиваем по дуге с обеих
 * сторон. Между зубами край десны выше — межзубные сосочки, как у настоящей десны.
 */
/** @param flat беззубая челюсть: без межзубных сосочков — ровный валик (вид «Импланты»). */
/** Десна «Челюсти» короче (доля глубины ниже края десны): выше — кость «как на КТ». */
const GUM_DEEP = 0.5

/** Высота сосочка (фестона) у зуба по номеру 1…8: резцы и клык — выше, моляры — ниже. */
const SCALLOP = [0, 0.34, 0.32, 0.3, 0.24, 0.22, 0.17, 0.15, 0.14] as const

/** deep < 1 — десна ниже (короче к переходной складке): на «Челюсти» под ней видна кость «как на КТ». */
export function gumGeometry(upper: boolean, flat = false, deep = 1): THREE.BufferGeometry {
  const q = upper ? [1, 2] : [4, 3]
  // Соседние зубы по порядку вдоль дуги: правая сторона (от 8 к 1), затем левая (от 1 к 8)
  const order = [...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => q[0]! * 10 + n), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => q[1]! * 10 + n)]
  const P = order.map((n) => toothPlacement(n))
  // Сечение: (n — от середины валика к щеке, d — от шейки вглубь челюсти)
  const profile = smoothProfile(([[0.7, 1.75], [0.98, 1.15], [1.03, 0.4], [0.82, -0.08], [0.3, -0.12], [-0.3, -0.12], [-0.8, -0.08], [-0.99, 0.4], [-0.96, 1.15], [-0.68, 1.75]] as [number, number][])
    .map(([n, d]): [number, number] => [n, d > 0.4 ? 0.4 + (d - 0.4) * deep : d]))
  const verts: number[] = []
  const colors: number[] = []
  const rows: number[] = []
  const samples = 20
  let rowCount = 0
  for (let t = 0; t < P.length; t++) {
    const p = P[t]!
    const halfOf = (i: number) => GUM_HALF[shapeOf(order[i]!)] * P[i]!.scale * 0.36
    for (let k = 0; k < samples; k++) {
      // Положение внутри зуба: −0.5…0.5 по его ширине
      const f = k / samples - 0.5
      const next = P[t + 1]
      const prev = P[t - 1]
      // Точка дуги: между центром зуба и соседями
      const neighbour = f >= 0 ? next : prev
      const a = Math.abs(f)
      // Ширина валика — плавно между соседями, иначе на стыке зубов видны вертикальные «рёбра»
      const ni = f >= 0 ? t + 1 : t - 1
      const half = ni >= 0 && ni < P.length ? halfOf(t) + (halfOf(ni) - halfOf(t)) * a : halfOf(t)
      const base = neighbour
        ? { x: p.x + (neighbour.x - p.x) * a, z: p.z + (neighbour.z - p.z) * a, y: p.y + (neighbour.y - p.y) * a }
        : { x: p.x, z: p.z, y: p.y }
      // Нормаль наружу: от центра дуги
      const along = neighbour ? new THREE.Vector2(neighbour.x - p.x, neighbour.z - p.z).multiplyScalar(f >= 0 ? 1 : -1).normalize() : new THREE.Vector2(Math.cos(p.rotY), -Math.sin(p.rotY))
      let nx = -along.y, nz = along.x
      // Центр дуги — примерно (0, −3.2): нормаль должна смотреть от него
      if (nx * base.x + nz * (base.z + 3.2) < 0) { nx = -nx; nz = -nz }
      // Живая десна (2026-12-16, по примеру 3D у Diagnocat): край — фестоном вокруг каждого зуба, между зубами —
      // острый сосочек; у передних зубов фестон выше, у моляров ниже. Высота плавно переходит к соседу — без шва
      const scallopOf = (i: number) => SCALLOP[Math.min(8, order[i]! % 10)]!
      const h = ni >= 0 && ni < P.length ? scallopOf(t) + (scallopOf(ni) - scallopOf(t)) * a : scallopOf(t)
      const papilla = flat ? 0 : h * Math.pow(0.5 - 0.5 * Math.cos(Math.PI * 2 * a), 1.4)
      // Над корнем снаружи — валик (возвышение лунки), между корнями — ложбинка
      const ridge = flat ? 0 : 0.07 * Math.cos(Math.PI * 2 * a)
      for (const [pn, pd] of profile) {
        // Сосочек поднимаем у края десны (верх сечения), к переходной складке — на нет
        const d = pd - papilla * Math.max(0, 1 - Math.max(pd, 0) / 0.7)
        const y = upper ? base.y + d : base.y - d
        const bulge = pn > 0 ? 1 + ridge * Math.min(1, Math.max(pd, 0) / 0.4) * Math.max(0, 1 - Math.max(pd - 1, 0)) : 1
        verts.push(base.x + nx * pn * half * 2 * bulge, y, base.z + nz * pn * half * 2 * bulge)
        colors.push(...gumColor(d))
      }
      rows.push(rowCount++)
    }
  }
  const idx: number[] = []
  const w = profile.length
  for (let r = 0; r < rowCount - 1; r++) {
    for (let c = 0; c < w - 1; c++) {
      const a = r * w + c, b = a + 1, d = a + w, e = d + 1
      idx.push(a, d, b, b, d, e)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/**
 * Цвет десны по глубине от края (d): свободный край и сосочки светлее и розовее, прикреплённая десна —
 * коралловая, ниже переходной складки слизистая краснее (там тонкий эпителий и сосуды ближе).
 */
const GUM_STOPS: readonly (readonly [number, number, number, number])[] = [
  // Насыщеннее, «коралловее» (2026-12-16): прежняя бледно-розовая десна выглядела пластиковой
  [-0.1, 0.93, 0.6, 0.6], [0.12, 0.88, 0.48, 0.5], [0.75, 0.84, 0.4, 0.43], [1.2, 0.74, 0.29, 0.35], [1.8, 0.66, 0.24, 0.3],
]
function gumColor(d: number): [number, number, number] {
  let i = 0
  while (i < GUM_STOPS.length - 2 && d > GUM_STOPS[i + 1]![0]) i++
  const a = GUM_STOPS[i]!, b = GUM_STOPS[i + 1]!
  const t = Math.min(1, Math.max(0, (d - a[0]) / (b[0] - a[0])))
  const c = (k: 1 | 2 | 3) => (a[k] + (b[k] - a[k]) * t) ** 2.2
  return [c(1), c(2), c(3)]
}

/** Сечение десны сглаживаем (Чайкин): без острых углов свет ложится ровно, без «граней». */
function smoothProfile(points: [number, number][]): [number, number][] {
  let pts = points
  for (let r = 0; r < 2; r++) {
    const next: [number, number][] = [pts[0]!]
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75])
    }
    next.push(pts[pts.length - 1]!)
    pts = next
  }
  return pts
}

/**
 * Сцена «зуб мудрости»: участок нижней челюсти сбоку — 46, 47 и 48 в полупрозрачной кости
 * (как на снимке, видны корни), под корнями — канал с нижнечелюстным нервом. Положение 48 и высота канала
 * меняются плавно.
 */
export function createWisdomScene(m: Materials, shapes: Map<string, THREE.BufferGeometry>) {
  const root = new THREE.Group()
  const molar = shapes.get('molarLower')!
  const geos: THREE.BufferGeometry[] = []
  for (const n of WISDOM_NEIGHBOURS) {
    const t = new THREE.Mesh(molar, m.toothJaw)
    t.position.set(n.x, 0, 0)
    t.scale.setScalar(n.fdi === 47 ? 0.94 : 1)
    t.castShadow = true
    root.add(t)
  }
  const wisdomMat = cloneSurface(m.toothJaw)
  wisdomMat.color.set('#a6eae2')
  wisdomMat.emissive.set('#0e8a80')
  const wisdom = new THREE.Mesh(molar, wisdomMat)
  wisdom.scale.setScalar(WISDOM_SCALE)
  wisdom.castShadow = true
  root.add(wisdom)

  // Кость глубже корней: под ними — канал с нервом (у положения «в кости» он ниже всего)
  const { x0, x1, height, depth } = WISDOM_BONE
  const boneGeo = new RoundedBoxGeometry(x1 - x0, height, depth, 4, 0.18)
  boneGeo.translate((x0 + x1) / 2, WISDOM_BONE_TOP - height / 2, 0)
  const gumGeo = new RoundedBoxGeometry(x1 - x0 + 0.06, 0.34, depth + 0.06, 4, 0.15)
  gumGeo.translate((x0 + x1) / 2, WISDOM_BONE_TOP + 0.02, 0)
  geos.push(boneGeo, gumGeo)
  // У коробки-десны нет цвета по вершинам — свой однотонный цвет
  const gumMat = applySurface(m.gumJaw.clone(), { kind: 'gum', sss: 0.6, sssColor: '#ff7a70' })
  gumMat.vertexColors = false
  gumMat.color.set('#d9757c')
  gumMat.transparent = true
  gumMat.opacity = 0.7
  gumMat.depthWrite = false
  const bone = new THREE.Mesh(boneGeo, m.boneGlass)
  const gum = new THREE.Mesh(gumGeo, gumMat)
  bone.renderOrder = 2
  gum.renderOrder = 3
  root.add(bone, gum)
  const canal = createWisdomCanal(m)
  root.add(canal.root)

  type Pose = { x: number; y: number; tilt: number; canal: number }
  const poseOfPos = (pos: WisdomPosition): Pose => ({ ...WISDOM_POSES[pos], canal: WISDOM_CANAL_Y[pos] })
  let from = poseOfPos('vertical')
  let to = from
  let since = -10
  let current = from
  const place = (p: Pose) => {
    current = p
    wisdom.position.set(p.x, p.y, 0)
    wisdom.rotation.set(0, 0, p.tilt)
    canal.root.position.y = p.canal
  }
  place(to)

  return {
    root,
    setPosition(pos: WisdomPosition, time: number) {
      from = current
      to = poseOfPos(pos)
      since = time
    },
    update(time: number) {
      const k = Math.min(1, (time - since) / 0.9)
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
      place({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, tilt: from.tilt + (to.tilt - from.tilt) * e, canal: from.canal + (to.canal - from.canal) * e })
      wisdomMat.emissiveIntensity = 0.15 + 0.12 * Math.sin(time * 3)
    },
    dispose() {
      for (const g of geos) g.dispose()
      canal.dispose()
      wisdomMat.dispose()
      gumMat.dispose()
    },
  }
}
export type WisdomScene = ReturnType<typeof createWisdomScene>
