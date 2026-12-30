import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { taperedTube } from '../../atlas/engine/realParts'
import { bufferOf, loadEvenJaw, metaOf } from '../../jaw3d/scene/evenModel'
import { watchVisible } from '../../lib/visibleLoop'
import type { CanalSpot, CanalState } from '../canal3d'

/**
 * Прозрачный зуб с каналами на светлом фоне — для рассказов canal3d.ts. Форма — нижний моляр ровной челюсти (even.glb), каналы строим сами
 * по серединам корней: у модели они обрываются. Между шагами всё меняется плавно; крутят пальцем, без пальца зуб чуть покачивается.
 */
export interface CanalView {
  show(state: CanalState, at: CanalSpot): void
  dispose(): void
}

const FDI = 46
type Pt = THREE.Vector3

/** Середины корней сверху вниз: на уровне ниже развилки точки сетки распадаются на два облака вдоль дуги. */
export function rootLines(pos: ArrayLike<number>, root: number): [Pt[], Pt[]] {
  const front: Pt[] = [], back: Pt[] = []
  // Снизу вверх, пока корни стоят порознь: выше развилки щель в сетке — случайная
  for (let k = 12; k >= 0; k--) {
    const y = -root * (0.3 + (k / 12) * 0.64), band: [number, number][] = []
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1]! - y) < 0.045) band.push([pos[i]!, pos[i + 2]!])
    band.sort((a, b) => a[0] - b[0])
    let cut = 0, gap = 0.07
    for (let i = 1; i < band.length; i++) { const d = band[i]![0] - band[i - 1]![0]; if (d > gap) { gap = d; cut = i } }
    if (!cut || Math.min(cut, band.length - cut) < 5) { if (front.length) break; continue }
    const mid = (part: [number, number][]) => {
      const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
      for (const p of part) for (const d of [0, 1] as const) { lo[d] = Math.min(lo[d]!, p[d]); hi[d] = Math.max(hi[d]!, p[d]) }
      return new THREE.Vector3((lo[0]! + hi[0]!) / 2, y, (lo[1]! + hi[1]!) / 2)
    }
    back.unshift(mid(band.slice(0, cut)))
    front.unshift(mid(band.slice(cut)))
  }
  // Середины по коробке дрожат — сглаживаем, концы на месте
  for (const line of [front, back]) {
    for (let n = 0; n < 10; n++) for (let i = 1; i < line.length - 1; i++) line[i]!.set((line[i - 1]!.x + line[i]!.x * 2 + line[i + 1]!.x) / 4, line[i]!.y, (line[i - 1]!.z + line[i]!.z * 2 + line[i + 1]!.z) / 4)
  }
  return [front, back]
}

export async function createCanalView(canvas: HTMLCanvasElement, onPin: (at: { x: number; y: number; side: number }) => void): Promise<CanalView> {
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const trash: { dispose(): void }[] = [renderer]
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x }
  const drop = () => { for (const t of trash) t.dispose() }
  let meshes: Awaited<ReturnType<typeof loadEvenJaw>>
  try { meshes = await loadEvenJaw() } catch (e) { drop(); throw e }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.localClippingEnabled = true
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer), env = keep(pmrem.fromScene(new RoomEnvironment(), 0.05))
  pmrem.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.5
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60)
  const rig = new THREE.Group()
  const light = (color: string, power: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); rig.add(l, l.target) }
  light('#fff6ea', 2, 2, 5, 7); light('#eef4ff', 0.8, -6, -2, 4)
  scene.add(rig, new THREE.HemisphereLight('#ffffff', '#d9c7b8', 0.5))

  // ---------- зуб: x — вперёд по дуге, y — к коронке, z — к щеке, начало — шейка ----------
  const meta = metaOf(FDI), body = keep(bufferOf(meshes.get(`t${FDI}`)!))
  const X = new THREE.Vector3(...(meta.along as [number, number, number])).negate(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(...(meta.out as [number, number, number]))
  if (new THREE.Vector3().crossVectors(X, Y).dot(Z) < 0) X.negate()
  body.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).transpose().multiply(new THREE.Matrix4().makeTranslation(-meta.neck[0]!, -meta.neck[1]!, -meta.neck[2]!)))
  const pos = body.getAttribute('position').array
  body.computeBoundingBox()
  const box = body.boundingBox!, top = box.max.y, halfW = (box.max.x - box.min.x) / 2, halfD = (box.max.z - box.min.z) / 2
  const mid = new THREE.Vector3((box.max.x + box.min.x) / 2, 0, (box.max.z + box.min.z) / 2)
  const glass = (side: THREE.Side, order: number) => {
    const mat = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.15, transparent: true, depthWrite: false, side }))
    // Середина почти прозрачная, край плотнее: форма читается на светлом фоне, а каналы видны ясно
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace('#include <opaque_fragment>', `
          float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 1.7);
          float crown = smoothstep(-0.1, 0.1, vUp);
          diffuseColor.a = ${side === THREE.BackSide ? '0.10 + rim * 0.12' : 'mix(0.16, 0.34, crown) + rim * 0.75'};
          outgoingLight = mix(outgoingLight, mix(vec3(0.50, 0.33, 0.14), vec3(0.20, 0.36, 0.42), crown), rim * 0.75 + 0.16 * (1.0 - crown));
          #include <opaque_fragment>`)
    }
    mat.customProgramCacheKey = () => `canal-glass-${side}`
    const mesh = new THREE.Mesh(body, mat)
    mesh.renderOrder = order
    scene.add(mesh)
  }
  glass(THREE.BackSide, 1); glass(THREE.FrontSide, 20)

  // Десна и кость вокруг — сразу видно, что снаружи, а что спрятано
  const around = (color: string, opacity: number, from: number, to: number, wide: number, order: number) => {
    const slab = new THREE.Mesh(keep(new RoundedBoxGeometry(halfW * wide, to - from, halfD * 2.5, 6, Math.min(0.12, (to - from) / 2.2))),
      keep(new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, transparent: true, opacity, depthWrite: false })))
    slab.position.set(mid.x, (from + to) / 2, mid.z)
    slab.renderOrder = order
    scene.add(slab)
  }
  around('#ecc78f', 0.34, box.min.y - 0.24, -0.2, 4.1, 0); around('#e8607c', 0.42, -0.22, -0.02, 4.2, 0)

  // ---------- каналы ----------
  const roof = top * 0.34, floor = -meta.root * 0.12
  const lines = rootLines(pos, meta.root).map((line, i) => {
    const s = i ? -1 : 1
    // Верх канала — от камеры нерва; весь канал — одна плавная дуга без излома у развилки
    const all = new THREE.CatmullRomCurve3([new THREE.Vector3(mid.x + s * halfW * 0.24, roof * 0.8, mid.z), new THREE.Vector3(mid.x + s * halfW * 0.36, floor, mid.z), ...line], false, 'centripetal').getSpacedPoints(24)
    for (let n = 0; n < 40; n++) for (let j = 1; j < all.length - 1; j++) all[j] = all[j]!.clone().multiplyScalar(2).add(all[j - 1]!).add(all[j + 1]!).divideScalar(4)
    return new THREE.CatmullRomCurve3(all, false, 'centripetal')
  })
  const low = Math.min(...lines.map((c) => c.getPoint(1).y))
  const chamber = keep(new THREE.SphereGeometry(1, 32, 20))
  const inside = (width: number, mat: THREE.Material, order: number) => {
    const g = new THREE.Group(), bag = new THREE.Mesh(chamber, mat)
    bag.scale.set(halfW * 0.5 * width, top * 0.3 * width, halfD * 0.42 * width)
    bag.position.set(mid.x, (roof + floor) / 2, mid.z)
    g.add(bag, ...lines.map((c) => new THREE.Mesh(keep(taperedTube(c, 0.085 * width, 0.03 * width)), mat)))
    for (const m of g.children) m.renderOrder = order
    scene.add(g)
    return g
  }
  const soft = (color: string, opacity = 1, planes: THREE.Plane[] = []) => keep(new THREE.MeshPhysicalMaterial({
    color, roughness: 0.4, clearcoat: 0.4, transparent: true, opacity, clippingPlanes: planes, side: THREE.DoubleSide }))
  // Пустой канал — светлый, за ним розовый нерв и пломба: у каждой своя плоскость «до какого места»
  const emptyMat = soft('#bfe3ea', 0.55), empty = inside(1.02, emptyMat, 3)
  emptyMat.depthWrite = false
  const nerveMat = soft('#ea6f86'), nerve = inside(1, nerveMat, 4)
  const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), fillMat = soft('#f0913d', 1, [level]), fill = inside(1.04, fillMat, 5)

  // ---------- ход инструмента: сверху в передний корень ----------
  const path = lines[0]!, entry = new THREE.Vector3(mid.x + halfW * 0.22, top * 1.02, mid.z)
  const way = new THREE.CatmullRomCurve3([entry.clone().add(new THREE.Vector3(-0.02, 0.3, 0)), entry, ...path.getPoints(24).slice(5)], false, 'centripetal')
  const steel = keep(new THREE.MeshStandardMaterial({ color: '#7d8b97', metalness: 0.85, roughness: 0.28 }))
  const part = (a: number, b: number) => new THREE.CatmullRomCurve3(Array.from({ length: 20 }, (_, i) => way.getPointAt(a + ((b - a) * i) / 19)))
  const file = new THREE.Group()
  const blade = new THREE.Mesh(keep(taperedTube(part(0, 0.93), 0.045, 0.02)), steel)
  const handleMat = keep(new THREE.MeshStandardMaterial({ color: '#1fa596', roughness: 0.4 })), handle = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.075, 0.095, 0.3, 20)), handleMat)
  handle.position.copy(way.getPointAt(0)).add(new THREE.Vector3(0, 0.14, 0))
  file.add(blade, handle)
  for (const m of file.children) m.renderOrder = 7
  scene.add(file)
  const tipMat = keep(new THREE.MeshStandardMaterial({ color: '#2d3b48', metalness: 0.6, roughness: 0.35, transparent: true }))
  const tip = new THREE.Mesh(keep(taperedTube(part(0.76, 0.94), 0.05, 0.026)), tipMat)
  // Кончик виден и сквозь пломбу канала
  tipMat.depthTest = false
  tip.renderOrder = 8
  scene.add(tip)

  // ---------- вход, пломба сверху, отверстие, воспаление ----------
  const well = new THREE.Mesh(keep(new THREE.CylinderGeometry(halfW * 0.36, halfW * 0.27, top * 0.6, 32, 1, true)), soft('#5d4a42', 0.5))
  well.position.set(mid.x, top * 0.6, mid.z)
  const plugMat = soft('#fdfcf8', 0.96), plug = new THREE.Mesh(keep(new THREE.CylinderGeometry(halfW * 0.45, halfW * 0.32, top * 0.5, 32)), plugMat)
  plug.position.set(mid.x, top * 0.58, mid.z)
  const holeAt = path.getPoint(0.55), holeX = (() => {
    // Стенка корня со стороны развилки
    let x = holeAt.x
    for (let i = 0; i < pos.length; i += 3) if (pos[i]! > mid.x - 0.05 && Math.abs(pos[i + 1]! - holeAt.y) < 0.05) x = Math.min(x, pos[i]!)
    return x
  })()
  const span = Math.max(0.1, holeAt.x - holeX + 0.03)
  const holeMat = soft('#c81f3a'), hole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.075, span, 20)), holeMat)
  hole.rotation.z = Math.PI / 2
  hole.position.set(holeAt.x - span / 2, holeAt.y, holeAt.z)
  const cloud = keep(new THREE.SphereGeometry(1, 32, 24)), soreMat = keep(new THREE.MeshBasicMaterial({ color: '#e2324a', transparent: true, depthWrite: false }))
  soreMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFace;').replace('#include <project_vertex>', '#include <project_vertex>\nvFace = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz)));')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFace;').replace('#include <opaque_fragment>', 'diffuseColor.a *= pow(vFace, 1.6);\n#include <opaque_fragment>')
  }
  const sores = lines.map((c) => { const m = new THREE.Mesh(cloud, soreMat); m.position.copy(c.getPoint(1)).add(new THREE.Vector3(0, -0.03, 0)); m.renderOrder = 2; return m })
  for (const [m, order] of [[well, 9], [plug, 10], [hole, 6]] as const) { m.renderOrder = order; scene.add(m) }
  scene.add(...sores)

  // ---------- состояние: каждую величину ведём к цели ----------
  const goalOf = (s: CanalState) => ({ nerve: s.nerve ? 1 : 0, hot: s.nerve === 'hot' ? 1 : 0, open: s.open ? 1 : 0, fill: s.filled ?? 0, file: s.file ? 1 : 0, tip: s.tip ? 1 : 0, hole: s.hole ? 1 : 0, closed: s.hole === 'closed' ? 1 : 0, sore: s.sore ?? 0, top: s.top ? 1 : 0 })
  const now = goalOf({})
  let goal = goalOf({}), first = true, at: CanalSpot = 'nerve', running = true, frame = 0, dead = false, touched = false
  const CALM = new THREE.Color('#ea6f86'), HOT = new THREE.Color('#d3182f'), RED = new THREE.Color('#c81f3a'), SEAL = new THREE.Color('#2aa58f')
  const seen = (o: THREE.Object3D, mat: THREE.Material, k: number, full = 1) => { o.visible = k > 0.01; mat.opacity = k * full }
  const dress = (t: number) => {
    const beat = calm ? 0.5 : (Math.sin(t * 3.2) + 1) / 2
    seen(nerve, nerveMat, now.nerve)
    nerveMat.color.copy(CALM).lerp(HOT, now.hot)
    nerveMat.emissive.copy(HOT)
    nerveMat.emissiveIntensity = now.hot * beat * 0.4
    empty.visible = now.nerve < 0.99
    fill.visible = now.fill > 0.01
    level.constant = -(roof + 0.2 + (low - 0.1 - roof - 0.2) * now.fill)
    seen(well, well.material, now.open, 0.5)
    seen(plug, plugMat, now.top, 0.96)
    seen(tip, tipMat, now.tip)
    seen(hole, holeMat, now.hole)
    holeMat.color.copy(RED).lerp(SEAL, now.closed)
    // Инструмент входит сверху; кончик работает вверх-вниз на доли миллиметра
    file.visible = now.file > 0.02
    file.position.y = (1 - now.file) * 1.5 + (calm ? 0 : Math.sin(t * 5) * 0.02 * now.file)
    handle.rotation.y = calm ? 0 : Math.sin(t * 5) * 0.8
    for (const m of sores) { m.visible = now.sore > 0.02; m.scale.setScalar(0.12 + 0.24 * now.sore + (calm ? 0 : beat * 0.012)) }
    soreMat.opacity = Math.min(1, 0.45 + now.sore)
  }

  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.enableDamping = !calm
  controls.minPolarAngle = 0.5
  controls.maxPolarAngle = 2.3
  controls.addEventListener('start', () => { touched = true; wake() })
  controls.addEventListener('change', () => wake())
  // Место сверху — под ручку инструмента, справа — под подпись: зуб чуть левее середины
  const low0 = box.min.y - 0.3, aim = new THREE.Vector3(mid.x, 0, mid.z)
  // Крутили рукой, а потом нажали «Дальше» — зуб плавно возвращается, а не прыгает
  const off = { yaw: 0, phi: 0 }, PHI = Math.PI / 2 - 0.16, sway = (t: number) => (calm ? 0.35 : 0.2 + Math.sin(t * 0.45) * 0.4)
  const stand = (yaw: number) => {
    const high = top + 0.14 + 0.5 * now.file, tall = high - low0
    aim.y = (high + low0) / 2
    const tan = Math.tan((camera.fov * Math.PI) / 360), r = Math.max((tall * 0.5) / tan, (halfW * 2.1) / (tan * camera.aspect)) + halfD
    camera.position.setFromSphericalCoords(r, PHI + off.phi, yaw + off.yaw).add(aim)
    controls.target.copy(aim)
    camera.lookAt(aim)
  }

  const spot = new THREE.Vector3()
  const pin = () => {
    const apex = path.getPoint(1), half = path.getPoint(0.6)
    if (at === 'nerve') spot.set(mid.x, (roof + floor) / 2, mid.z + halfD * 0.4)
    else if (at === 'open' || at === 'top') spot.set(mid.x, top * 0.85, mid.z)
    else if (at === 'file') spot.copy(handle.position).add(file.position)
    else if (at === 'tip') spot.copy(way.getPointAt(0.85))
    else if (at === 'hole') spot.set(holeX, holeAt.y, holeAt.z)
    else if (at === 'gap') spot.copy(path.getPoint(0.85))
    else if (at === 'apex') spot.copy(apex)
    else spot.copy(half)
    spot.project(camera)
    const x = ((spot.x + 1) / 2) * canvas.clientWidth, y = ((1 - spot.y) / 2) * canvas.clientHeight
    const edge = spot.set(halfW * 1.3, 0, 0).applyQuaternion(camera.quaternion).add(aim).project(camera).x
    onPin({ x, y, side: ((edge + 1) / 2) * canvas.clientWidth })
  }

  const tick = (ms: number) => {
    frame = 0
    if (dead || !running) return
    const t = ms / 1000
    for (const k of Object.keys(now) as (keyof typeof now)[]) {
      const d = goal[k] - now[k]
      now[k] = first || calm || Math.abs(d) < 0.004 ? goal[k] : now[k] + d * 0.07
    }
    first = false
    dress(t)
    if (!touched) { off.yaw *= 0.93; off.phi *= 0.93; stand(sway(t)) }
    else controls.update()
    rig.position.copy(controls.target)
    rig.quaternion.copy(camera.quaternion)
    renderer.render(scene, camera)
    pin()
    // «Уменьшить движение»: рисуем только по делу — шаг сменили или зуб крутят
    if (!calm) frame = requestAnimationFrame(tick)
  }
  const wake = () => { if (!frame && !dead && running) frame = requestAnimationFrame(tick) }
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.setViewOffset(w, h, w * 0.1, 0, w, h)
    if (!touched) stand(0.35)
    wake()
  }
  const size = new ResizeObserver(fit)
  size.observe(canvas)
  const unwatch = watchVisible(canvas, (on) => { running = on; wake() })
  fit()

  return {
    show(state, spotName) {
      goal = goalOf(state)
      at = spotName
      if (touched) {
        touched = false
        off.yaw = calm ? 0 : controls.getAzimuthalAngle() - sway(performance.now() / 1000)
        off.phi = calm ? 0 : controls.getPolarAngle() - PHI
      }
      wake()
    },
    dispose() {
      dead = true
      cancelAnimationFrame(frame)
      size.disconnect()
      unwatch()
      controls.dispose()
      drop()
    },
  }
}
