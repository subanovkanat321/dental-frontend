import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import type { JawLook } from '../../atlas/engine/engine'
import type { JawPaint } from '../../atlas/engine/realJawScene'
import { taperedTube } from '../../atlas/engine/realParts'
import { ALL_FDI, isUpper } from '../../atlas/fdi'
import { parseJawGlb, primaryShape, type RealMesh } from '../../atlas/geometry/realJaw'
import { implantBody } from '../../tooth3d/implantParts'
import { EVEN_TEETH, type EvenTooth } from './even.gen'
import evenUrl from './even.glb?url'

/**
 * «Зубы в 3D» на светлом фоне (2026-12-29, по образцу Dentra; владелец: «у них 3д ровные, у нас кривой»): ровная дуга, белая эмаль,
 * розовая десна, рот открывается. Модель — even.glb (scripts/jaw-even.mjs): зубы правой стороны и десна; левая сторона — зеркало.
 * Рисуем только когда что-то меняется — телефон не греется.
 */
export interface EvenJaw {
  setPaint(paint: ReadonlyMap<number, JawPaint>): void
  setSelected(slot: number | null): void
  /** Насколько открыт рот, 0…1. */
  setOpen(open: number): void
  /** Десна прозрачная, внутри корни и каналы. */
  setRoots(on: boolean): void
  setLook(look: JawLook): void
  dispose(): void
}

interface Callbacks {
  onPick: (slot: number) => void
  /** Где на экране метка выбранного зуба; null — зуба не видно. */
  onPin: (at: { x: number; y: number } | null) => void
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const V = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2])
/** Сустав, вокруг которого опускается нижняя челюсть, и насколько нижние зубы заходят за верхние у закрытого рта. */
const HINGE = new THREE.Vector3(0, 1.2, -5.5), BITE = 0.12, WIDEST = 0.36
const SELECTED = '#1fb3a8'

let loading: Promise<Map<string, RealMesh>> | null = null
function load() {
  loading ??= fetch(evenUrl).then((r) => {
    if (!r.ok) throw new Error(`Модель зубов: HTTP ${r.status}`)
    return r.arrayBuffer()
  }).then(parseJawGlb)
  loading.catch(() => { loading = null })
  return loading
}

/** Правый зуб на этом же месте — у левой стороны модель зеркальная. */
const rightOf = (fdi: number) => (fdi > 40 || fdi < 20 ? fdi : fdi < 30 ? fdi - 10 : fdi + 10)
const flipX = (p: readonly number[], mirrored: boolean) => (mirrored ? [-p[0]!, p[1]!, p[2]!] : [...p])
const metaOf = (fdi: number): EvenTooth => {
  const t = EVEN_TEETH[rightOf(fdi)]!, m = rightOf(fdi) !== fdi
  return { ...t, neck: flipX(t.neck, m), along: flipX(t.along, m), out: flipX(t.out, m), canals: t.canals.map((c) => c.map((p) => flipX(p, m))) }
}

function bufferOf(mesh: RealMesh, mirrored = false) {
  const g = new THREE.BufferGeometry(), pos = mesh.positions.slice(), nor = mesh.normals.slice(), idx = mesh.indices.slice()
  if (mirrored) {
    for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]!; nor[i] = -nor[i]! }
    for (let i = 0; i < idx.length; i += 3) { const k = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = k }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

/** Эмаль по вершинам: у шейки теплее и темнее, между зубами темнее, режущий край холоднее; up — высота от шейки. */
function enamel(g: THREE.BufferGeometry, t: EvenTooth, pos: number, up: 1 | -1) {
  const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), high = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - t.neck[0]!, z = p.getZ(i) - t.neck[2]!, h = high[i] = (t.neck[1]! - p.getY(i)) * up, q = h / t.crown
    const u = x * t.along[0]! + z * t.along[2]!, w = x * t.out[0]! + z * t.out[2]!
    const warm = 1 - smooth(0, 0.6, q), edge = smooth(0.75, 1, q) * (pos < 4 ? 0.45 : 0.15), side = Math.abs(u) / (Math.hypot(u, w) || 1)
    const dark = 1 - 0.2 * (1 - smooth(0.04, 0.34, q)) - 0.26 * smooth(0.6, 1, side) * (1 - smooth(0.6, 1, q))
    const c = h < 0 ? [0.9, 0.81, 0.67] : [0.94, 0.915, 0.865].map((v, k) => (v * (1 - warm * [0.03, 0.08, 0.17][k]!) + ([0.88, 0.9, 0.91][k]! - v) * edge) * dark)
    col.set(c.map((v) => v ** 2.2), i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('up', new THREE.BufferAttribute(high, 1))
}

/** Канал из модели — ломаная с шумом: сглаживаем соседями, концы на месте. */
function calmLine(line: number[][]) {
  let cur = line
  for (let k = 0; k < 12; k++) cur = cur.map((p, i) => (i === 0 || i === cur.length - 1 ? p : p.map((v, d) => (v + cur[i - 1]![d]! + cur[i + 1]![d]!) / 3)))
  return cur
}

function gumColors(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), c = new THREE.Color()
  const margin = new THREE.Color('#dd7a8b'), body = new THREE.Color('#bd4660'), deep = new THREE.Color('#a03350')
  for (let i = 0; i < p.count; i++) {
    const k = Math.abs(p.getY(i)) - 0.75
    c.copy(margin).lerp(body, smooth(0, 0.7, k)).lerp(deep, smooth(0.8, 2, k)).toArray(col, i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

/** Молочный зуб на месте постоянного: сетка аналога, уменьшенная вокруг шейки и повёрнутая рамкой этого места. */
function primaryAt(slot: number): { from: number; matrix: THREE.Matrix4 } | null {
  const shape = primaryShape(slot)
  if (!shape) return null
  const a = metaOf(shape.from), b = metaOf(slot), Y = new THREE.Vector3(0, 1, 0)
  const basis = (t: EvenTooth) => new THREE.Matrix4().makeBasis(V(t.along), Y, V(t.out))
  const matrix = new THREE.Matrix4().makeTranslation(...(b.neck as [number, number, number])).multiply(basis(b))
    .multiply(new THREE.Matrix4().makeScale(shape.scale, shape.scale, shape.scale)).multiply(basis(a).invert())
    .multiply(new THREE.Matrix4().makeTranslation(-a.neck[0]!, -a.neck[1]!, -a.neck[2]!))
  return { from: shape.from, matrix }
}

export async function createEvenJaw(canvas: HTMLCanvasElement, cb: Callbacks): Promise<EvenJaw> {
  const meshes = await load()
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(new RoomEnvironment(), 0.05)
  scene.environment = env.texture
  scene.environmentIntensity = 0.45
  pmrem.dispose()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100)
  // Свет едет за камерой: зубы освещены с любой стороны
  const rig = new THREE.Group()
  const light = (color: string, power: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); rig.add(l, l.target) }
  light('#fff6ea', 2.3, 2, 5, 7); light('#fff1e4', 0.9, 0, -6, 6); light('#eef4ff', 0.6, -7, 1, 2); light('#eef4ff', 0.6, 7, 1, 2)
  scene.add(rig, new THREE.HemisphereLight('#ffffff', '#d9c7b8', 0.35))

  const trash: { dispose(): void }[] = [env, renderer]
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x }
  const upper = new THREE.Group(), lower = new THREE.Group()
  lower.matrixAutoUpdate = false
  scene.add(upper, lower)
  const jawOf = (fdi: number) => (isUpper(fdi) ? upper : lower)

  // ---------- материалы ----------
  /** Корень под десной не рисуем, пока она непрозрачная: длинные корни вышли бы из неё. */
  const cut = { value: 1 }
  const makeEnamel = (implant: boolean) => {
    const mat = keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18, ior: 1.55 }))
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.cutRoot = implant ? { value: 1 } : cut
      // У импланта корня нет вовсе — коронка кончается у шейки, ниже винт
      sh.uniforms.cutAt = { value: implant ? -0.03 : -0.25 }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float up; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = up;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform float cutRoot; uniform float cutAt;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (cutRoot > 0.5 && vUp < cutAt) discard;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat crownM = smoothstep(-0.06, 0.06, vUp); roughnessFactor = mix(0.65, roughnessFactor, crownM);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= mix(0.1, 1.0, crownM);')
        .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
        { float rim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 1.8);
          gl_FragColor.rgb *= mix(vec3(1.0), mix(vec3(0.66, 0.56, 0.47), vec3(0.74, 0.68, 0.63), crownM), rim * 0.7); }`)
    }
    mat.customProgramCacheKey = () => 'even-enamel'
    return mat
  }
  const mats = new Map<string, THREE.MeshPhysicalMaterial>()
  const matOf = (p: JawPaint | undefined, picked: boolean) => {
    const white = !p || p.faded || p.color.toLowerCase() === '#ffffff'
    const color = white ? (picked ? SELECTED : '#ffffff') : p.color, faded = Boolean(p?.faded) && !picked
    const key = `${p?.implant ? 1 : 0}|${color}|${p?.metal && !faded ? 1 : 0}|${faded ? 1 : 0}|${picked ? 1 : 0}`
    let mat = mats.get(key)
    if (!mat) {
      mat = makeEnamel(Boolean(p?.implant))
      mat.color.set(color)
      if (p?.metal && !faded && !picked) { mat.metalness = 0.55; mat.roughness = 0.25 }
      if (picked) { mat.emissive.set(color); mat.emissiveIntensity = 0.25 }
      mat.userData.faded = faded
      mats.set(key, mat)
    }
    const clear = roots || faded
    if (mat.transparent !== clear) { mat.transparent = clear; mat.needsUpdate = true }
    mat.opacity = faded ? 0.38 : roots ? 0.5 : 1
    mat.depthWrite = !roots
    return mat
  }
  const gumMat = keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color('#ffb0bd') }))
  const titan = keep(new THREE.MeshStandardMaterial({ color: '#aab4bd', metalness: 0.75, roughness: 0.32 }))
  const canalMat = keep(new THREE.MeshStandardMaterial({ color: '#e5213c', emissive: '#d80f2c', emissiveIntensity: 0.6, roughness: 0.4 }))

  // ---------- модель ----------
  for (const jaw of ['upper', 'lower'] as const) {
    const g = keep(bufferOf(meshes.get(`gum-${jaw}`)!))
    gumColors(g)
    const mesh = new THREE.Mesh(g, gumMat)
    mesh.renderOrder = 4
    ;(jaw === 'upper' ? upper : lower).add(mesh)
  }
  interface Place { fdi: number; body: THREE.Group; mesh: THREE.Mesh; canals: THREE.Mesh[]; screw: THREE.Mesh | null; meta: EvenTooth }
  const places = new Map<number, Place>()
  for (const fdi of ALL_FDI) {
    const right = rightOf(fdi), meta = metaOf(fdi), src = meshes.get(`t${right}`)
    if (!src) continue
    const g = keep(bufferOf(src, right !== fdi))
    enamel(g, meta, fdi % 10, isUpper(fdi) ? 1 : -1)
    const mesh = new THREE.Mesh(g), body = new THREE.Group()
    mesh.userData.fdi = fdi
    mesh.renderOrder = 3
    body.matrixAutoUpdate = false
    body.add(mesh)
    const canals = meta.canals.filter((c) => c.length > 1).map((c) => {
      const tube = new THREE.Mesh(keep(taperedTube(new THREE.CatmullRomCurve3(calmLine(c).map(V), false, 'centripetal'), 0.05, 0.022)), canalMat)
      tube.renderOrder = 1
      body.add(tube)
      return tube
    })
    jawOf(fdi).add(body)
    places.set(fdi, { fdi, body, mesh, canals, screw: null, meta })
  }

  // Мягкая тень под челюстью
  const spot = document.createElement('canvas')
  spot.width = spot.height = 128
  const pen = spot.getContext('2d')
  if (pen) {
    const g = pen.createRadialGradient(64, 64, 4, 64, 64, 64)
    g.addColorStop(0, 'rgba(38, 74, 82, .34)'); g.addColorStop(0.55, 'rgba(38, 74, 82, .14)'); g.addColorStop(1, 'rgba(38, 74, 82, 0)')
    pen.fillStyle = g; pen.fillRect(0, 0, 128, 128)
  }
  const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(9.4, 8)), keep(new THREE.MeshBasicMaterial({ map: keep(new THREE.CanvasTexture(spot)), transparent: true, depthWrite: false })))
  shadow.rotation.x = -Math.PI / 2
  shadow.raycast = () => undefined
  scene.add(shadow)

  // ---------- состояние ----------
  let paint: ReadonlyMap<number, JawPaint> = new Map(), selected: number | null = null, roots = false
  let look: JawLook = { from: 'front', jaw: 'both' }, open = 0.35, shownOpen = 0.35, gum = 1, disposed = false, moved = false, frame = 0
  let fly: { from: THREE.Spherical; to: THREE.Spherical; at: THREE.Vector3; aim: THREE.Vector3; t0: number } | null = null
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableDamping = !calm
  controls.minPolarAngle = 0.02
  controls.maxPolarAngle = Math.PI - 0.02

  const wake = () => { if (!frame && !disposed) frame = requestAnimationFrame(tick) }
  controls.addEventListener('change', wake)
  controls.addEventListener('start', () => { moved = true; fly = null; wake() })

  const dress = () => {
    for (const p of places.values()) {
      const c = paint.get(p.fdi), kid = c?.primary ? primaryAt(p.fdi) : null, src = kid ? places.get(kid.from) : p
      p.mesh.geometry = (src ?? p).mesh.userData.own as THREE.BufferGeometry
      if (kid) p.body.matrix.copy(kid.matrix)
      else p.body.matrix.identity()
      p.body.matrixWorldNeedsUpdate = true
      p.mesh.visible = !c?.hidden
      const screw = roots && Boolean(c?.implant)
      if (screw && !p.screw) {
        p.screw = new THREE.Mesh(keep(implantBody(1.15, 0.24)), titan)
        p.screw.position.set(...(p.meta.neck as [number, number, number]))
        if (isUpper(p.fdi)) p.screw.rotation.x = Math.PI
        p.body.add(p.screw)
      }
      if (p.screw) p.screw.visible = screw
      p.mesh.material = matOf(c, p.fdi === selected)
      // У молочных моляров форма другая — каналы постоянного зуба к ней не подходят
      for (const tube of p.canals) tube.visible = roots && !c?.hidden && !c?.faded && !c?.metal && !(kid && kid.from !== p.fdi)
    }
    wake()
  }
  for (const p of places.values()) p.mesh.userData.own = p.mesh.geometry

  const jawAngle = () => shownOpen * WIDEST
  const place = () => {
    lower.matrix.makeTranslation(0, HINGE.y + BITE, HINGE.z).multiply(new THREE.Matrix4().makeRotationX(jawAngle())).multiply(new THREE.Matrix4().makeTranslation(0, -HINGE.y, -HINGE.z))
    lower.matrixWorldNeedsUpdate = true
    // Одна челюсть сверху: верхнюю смотрят снизу, нижнюю — сверху; тень только под нижней
    upper.visible = look.jaw !== 'lower'
    lower.visible = look.jaw !== 'upper'
    shadow.visible = lower.visible && !roots
    const front = new THREE.Vector3(0, -2.6, 5).applyMatrix4(lower.matrix)
    shadow.position.set(0, front.y - 0.35, 2.4)
  }

  /** Куда смотреть и с какого расстояния, чтобы челюсть заняла холст. */
  const goal = () => {
    const box = new THREE.Box3()
    for (const g of [upper, lower]) if (g.visible) { g.updateMatrixWorld(true); box.expandByObject(g) }
    const aim = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
    const yaw = look.from === 'left' ? -1.15 : look.from === 'right' ? 1.15 : look.from === 'top' ? 0 : -0.49
    // «Сверху» — на жевательную поверхность: у верхней челюсти это снизу
    const phi = look.from === 'top' ? (look.jaw === 'upper' ? Math.PI - 0.05 : 0.05) : Math.PI / 2 - 0.09
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const [w, h] = look.from === 'top' ? [size.x, size.z] : [Math.abs(size.x * Math.cos(yaw)) + Math.abs(size.z * Math.sin(yaw)) * 0.55, size.y]
    const deep = look.from === 'top' ? size.y / 2 : size.z * 0.2
    const r = Math.max((h * 0.6) / tan, (w * 0.52) / (tan * camera.aspect)) + deep
    controls.minDistance = r * 0.4
    controls.maxDistance = r * 1.5
    return { aim, to: new THREE.Spherical(r, phi, yaw) }
  }
  const stand = (s: THREE.Spherical, aim: THREE.Vector3) => {
    camera.position.setFromSpherical(s).add(aim)
    controls.target.copy(aim)
    camera.lookAt(aim)
  }
  const travel = (animate: boolean) => {
    const { aim, to } = goal()
    if (!animate || calm) { fly = null; stand(to, aim) }
    else fly = { from: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), to, at: controls.target.clone(), aim, t0: performance.now() }
    wake()
  }

  const pinAt = new THREE.Vector3()
  const pin = () => {
    const p = selected == null ? undefined : places.get(selected)
    if (!p || !jawOf(p.fdi).visible) { cb.onPin(null); return }
    const up = isUpper(p.fdi) ? 1 : -1, n = p.meta.neck, o = p.meta.out
    const box = canvas.getBoundingClientRect()
    pinAt.set(n[0]! + o[0]! * 0.55, n[1]! + up * 0.15, n[2]! + o[2]! * 0.55).applyMatrix4(jawOf(p.fdi).matrixWorld).project(camera)
    cb.onPin({ x: ((pinAt.x + 1) / 2) * box.width, y: ((1 - pinAt.y) / 2) * box.height })
  }

  function tick() {
    frame = 0
    if (disposed) return
    let more = false
    if (Math.abs(shownOpen - open) > 1e-3) { shownOpen = calm ? open : shownOpen + (open - shownOpen) * 0.25; more = true; place() } else if (shownOpen !== open) { shownOpen = open; place() }
    const wanted = roots ? 0.2 : 1
    if (gum !== wanted) {
      gum = calm || Math.abs(gum - wanted) < 0.02 ? wanted : gum + (wanted - gum) * 0.22
      more = true
      const clear = gum < 1
      if (gumMat.transparent !== clear) { gumMat.transparent = clear; gumMat.depthWrite = !clear; gumMat.needsUpdate = true }
      gumMat.opacity = gum
      cut.value = clear ? 0 : 1
    }
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / 650), e = smooth(0, 1, k), L = THREE.MathUtils.lerp
      stand(new THREE.Spherical(L(fly.from.radius, fly.to.radius, e), L(fly.from.phi, fly.to.phi, e), L(fly.from.theta, fly.to.theta, e)), fly.at.clone().lerp(fly.aim, e))
      if (k === 1) fly = null
      more = true
    } else if (controls.update()) more = true
    rig.position.copy(controls.target)
    rig.quaternion.copy(camera.quaternion)
    renderer.render(scene, camera)
    pin()
    if (more) wake()
  }

  // ---------- нажатие: короткое и без сдвига ----------
  let down: { x: number; y: number; t: number } | null = null
  const onDown = (e: PointerEvent) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null }
  const onUp = (e: PointerEvent) => {
    const from = down
    down = null
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8 || performance.now() - from.t > 700) return
    const box = canvas.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera)
    // Место удалённого зуба тоже нажимается: raycast не смотрит на visible
    const hit = ray.intersectObjects([...places.values()].filter((p) => jawOf(p.fdi).visible).map((p) => p.mesh), false)[0]
    if (hit) cb.onPick(hit.object.userData.fdi as number)
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)

  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (moved) wake()
    else travel(false)
  }
  const watch = new ResizeObserver(fit)
  watch.observe(canvas)

  place()
  dress()
  fit()

  return {
    setPaint(next) { paint = next; dress() },
    setSelected(slot) { selected = slot; dress() },
    setOpen(next) { open = Math.min(1, Math.max(0, next)); wake() },
    setRoots(on) { if (on !== roots) { roots = on; place(); dress() } },
    setLook(next) { look = next; moved = false; place(); travel(true) },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      controls.dispose()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      for (const x of trash) x.dispose()
    },
  }
}
