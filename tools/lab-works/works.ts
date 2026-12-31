import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

import { bufferOf, enamel, loadEvenJaw, metaOf, rightOf, smooth } from '../../src/jaw3d/scene/evenModel'
import { abutmentOuter, implantBody } from '../../src/tooth3d/implantParts'

/**
 * Примеры работ для сайта лаборатории, у которой ещё нет своих фото (public/about/works/*.webp). Не фотографии: наши модели зубов в
 * мягком студийном свете. Снять — tools/lab-works/make.mjs.
 *
 * Мягкие тени — среднее многих кадров: в каждом свет стоит чуть иначе (samples).
 */
const query = new URLSearchParams(location.search), num = (k: string, d: number) => Number(query.get(k) ?? d)
const W = num('w', 1600), H = W * 0.75, SAMPLES = num('samples', 48)
const canvas = document.querySelector<HTMLCanvasElement>('#c')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.04
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
const pmrem = new THREE.PMREMGenerator(renderer), room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
/** Студия с белым столом: по краю зуба керамика отражает стол — был бы он тёмным, край обвела бы чёрная кромка. Металлу нужны и тёмные места. */
const studio = (() => {
  const x = new THREE.Scene(), g = new THREE.SphereGeometry(20, 48, 32), c = new Float32Array(g.getAttribute('position').count * 3), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) { const v = 1.4 - 0.72 * smooth(-9, 3, p.getY(i)); c.set([v, v * 1.005, v * 1.01], i * 3) }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  x.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
  const panel = (w: number, h: number, power: number, at: [number, number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); x.add(m) }
  panel(5, 7, 16, [-9, 10, 9]); panel(3, 9, 5, [13, 6, 5])
  return pmrem.fromScene(x, 0.02).texture
})()
const meshes = await loadEvenJaw()

const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o)
const ceramic = phys({ vertexColors: true, roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.08, ior: 1.5 })
const plaster = phys({ color: '#e2cda3', roughness: 0.9, side: THREE.DoubleSide })
const metal = phys({ color: '#c9ced4', metalness: 1, roughness: 0.36, envMap: room, envMapIntensity: 1.7, side: THREE.DoubleSide })
const opaque = phys({ color: '#efe3cb', roughness: 0.85 })
const steel = phys({ color: '#8f979f', metalness: 1, roughness: 0.26, envMap: room, envMapIntensity: 1.25 })
const titanium = phys({ color: '#b4bcc4', metalness: 1, roughness: 0.3, envMap: room, envMapIntensity: 1.3, side: THREE.DoubleSide })
const clear = phys({ color: '#cfeaf5', roughness: 0.04, transmission: 1, thickness: 0.09, ior: 1.46, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2 })
const acrylic = phys({ color: '#d9828c', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide })

const cast = <T extends THREE.Object3D>(o: T) => { o.traverse((x) => { x.castShadow = x.receiveShadow = true }); return o }
const upOf = (fdi: number) => (fdi < 30 ? 1 : -1)

/** Зуб в модели: корни под десной не нужны — всё ниже 0,3 прижато. */
function tooth(fdi: number) {
  const right = rightOf(fdi), g = bufferOf(meshes.get(`t${right}`)!, right !== fdi), up = upOf(fdi)
  enamel(g, metaOf(fdi), fdi % 10, up as 1 | -1)
  const p = g.getAttribute('position'), h = g.getAttribute('up')
  for (let i = 0; i < p.count; i++) if (h.getX(i) < -0.3) p.setY(i, p.getY(i) - (-0.3 - h.getX(i)) * up)
  return g
}

/** Отрезать ровно: остаётся то, где inside ≥ 0; треугольники на границе режутся, а не выбрасываются, — край без зубцов. */
function slice(src: THREE.BufferGeometry, inside: (v: THREE.Vector3) => number) {
  const p = src.getAttribute('position'), n = src.getAttribute('normal'), idx = src.getIndex()!, pos: number[] = [], nor: number[] = []
  type P = { at: THREE.Vector3; n: THREE.Vector3; h: number }
  const read = (i: number): P => { const at = new THREE.Vector3().fromBufferAttribute(p, i); return { at, n: new THREE.Vector3().fromBufferAttribute(n, i), h: inside(at) } }
  const mix = (a: P, b: P): P => { const k = a.h / (a.h - b.h); return { at: a.at.clone().lerp(b.at, k), n: a.n.clone().lerp(b.n, k).normalize(), h: 0 } }
  for (let i = 0; i < idx.count; i += 3) {
    const tri = [0, 1, 2].map((k) => read(idx.getX(i + k))), left: P[] = []
    tri.forEach((a, k) => { const b = tri[(k + 1) % 3]!; if (a.h >= 0) left.push(a); if (a.h >= 0 !== b.h >= 0) left.push(mix(a, b)) })
    for (let k = 1; k + 1 < left.length; k++) for (const v of [left[0]!, left[k]!, left[k + 1]!]) { pos.push(v.at.x, v.at.y, v.at.z); nor.push(v.n.x, v.n.y, v.n.z) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  return mergeVertices(g, 1e-4)
}

/**
 * Отдельная коронка: корень срезан ровно — cut, высота от шейки (чуть ниже десны). Керамика — цвет A2: у шейки теплее, к бугру светлее
 * и холоднее.
 */
function crown(fdi: number, cut = -0.2, shade: readonly number[] = [0.955, 0.93, 0.87]) {
  const right = rightOf(fdi), up = upOf(fdi), t = metaOf(fdi), h = (y: number) => (t.neck[1]! - y) * up - cut
  const g = slice(bufferOf(meshes.get(`t${right}`)!, right !== fdi), (v) => h(v.y)), p = g.getAttribute('position'), col: number[] = []
  for (let i = 0; i < p.count; i++) {
    const q = h(p.getY(i)) / (t.crown - cut), warm = 1 - smooth(0, 0.55, q), tip = smooth(0.7, 1, q) * (fdi % 10 < 4 ? 0.5 : 0.2)
    shade.forEach((c, k) => col.push((c * (1 - warm * [0.02, 0.07, 0.15][k]!) + ([0.87, 0.9, 0.92][k]! - c) * tip) ** 2.2))
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}
/** Поставить на стол: зуб — шейкой вниз, середина — в начале координат, наружной стороной к зрителю. */
function stand(g: THREE.BufferGeometry, fdi: number, material: THREE.Material, turn = 0) {
  const t = metaOf(fdi), up = upOf(fdi), inner = new THREE.Mesh(g, material), holder = new THREE.Group()
  inner.position.set(-t.neck[0]!, -t.neck[1]!, -t.neck[2]!)
  const flip = new THREE.Group(); flip.add(inner); if (up > 0) flip.rotation.x = Math.PI
  const face = new THREE.Group(); face.add(flip)
  const out = new THREE.Vector3(t.out[0], 0, up > 0 ? -t.out[2]! : t.out[2])
  face.rotation.y = -Math.atan2(out.x, out.z) + turn
  holder.add(face)
  return cast(holder)
}

/** Сгладить бугры: так выглядит каркас под керамику. Край у шейки остаётся на месте. */
function calm(src: THREE.BufferGeometry, rounds: number, shrink = 1) {
  const bare = new THREE.BufferGeometry(); bare.setAttribute('position', src.getAttribute('position')); bare.setIndex(src.getIndex())
  const g = mergeVertices(bare, 1e-4), p = g.getAttribute('position'), idx = g.getIndex()!, near: Set<number>[] = Array.from({ length: p.count }, () => new Set<number>()), sides = new Map<string, number>()
  for (let i = 0; i < idx.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const x = idx.getX(i + a!), y = idx.getX(i + b!), k = x < y ? `${x}-${y}` : `${y}-${x}`
    near[x]!.add(y); near[y]!.add(x); sides.set(k, (sides.get(k) ?? 0) + 1)
  }
  const edge = new Set<number>(); for (const [k, n] of sides) if (n === 1) k.split('-').forEach((v) => edge.add(Number(v)))
  let cur = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i))
  const mid = cur.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(cur.length)
  for (let round = 0; round < rounds; round++) cur = cur.map((v, i) => { if (edge.has(i)) return v; const s = new THREE.Vector3(); near[i]!.forEach((k) => s.add(cur[k]!)); return s.divideScalar(near[i]!.size || 1).lerp(v, 0.4) })
  cur.forEach((v, i) => p.setXYZ(i, mid.x + (v.x - mid.x) * shrink, v.y, mid.z + (v.z - mid.z) * shrink))
  g.computeVertexNormals()
  return g
}

/** Челюсть на столе: зубы вверх; что из чего — говорит look. */
function jaw(upper: boolean, look: (fdi: number) => THREE.Material | null, gum: THREE.Material | null, base = true) {
  const group = new THREE.Group(), g = bufferOf(meshes.get(upper ? 'gum-upper' : 'gum-lower')!)
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!, out = upper ? max.y : min.y
  if (gum) group.add(new THREE.Mesh(g, gum))
  for (const q of upper ? [1, 2] : [3, 4]) for (let n = 1; n <= 7; n++) { const m = look(q * 10 + n); if (m) group.add(new THREE.Mesh(tooth(q * 10 + n), m)) }
  if (gum && base) {
    // Цоколь: подрезанная подковой пластина, как у модели из лаборатории
    const w = max.x + 0.25, front = max.z + 0.3, back = min.z - 0.1, shape = new THREE.Shape()
    shape.moveTo(-w, -back); shape.lineTo(-w, -(front - 3.2)); shape.lineTo(-w * 0.55, -front); shape.lineTo(w * 0.55, -front); shape.lineTo(w, -(front - 3.2)); shape.lineTo(w, -back); shape.closePath()
    const b = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 4 })
    b.rotateX(-Math.PI / 2); b.translate(0, upper ? out - 0.55 : out - 0.35, 0)
    group.add(new THREE.Mesh(b, gum))
  }
  const mid = new THREE.Vector3(0, 0, (min.z + max.z) / 2), holder = new THREE.Group()
  group.position.set(0, 0, -mid.z)
  holder.add(group)
  if (upper) { holder.rotation.x = Math.PI; const h = new THREE.Group(); holder.rotation.z = 0; h.add(holder); h.rotation.y = Math.PI; return cast(h) }
  return cast(holder)
}

/** Поверхность, раздутая наружу: капа на зубах, седло протеза на десне. */
function shell(src: THREE.BufferGeometry, by: number, inside: (v: THREE.Vector3) => number) {
  const g = slice(src, inside), p = g.getAttribute('position'), n = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * by, p.getY(i) + n.getY(i) * by, p.getZ(i) + n.getZ(i) * by)
  return g
}
const hit = (g: THREE.BufferGeometry, from: THREE.Vector3, dir: THREE.Vector3) => new THREE.Raycaster(from, dir).intersectObject(new THREE.Mesh(g, plaster))[0]?.point
const wire = (pts: THREE.Vector3[], radius: number, m: THREE.Material) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 120, radius, 14), m)

/** Прозрачная капа над гипсовой моделью. */
function aligner() {
  const group = new THREE.Group(), model = jaw(false, () => plaster, plaster), up = new THREE.Group()
  for (const q of [3, 4]) for (let n = 1; n <= 7; n++) { const fdi = q * 10 + n, t = metaOf(fdi); up.add(new THREE.Mesh(shell(tooth(fdi), 0.045, (v) => v.y - t.neck[1]! + 0.12), clear)) }
  const g = model.children[0]!
  up.position.copy(g.position); up.position.y += 0.78
  group.add(model, cast(up)); return group
}

/** Бюгельный протез: дуга, кламмеры на 34 и 44, сёдла с зубами. */
function clasped() {
  const holder = jaw(false, (n) => (n % 10 <= 4 ? plaster : ceramic), plaster), inside = holder.children[0]!, gum = bufferOf(meshes.get('gum-lower')!), V = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2])
  for (const side of [1, -1]) {
    const five = metaOf(side > 0 ? 35 : 45)
    inside.add(new THREE.Mesh(shell(gum, 0.07, (v) => { const a = five.neck[2]! + 0.3 - v.z, b = v.y - five.neck[1]! + 0.9; return v.x * side > 0 ? a + b - Math.hypot(a, b) : -1 }), acrylic))
  }
  const bar = [36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46].map((fdi) => {
    const t = metaOf(fdi), out = V(t.out), from = V(t.neck).addScaledVector(out, -2.1).setY(t.neck[1]! - 0.62), p = hit(gum, from, out) ?? V(t.neck)
    return p.addScaledVector(out, -0.09)
  })
  inside.add(wire(bar, 0.11, steel))
  for (const fdi of [34, 44]) {
    const t = metaOf(fdi), g = tooth(fdi), out = V(t.out), along = V(t.along), from = V(t.neck).setY(t.neck[1]! + 0.42), ring: THREE.Vector3[] = []
    for (let a = -105; a <= 160; a += 6) { const k = a * Math.PI / 180, dir = along.clone().multiplyScalar(Math.cos(k)).addScaledVector(out, Math.sin(k)), p = hit(g, from, dir); if (p) ring.push(p.addScaledVector(dir, 0.028).add(new THREE.Vector3(0, -0.1 * Math.sin(Math.abs(k) / 2), 0))) }
    inside.add(wire(ring, 0.048, steel))
    const back = ring.reduce((best, p) => (p.clone().sub(from).dot(along) > best.clone().sub(from).dot(along) ? p : best))
    inside.add(wire([back.clone(), back.clone().addScaledVector(along, 0.1).setY(back.y - 0.2), back.clone().addScaledVector(along, 0.22).setY(back.y - 0.55)], 0.05, steel))
  }
  return cast(holder)
}

type Shot = { bg: [string, string]; make: () => THREE.Object3D; az: number; el: number; fill?: number; lift?: number; at?: [number, number, number]; r?: number; fov?: number }
const SHOTS: Record<string, Shot> = {
  korona: { bg: ['#f5fbfa', '#b9dcd6'], az: 26, el: 34, fill: 0.56, make: () => stand(crown(16), 16, ceramic) },
  metal: { bg: ['#f6f8fa', '#c3cfda'], az: 6, el: 26, fill: 0.76, make: () => {
    const g = new THREE.Group(), step = 1.62
    const a = stand(calm(crown(16), 60, 0.94), 16, metal, 0.35), b = stand(calm(crown(16), 14, 0.97), 16, opaque, 0.35), c = stand(crown(16), 16, ceramic, 0.35)
    a.position.x = -step; c.position.x = step; g.add(a, b, c); return g
  } },
  most: { bg: ['#fcf8f1', '#dfd0b9'], az: 62, el: 30, at: [2.5, -0.25, 0.95], r: 11.4, make: () => jaw(false, (n) => ([34, 35, 36].includes(n) ? ceramic : plaster), plaster) },
  vinir: { bg: ['#f3f7fc', '#bccfe4'], az: 0, el: 12, at: [0, 0.05, 2], r: 12.6, make: () => jaw(true, (n) => (n % 10 <= 3 ? ceramic : plaster), plaster) },
  implant: { bg: ['#f1f7fb', '#b9d1e3'], az: 18, el: 12, fill: 0.74, make: () => {
    const g = new THREE.Group(), k = 0.27
    const body = new THREE.Mesh(implantBody(1.35, k, { taper: 0.2 }), titanium), top = new THREE.Mesh(abutmentOuter(0.62, k, 0.02), titanium)
    const c = stand(crown(46), 46, ceramic, 0.35); c.position.y = 1.02
    g.add(body, top, c); return cast(g)
  } },
  kapa: { bg: ['#f2f9fb', '#a9d2df'], az: 28, el: 30, fill: 0.84, make: aligner },
  byugel: { bg: ['#f7f6f2', '#cfc8b8'], az: 152, el: 50, fill: 0.92, lift: 0, make: clasped },
  protez: { bg: ['#fbf4f3', '#e5c9c6'], az: 24, el: 36, fill: 0.66, make: () => jaw(false, () => ceramic, acrylic, false) },
}

function gradient([a, b]: [string, string]) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 900
  const g = c.getContext('2d')!, f = g.createRadialGradient(560, 380, 40, 600, 470, 860)
  f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, 1200, 900)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

/** Случайные, но всегда одни и те же числа: снимок повторяется. */
function dice(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 } }

async function shoot(name: string): Promise<string> {
  const s = SHOTS[name]!, scene = new THREE.Scene(), rnd = dice(7)
  scene.background = gradient(s.bg); scene.environment = studio; scene.environmentIntensity = 0.48
  const work = s.make(); scene.add(work); work.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(work), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3())
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.4, color: '#17383a' }))
  floor.rotation.x = -Math.PI / 2; floor.position.y = box.min.y; floor.receiveShadow = true; scene.add(floor)
  const reach = Math.max(size.x, size.y, size.z) * 1.6
  const light = (color: string, power: number) => {
    const l = new THREE.DirectionalLight(color, power); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.02; l.shadow.bias = -0.0004
    Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 60 }); l.target.position.copy(mid); scene.add(l, l.target); return l
  }
  const key = light('#fff4e4', 2.25), sky = light('#eef6ff', 1.1)
  const rim = new THREE.DirectionalLight('#dcefff', 0.7); rim.position.set(6, 5, -8); scene.add(rim)
  const az = THREE.MathUtils.degToRad(num('az', s.az)), el = THREE.MathUtils.degToRad(num('el', s.el)), camera = new THREE.PerspectiveCamera(s.fov ?? 22, W / H, 0.1, 200)
  const look = s.at ? new THREE.Vector3(...s.at) : mid.clone()
  const place = (r: number) => { camera.position.set(look.x + r * Math.sin(az) * Math.cos(el), look.y + r * Math.sin(el), look.z + r * Math.cos(az) * Math.cos(el)); camera.lookAt(look); camera.updateMatrixWorld(true) }
  if (s.at) place(num('r', s.r ?? 14))
  else {
    // Предмет занимает fill кадра и стоит посередине: по точкам самой модели, а не по коробке
    const pts: THREE.Vector3[] = []
    work.traverse((o) => { if (o instanceof THREE.Mesh) { const p = (o.geometry as THREE.BufferGeometry).getAttribute('position'), used = o.geometry.getIndex(); for (let i = 0; i < (used?.count ?? p.count); i += 7) pts.push(new THREE.Vector3().fromBufferAttribute(p, used ? used.getX(i) : i).applyMatrix4(o.matrixWorld)) } })
    let r = 20
    for (let k = 0; k < 14; k++) {
      place(r)
      const n = pts.map((v) => v.clone().project(camera)), x = n.map((v) => v.x), y = n.map((v) => v.y), x0 = Math.min(...x.slice(0, 1e5)), x1 = Math.max(...x.slice(0, 1e5)), y0 = Math.min(...y.slice(0, 1e5)), y1 = Math.max(...y.slice(0, 1e5))
      const half = r * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), side = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), upward = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      look.addScaledVector(side, ((x0 + x1) / 2) * half * (W / H)).addScaledVector(upward, ((y0 + y1) / 2 + (s.lift ?? 0.04)) * half)
      r *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / (s.fill ?? 0.6)
    }
    place(r)
  }
  const sum = new Float32Array(W * H * 3), gl = renderer.getContext(), px = new Uint8Array(W * H * 4)
  for (let i = 0; i < SAMPLES; i++) {
    const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * 3.4
    key.position.set(mid.x - 7 + Math.cos(a) * q, mid.y + 13 + Math.sin(a) * q * 0.4, mid.z + 7 + Math.sin(a) * q)
    const b = rnd() * Math.PI * 2, u = Math.sqrt(rnd()) * 0.96
    sky.position.set(mid.x + Math.cos(b) * u * 20, mid.y + Math.sqrt(1 - u * u) * 20, mid.z + Math.sin(b) * u * 20)
    // Сглаживание краёв — сдвигом камеры на долю точки
    camera.setViewOffset(W, H, rnd() - 0.5, rnd() - 0.5, W, H)
    renderer.render(scene, camera)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)
    for (let k = 0, m = 0; k < px.length; k += 4) { sum[m++]! += px[k]!; sum[m++]! += px[k + 1]!; sum[m++]! += px[k + 2]! }
  }
  const out = document.createElement('canvas'); out.width = W; out.height = H
  const ctx = out.getContext('2d')!, img = ctx.createImageData(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const from = ((H - 1 - y) * W + x) * 3, to = (y * W + x) * 4; for (let c = 0; c < 3; c++) img.data[to + c] = sum[from + c]! / SAMPLES; img.data[to + 3] = 255 }
  ctx.putImageData(img, 0, 0)
  return out.toDataURL('image/png')
}
Object.assign(window, { shoot, shots: Object.keys(SHOTS) })
document.body.dataset.ready = '1'
