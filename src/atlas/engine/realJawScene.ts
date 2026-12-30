import * as THREE from 'three'

import { ALL_FDI, fdiToIndex, indexToFdi, isUpper } from '../fdi'
import { anteriorShift, BITE_POSES, ease, HINGE, lerpPose, lowerMotion, lowerPoint, poseOf, upperSideShift, type BiteType, type JawPose } from '../geometry/bite'
import { primaryMatrix, primaryShape, primaryTooth, REAL_JAW_NERVE, REAL_JAW_SINUS, realTooth, type RealMesh } from '../geometry/realJaw'
import { canalLines, evenEnamel, evenGum, evenGumMaterial, evenNerve, evenTooth, evenToothGeometry } from './evenParts'
import { anatomicLowerBone } from './anatomyBone'
import type { Materials } from './materials'
import { cropBy, realGeometry, realToothGeometry, taperedTube, whiten } from './realParts'
import { cloneSurface } from './surface'

/**
 * Как покрасить зуб на «3D-карте пациента» (2026-12-17, шаг 2 «3D как у Diagnocat»): цвет по зубной карте, металл —
 * коронка/имплант, hidden — зуба нет, canals — каналы этого зуба видны всегда (лечили каналы).
 */
export interface JawPaint {
  color: string
  metal?: boolean
  /** Стоит имплант: в «Корнях» вместо корня виден винт. */
  implant?: boolean
  hidden?: boolean
  canals?: boolean
  /** Слой «3D-карты» (шаг 3, фишки «Пломбы и коронки», «Каналы»…): зуб не из слоя — бледное стекло, без цвета и каналов (и в «Корнях»). */
  faded?: boolean
  /** На месте стоит молочный зуб (ребёнок, сменный или молочный прикус): меньше, на местах 4–5 — молочный моляр. */
  primary?: boolean
  /** Слой «Каналы»: зуб стеклянный, внутри видны каналы (остальные зубы с «Корнями» плотные). */
  glass?: boolean
}

/**
 * «Челюсть» на настоящей анатомии (BodyParts3D, 2026-12-16): нижняя и верхняя челюсть с нёбом и 28 зубов на своих
 * местах (модель scripts/jaw-real.mjs), «восьмёрки» — копии «семёрок». Тот же интерфейс, что у процедурной сцены
 * (jawScene.ts): смыкание и виды прикуса двигают нижнюю челюсть вокруг суставов и выдвигают передние зубы.
 *
 * even — «Для пациента»: ровные зубы в розовой десне, а «Корни, каналы и нерв» — та же челюсть насквозь: прозрачная десна, корни, каналы
 * и нерв. Настоящий череп с костью и пазухами там был, но смотрелся мешаниной (владелец, 2026-12-30: «вот такое не пойдёт»).
 *
 * clean — вид для сайта, на светлом фоне (владелец, 2026-12-25: «не очень смотрится»). Там «КТ» выходила мешаниной: сквозь
 * прозрачные зубы и кость просвечивали все слои сразу. Поэтому зубы — целые и белые, без красных каналов; у кости видна
 * только ближняя поверхность, край среза верхней растворяется, канал с нервом — цельный, с круглым концом.
 */
export function createRealJawScene(m: Materials, meshes: Map<string, RealMesh>, { clean = false, even = false }: { clean?: boolean; even?: boolean } = {}) {
  // even — ровная челюсть с розовой десной вместо кости: те же движения и подписи, другая модель (meshes — из even.glb)
  const toothOf = even ? evenTooth : realTooth
  const root = new THREE.Group()
  const upperJaw = new THREE.Group()
  const lowerJaw = new THREE.Group()
  lowerJaw.matrixAutoUpdate = false
  root.add(upperJaw, lowerJaw)
  const geos: THREE.BufferGeometry[] = []
  const geometry = (mesh: RealMesh) => { const g = realGeometry(mesh); geos.push(g); return g }

  // ---------- зубы ----------
  const toothMat = even ? evenEnamel() : cloneSurface(m.toothJaw)
  // Каналы — ярко-красные и заметные, как на 3D по КТ (владелец: «каналы красными, как в Diagnocat»)
  const canalMat = new THREE.MeshStandardMaterial({ color: '#ff1f45', emissive: '#ff0a35', emissiveIntensity: 1.25, roughness: 0.35 })
  const teeth: THREE.Mesh[] = []
  const canals: THREE.Mesh[] = []
  /** Каналы по индексу зуба — на 3D-карте у леченых каналов они видны и без «Корни, кость и нерв». */
  const canalsOf: THREE.Mesh[][] = []
  /** Места зубов: группа (её двигают виды прикуса), шейка и верхний ли. */
  const places: { group: THREE.Group; neck: [number, number, number]; upper: boolean }[] = []
  /** Тело зуба внутри места: у молочного — матрица молочного зуба (меньше, у моляров ещё и форма «шестёрки»). */
  const bodies: THREE.Group[] = []
  const tubeGeos: THREE.BufferGeometry[][] = []
  /** Ровная челюсть: зубы с корнями целиком — для «Корни, каналы и нерв». */
  const wholeGeo: THREE.BufferGeometry[] = []
  for (const fdi of ALL_FDI) {
    const t = toothOf(fdi)
    if (!t) continue
    const geo = even ? evenToothGeometry(fdi, meshes) : whiten(realToothGeometry(fdi, meshes))
    if (!geo) continue
    geos.push(geo)
    const mesh = new THREE.Mesh(geo, toothMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.fdi = fdi
    mesh.renderOrder = 3
    const group = new THREE.Group()
    const body = new THREE.Group()
    body.matrixAutoUpdate = false
    body.add(mesh)
    group.add(body)
    bodies[fdiToIndex(fdi)!] = body
    let lines = t.canals.map((line) => line.map((p) => new THREE.Vector3(...p)))
    if (even) {
      const whole = evenToothGeometry(fdi, meshes, true)!
      geos.push(whole)
      wholeGeo[fdiToIndex(fdi)!] = whole
      lines = canalLines(whole.getAttribute('position').array, t.neck, isUpper(fdi) ? -1 : 1, t.rootLen, t.crownH)
    }
    for (const line of lines) {
      if (line.length < 2) continue
      const curve = new THREE.CatmullRomCurve3(line, false, 'centripetal')
      const tube = new THREE.Mesh(taperedTube(curve, 0.055, 0.022), canalMat)
      geos.push(tube.geometry)
      tube.visible = false
      tube.raycast = () => {}
      tube.renderOrder = 5
      body.add(tube)
      canals.push(tube)
      ;(canalsOf[fdiToIndex(fdi)!] ??= []).push(tube)
      ;(tubeGeos[fdiToIndex(fdi)!] ??= []).push(tube.geometry)
    }
    teeth[fdiToIndex(fdi)!] = mesh
    places.push({ group, neck: t.neck, upper: isUpper(fdi) })
    ;(isUpper(fdi) ? upperJaw : lowerJaw).add(group)
  }

  // ---------- молочные зубы ----------
  // Своих моделей нет: на местах 1–3 — тот же зуб меньше (та же сетка, другая матрица тела); на местах 4–5 — сетка
  // «шестёрки» той же четверти и её каналы (свои трубки, общие геометрии). Матрица — primaryMatrix (realJaw.ts).
  const primary: { matrix: THREE.Matrix4; geo: THREE.BufferGeometry; canals: THREE.Mesh[] }[] = []
  for (const fdi of ALL_FDI) {
    const i = fdiToIndex(fdi)!
    const shape = primaryShape(fdi)
    const arr = primaryMatrix(fdi)
    const own = teeth[i]
    const src = shape && teeth[fdiToIndex(shape.from)!]
    if (even || !shape || !arr || !own || !src) continue
    let tubes = canalsOf[i] ?? []
    if (shape.from !== fdi) {
      tubes = (tubeGeos[fdiToIndex(shape.from)!] ?? []).map((g) => {
        const tube = new THREE.Mesh(g, canalMat)
        tube.visible = false
        tube.raycast = () => {}
        tube.renderOrder = 5
        bodies[i]!.add(tube)
        canals.push(tube)
        return tube
      })
    }
    primary[i] = { matrix: new THREE.Matrix4().fromArray(arr), geo: src.geometry, canals: tubes }
  }
  const ownGeo = teeth.map((t) => t?.geometry)
  /** Молочный ли сейчас зуб на месте i (по карте) — тело, сетка и каналы этого места. */
  const isPrimary = (i: number) => Boolean(primary[i] && chart?.get(indexToFdi(i)!)?.primary)
  const canalsAt = (i: number) => (isPrimary(i) ? primary[i]!.canals : canalsOf[i] ?? [])

  // ---------- кости, нерв, пазухи ----------
  // Верхняя челюсть — до пазухи: лобные отростки к носу вытягивали кадр вверх, и зубы выходили мелкими
  const gumMat = even ? evenGumMaterial() : null
  const maxillaGeo = even ? evenGum(true, meshes) : cropBy(geometry(meshes.get('maxilla')!), (_x, y) => y < 4.75)
  const mandibleGeo = even ? evenGum(false, meshes) : geometry(meshes.get('mandible')!)
  geos.push(maxillaGeo, mandibleGeo)
  const maxilla = new THREE.Mesh(maxillaGeo, gumMat ?? m.jawBoneUpper)
  const mandible = new THREE.Mesh(mandibleGeo, gumMat ?? m.jawBone)
  for (const b of [maxilla, mandible]) {
    b.userData.part = 'jawbone'
    b.renderOrder = 4
  }
  upperJaw.add(maxilla)
  lowerJaw.add(mandible)
  // Ровная челюсть: кость под прозрачной десной — только с «Корнями» (look), костного цвета; край темнее — форма читается
  const evenBone = even ? new THREE.Mesh(anatomicLowerBone(), m.jawBone) : null
  if (evenBone) {
    geos.push(evenBone.geometry)
    evenBone.userData.part = 'jawbone'
    evenBone.renderOrder = 4
    m.jawBone.color.set('#d9b36c')
    m.jawBone.emissive.set('#8a6420')
    m.jawBone.emissiveIntensity = 0.15
    m.jawBone.opacity = 0.42
    lowerJaw.add(evenBone)
  }
  // Чистый вид: сначала кость пишет только глубину — потом рисуется один ближний слой, а не все стенки друг на друге
  const depthMat = clean ? new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }) : null
  // У верхней — только ниже среза: там, где кость уже растворилась, она не должна ничего загораживать
  const upperDepth = depthMat?.clone() ?? null
  if (upperDepth) upperDepth.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 3.3)]
  const lowerBone = clean ? cleanBone('#8db4ea', '#3f74cf') : m.jawBone
  const upperBone = clean ? cleanBone('#b3b6ef', '#6a6fd0', [3.0, 4.5]) : m.jawBoneUpper
  if (depthMat && upperDepth) {
    maxilla.material = upperBone
    mandible.material = lowerBone
    // Нижняя — первой: ветвь за верхней челюстью остаётся видна сквозь неё
    mandible.renderOrder = 3.2
    for (const b of [maxilla, mandible]) {
      const depth = new THREE.Mesh(b.geometry, b === maxilla ? upperDepth : depthMat)
      depth.renderOrder = b.renderOrder - 0.1
      depth.raycast = () => {}
      b.add(depth)
    }
  }
  // Ровная челюсть: нерв жёлтый и толще настоящего — иначе на телефоне его не видно; канал — лёгкой дымкой вокруг
  const nerveMat = even ? new THREE.MeshStandardMaterial({ color: '#ffc21a', emissive: '#e08a00', emissiveIntensity: 0.5, roughness: 0.4 }) : m.nerve
  const canalMatOuter = clean ? new THREE.MeshStandardMaterial({ color: '#f0566a', emissive: '#d8324a', emissiveIntensity: 0.35, roughness: 0.4 }) : m.canal
  const inner: THREE.Mesh[] = []
  for (const all of even ? [evenNerve('left'), evenNerve('right')] : [REAL_JAW_NERVE.left, REAL_JAW_NERVE.right].map((side) => side.map((p) => new THREE.Vector3(p[0], p[1], p[2])))) {
    const pts = clean ? insideBone(all, mandible) : all
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
    // Нерв длиннее канала: выходит из подбородочного отверстия к губе
    const last = pts[pts.length - 1]!, prev = pts[pts.length - 2]!
    const out = last.clone().add(last.clone().sub(prev).normalize().multiplyScalar(0.35)).add(new THREE.Vector3(0, 0.15, 0))
    const nerveCurve = new THREE.CatmullRomCurve3([...pts, out], false, 'centripetal')
    const canal = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, clean ? 0.12 : even ? 0.17 : 0.15, clean ? 20 : 12, false), canalMatOuter)
    const nerve = new THREE.Mesh(new THREE.TubeGeometry(nerveCurve, 96, even ? 0.11 : 0.07, 10, false), nerveMat)
    canal.renderOrder = 1
    if (clean) {
      // Начало канала в ветви — круглое, а не обрубок трубки
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), canalMatOuter)
      cap.position.copy(pts[0]!)
      cap.userData.part = 'nerve'
      geos.push(cap.geometry); inner.push(cap); lowerJaw.add(cap)
    }
    for (const o of [canal, nerve]) { o.userData.part = 'nerve'; geos.push(o.geometry); inner.push(o); lowerJaw.add(o) }
  }
  const sphere = new THREE.SphereGeometry(1, 28, 18)
  geos.push(sphere)
  for (const s of even ? [] : [REAL_JAW_SINUS.left, REAL_JAW_SINUS.right]) {
    const mesh = new THREE.Mesh(sphere, m.sinus)
    mesh.position.set(s.center[0]!, s.center[1]!, s.center[2]!)
    mesh.scale.set(s.radii[0]!, s.radii[1]!, s.radii[2]!)
    mesh.userData.part = 'sinus'
    mesh.renderOrder = 1
    inner.push(mesh)
    upperJaw.add(mesh)
  }
  // Кадр «вид целиком» — по зубам и костям: пазухи выше обрезанной кости и хвост нерва раздували его, и с галочкой
  // «Корни, кость и нерв» челюсть становилась мельче (владелец, 2026-12-16)
  for (const o of [...inner, ...canals]) o.userData.noFit = true
  // Десну не нажимают: про неё рассказывает «Зуб в разрезе»
  const pickable = evenBone ? [evenBone, ...inner] : [maxilla, mandible, ...inner]

  /**
   * Вид: обычный — кость плотнее, зубы целые; «КТ» — всё прозрачнее, внутри каналы, нерв, пазухи. У ровной челюсти прозрачна
   * только десна: зубы с корнями плотные (владелец 2026-12-30: «а то и зубов не особо видно»).
   */
  const look = (ct: boolean) => {
    // Цвет — слоновая кость, как у «Имплантов»; синяя и сиреневая «как на КТ» на светлом фоне смотрелась чужой (2026-12-30)
    for (const mat of clean || even ? [] : [m.jawBone, m.jawBoneUpper]) {
      mat.color.set('#f3d9a8')
      mat.emissive.set('#d9b778')
      mat.roughness = 0.7
      mat.transparent = true
      mat.depthWrite = false
      mat.opacity = ct ? 0.3 : 0.62
      mat.emissiveIntensity = ct ? 0.45 : 0.35
      mat.needsUpdate = true
    }
    for (const mat of [toothMat, ...paintMats.values(), ...(selMat ? [selMat] : [])]) glass(mat, ct && !clean && !even)
    for (const o of inner) o.visible = ct
    if (evenBone) evenBone.visible = ct
    if (gumMat) {
      gumMat.transparent = ct
      gumMat.depthWrite = !ct
      gumMat.opacity = ct ? 0.1 : 1
      gumMat.needsUpdate = true
    }
    paintTeeth()
  }
  /** Зуб в КТ — полупрозрачный и не пишет глубину: красные каналы рисуются поверх эмали изнутри зуба, ярко. */
  const glass = (mat: THREE.MeshPhysicalMaterial, ct: boolean) => {
    const faded = Boolean(mat.userData.faded)
    mat.transparent = ct || faded
    mat.opacity = faded ? (ct ? 0.1 : 0.16) : ct ? 0.5 : 1
    mat.depthWrite = !ct && !faded
    mat.needsUpdate = true
  }

  // ---------- 3D-карта пациента ----------
  let chart: ReadonlyMap<number, JawPaint> | null = null
  /** Материал на каждый цвет карты (кариес, пломба…) — общий для всех зубов этого цвета. */
  const paintMats = new Map<string, THREE.MeshPhysicalMaterial>()
  /** Выбранный зуб — копия его материала с пульсирующим свечением (цвет карты остаётся виден). */
  let selMat: THREE.MeshPhysicalMaterial | null = null
  const matOf = (fdi: number): THREE.MeshPhysicalMaterial => {
    const p = chart?.get(fdi)
    if (!p) return toothMat
    const key = p.faded ? 'faded' : `${p.color}|${p.metal ? 1 : 0}`
    let mat = paintMats.get(key)
    if (!mat) {
      mat = cloneSurface(toothMat)
      if (p.faded) {
        // Не из выбранного слоя — бледное стекло: форма челюсти видна, цвет не отвлекает
        mat.userData.faded = true
        mat.color.set('#dfe9f0')
        mat.emissive.set('#9fb4c4')
        mat.emissiveIntensity = 0.12
        mat.vertexColors = false
      }
      else {
        mat.color.set(p.color)
        // Своё свечение тем же цветом: на тёмном фоне цвет читается и в тени
        mat.emissive.set(p.color)
        mat.emissiveIntensity = p.metal ? 0.08 : 0.22
        if (p.metal) { mat.metalness = 0.85; mat.roughness = 0.28; mat.vertexColors = false }
      }
      glass(mat, roots && !even)
      paintMats.set(key, mat)
    }
    return mat
  }
  function paintTeeth() {
    selMat?.dispose()
    selMat = null
    for (const fdi of ALL_FDI) {
      const i = fdiToIndex(fdi)!
      const mesh = teeth[i]
      if (!mesh) continue
      const p = chart?.get(fdi)
      // Зуба нет — не рисуем, но место нажимается: «Зуб 36 — удалён»
      mesh.visible = !p?.hidden
      const kid = isPrimary(i)
      const body = bodies[i]!
      if (kid) body.matrix.copy(primary[i]!.matrix)
      else body.matrix.identity()
      body.matrixWorldNeedsUpdate = true
      mesh.geometry = kid ? primary[i]!.geo : (roots && wholeGeo[i]) || ownGeo[i]!
      for (const c of [...(canalsOf[i] ?? []), ...(primary[i]?.canals ?? [])]) c.visible = false
      let mat = matOf(fdi)
      if (i === selected) {
        selMat = cloneSurface(mat)
        // Выбранный зуб не из слоя — не бледный: его видно бирюзой, как незакрашенный
        selMat.userData.faded = false
        if (mat === toothMat || mat.userData.faded) { selMat.color.set('#62d8cb'); selMat.emissive.set('#0e8a80') }
        else selMat.emissive.copy(mat.color)
        glass(selMat, roots && !even)
        mat = selMat
      }
      mesh.material = mat
      for (const c of canalsAt(i)) c.visible = !p?.hidden && !p?.faded && ((roots && !clean && !even) || Boolean(p?.canals))
    }
  }

  // ---------- движение ----------
  // Модель уже в прикусе «правильный»: виды прикуса сдвигают передние зубы и кость относительно него
  const base = BITE_POSES.normal
  const boneBase = [maxilla, mandible].map((b) => ({
    geo: b.geometry, upper: b === maxilla, base: Float32Array.from(b.geometry.getAttribute('position').array),
  }))
  const shiftY = (z: number, upper: boolean, p: JawPose) => anteriorShift(z, upper, p) - anteriorShift(z, upper, base)
  let bite: BiteType = 'normal'
  let closed = false
  let from: JawPose = poseOf(bite, closed)
  let to: JawPose = from
  let pose: JawPose = from
  let since = -10
  let duration = 0
  let reopen = 0
  let applied: JawPose | null = null
  let roots = false
  const hinge = new THREE.Matrix4()
  const rot = new THREE.Matrix4()
  function apply(p: JawPose) {
    if (applied && (Object.keys(p) as (keyof JawPose)[]).every((k) => Math.abs(p[k] - applied![k]) < 1e-5)) return
    const eChanged = !applied || applied.eU !== p.eU || applied.eL !== p.eL || applied.cU !== p.cU
    applied = p
    const mo = lowerMotion(p)
    lowerJaw.matrix.makeTranslation(mo.dx, mo.dy + HINGE.y, mo.dz + HINGE.z)
      .multiply(rot.makeRotationY(mo.yaw))
      .multiply(rot.makeRotationX(mo.pitch))
      .multiply(hinge.makeTranslation(0, -HINGE.y, -HINGE.z))
    lowerJaw.matrixWorldNeedsUpdate = true
    if (!eChanged) return
    for (const t of places) {
      t.group.position.y = shiftY(t.neck[2], t.upper, p)
      t.group.position.x = t.upper ? upperSideShift(t.neck[0], t.neck[2], p) : 0
    }
    for (const { geo, upper, base: b } of boneBase) {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute
      const arr = pos.array as Float32Array
      for (let v = 0; v < arr.length; v += 3) {
        // Гнётся только альвеолярная часть у зубов, не вся кость (ветвь и скулы стоят)
        const near = Math.max(0, 1 - Math.abs(b[v + 1]! - (upper ? 1.3 : -1.9)) / 1.6)
        arr[v + 1] = b[v + 1]! + shiftY(b[v + 2]!, upper, p) * near
        if (upper) arr[v] = b[v]! + upperSideShift(b[v]!, b[v + 2]!, p) * near
      }
      pos.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingBox()
      geo.computeBoundingSphere()
    }
  }
  let selected: number | null = null
  apply(pose)
  look(false)

  function go(next: JawPose, time: number, seconds: number, viaOpen: boolean) {
    from = pose
    to = next
    since = time
    duration = seconds
    reopen = viaOpen ? 1 : 0
    if (seconds === 0) { pose = to; apply(pose) }
  }

  return {
    root,
    teeth,
    pickable: () => (roots ? pickable : even ? [] : [maxilla, mandible]),
    select(fdi: number | null) {
      selected = fdi == null ? null : fdiToIndex(fdi)
      paintTeeth()
    },
    /** Показать обе челюсти или одну (заказ лаборатории, вид сверху). */
    setJaws(show: 'upper' | 'lower' | 'both') {
      upperJaw.visible = show !== 'lower'
      lowerJaw.visible = show !== 'upper'
    },
    /** 3D-карта пациента: зубы цветом по карте; null — обычная белая челюсть атласа. */
    setChart(next: ReadonlyMap<number, JawPaint> | null) {
      chart = next
      for (const mat of paintMats.values()) mat.dispose()
      paintMats.clear()
      paintTeeth()
    },
    setRoots(show: boolean) {
      roots = show
      look(show)
    },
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
    moving(time: number) {
      return time - since < duration + 0.05
    },
    /** Метка зуба: над коронкой; у сомкнутых — над шейкой (коронку закрывает другая челюсть). */
    labelPoint(fdi: number): [number, number, number] {
      const t = (chart?.get(fdi)?.primary ? primaryTooth(fdi) : null) ?? toothOf(fdi)
      if (!t) return [0, 0, 0]
      const upper = isUpper(fdi)
      const tip: [number, number, number] = [t.tip[0] + t.axis[0] * 0.1, t.tip[1] + t.axis[1] * 0.1, t.tip[2] + t.axis[2] * 0.1]
      const gum: [number, number, number] = [t.neck[0] - t.axis[0] * 0.32, t.neck[1] - t.axis[1] * 0.32, t.neck[2] - t.axis[2] * 0.32]
      const k = pose.closed
      const at: [number, number, number] = [
        tip[0] + (gum[0] - tip[0]) * k + (upper ? upperSideShift(t.neck[0], t.neck[2], pose) : 0),
        tip[1] + (gum[1] - tip[1]) * k + shiftY(t.neck[2], upper, pose),
        tip[2] + (gum[2] - tip[2]) * k,
      ]
      return upper ? at : lowerPoint(at, pose)
    },
    livePoint(at: readonly [number, number, number]): [number, number, number] {
      return at[1] < 0 ? lowerPoint(at, pose) : [at[0], at[1], at[2]]
    },
    withFitPose<T>(fn: () => T): T {
      const keep = pose
      apply(poseOf('normal', false))
      root.updateMatrixWorld(true)
      try { return fn() } finally { apply(keep); root.updateMatrixWorld(true) }
    },
    update(time: number) {
      if (selMat) selMat.emissiveIntensity = 0.3 + 0.25 * Math.sin(time * 4)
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
      for (const g of geos) g.dispose()
      toothMat.dispose()
      for (const mat of paintMats.values()) mat.dispose()
      selMat?.dispose()
      canalMat.dispose()
      gumMat?.dispose()
      if (depthMat && upperDepth) for (const mat of [depthMat, upperDepth, lowerBone, upperBone, canalMatOuter]) mat.dispose()
    },
  }
}

/**
 * Часть канала, что идёт внутри кости: в модели его начало у угла челюсти петлёй выходит наружу — сзади это видно.
 * Точка внутри, если луч из неё пересекает кость нечётное число раз (большинство из трёх лучей: сетка не идеальна).
 * Берём самый длинный кусок подряд; не нашли — канал как есть.
 */
function insideBone(pts: THREE.Vector3[], bone: THREE.Mesh): THREE.Vector3[] {
  const line = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(48)
  const probe = new THREE.Mesh(bone.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  const dirs = [new THREE.Vector3(1, 0.13, 0.07), new THREE.Vector3(-1, 0.11, -0.09), new THREE.Vector3(0.05, -1, 0.12)].map((d) => d.normalize())
  const inside = (p: THREE.Vector3) => dirs.filter((d) => new THREE.Raycaster(p, d).intersectObject(probe, false).length % 2 === 1).length >= 2
  let best: THREE.Vector3[] = [], run: THREE.Vector3[] = []
  for (const p of line) {
    if (inside(p)) run.push(p)
    else run = []
    if (run.length > best.length) best = [...run]
  }
  probe.material.dispose()
  return best.length >= 12 ? best : pts
}

/**
 * Прозрачная кость для светлого фона: в лоб — почти стекло, к краям плотнее (как {@link xray}), но без свечения, от
 * которого на белом она пропадала. fade — высоты, между которыми кость плавно исчезает (срез верхней челюсти).
 */
function cleanBone(color: string, edge: string, fade?: [number, number]): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3, transparent: true, opacity: 0.34, depthWrite: false })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.edgeColor = { value: new THREE.Color(edge) }
    shader.uniforms.fadeY = { value: new THREE.Vector2(...(fade ?? [1e3, 2e3])) }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBoneY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoneY = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBoneY;\nuniform vec3 edgeColor;\nuniform vec2 fadeY;')
      .replace('#include <opaque_fragment>', `
        float rimK = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.8);
        diffuseColor.a = clamp(mix(diffuseColor.a, 0.85, rimK), 0.0, 1.0) * (1.0 - smoothstep(fadeY.x, fadeY.y, vBoneY));
        outgoingLight = mix(outgoingLight, edgeColor, rimK * 0.55);
        #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => 'clean-bone'
  return mat
}

export type RealJawScene = ReturnType<typeof createRealJawScene>
