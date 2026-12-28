/** Проба вида: зубы и десна на светлом фоне. ?open=0…1 &yaw= &pitch= &gum= &w= &h= */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { ALL_FDI, isUpper } from '../../src/atlas/fdi'
import { loadRealJaw, realTooth } from '../../src/atlas/geometry/realJaw'
import { realToothFrame, realToothGeometry } from '../../src/atlas/engine/realParts'
import { buildGum, LEVEL, type Jaw } from './gum'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => Number(q.get(k) ?? d)
const W = num('w', 900), H = num('h', 640)
declare global { interface Window { ready?: boolean; failed?: string; info?: unknown } }

const lin = (c: number) => c ** 2.2
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Эмаль: белая, у шейки теплее и темнее (рядом десна), между зубами темнее, режущий край прозрачнее. */
function paint(geo: THREE.BufferGeometry, fdi: number) {
  const f = realToothFrame(fdi), t = realTooth(fdi)!, p = geo.getAttribute('position'), c = geo.getAttribute('color') as THREE.BufferAttribute
  const v = new THREE.Vector3(), up = new Float32Array(p.count)
  geo.setAttribute('up', new THREE.BufferAttribute(up, 1))
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(f.neck)
    const h = up[i] = v.dot(f.axis), u = v.dot(f.along), w = v.dot(f.out), q = h / t.crownH
    const warm = 1 - smooth(0, 0.6, q), edge = smooth(0.75, 1, q) * (fdi % 10 < 4 ? 0.45 : 0.15)
    const side = Math.abs(u) / (Math.hypot(u, w) || 1)
    const dark = h < 0 ? 0.92 : 1 - 0.2 * (1 - smooth(0.04, 0.34, q)) - 0.26 * smooth(0.6, 1, side) * (1 - smooth(0.6, 1, q))
    if (h < 0) { const d = smooth(0, -t.rootLen, h); c.setXYZ(i, lin(0.9 - 0.06 * d), lin(0.81 - 0.08 * d), lin(0.67 - 0.09 * d)); continue }
    const col = [0.94, 0.915, 0.865].map((x, k) => (x * (1 - warm * [0.03, 0.08, 0.17][k]!) + ([0.88, 0.9, 0.91][k]! - x) * edge) * dark)
    c.setXYZ(i, lin(col[0]!), lin(col[1]!), lin(col[2]!))
  }
}

async function main() {
  const canvas = document.querySelector('canvas')!
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H); renderer.setPixelRatio(num('dpr', 1))
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#e6f3f3')
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.05).texture
  scene.environmentIntensity = 0.45
  const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 100)
  const rig = new THREE.Group()
  const light = (c: string, i: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); rig.add(l, l.target) }
  light('#fff6ea', 2.3, 2, 5, 7); light('#fff1e4', 0.9, 0, -6, 6); light('#eef4ff', 0.6, -7, 1, 2); light('#eef4ff', 0.6, 7, 1, 2)
  scene.add(rig, new THREE.HemisphereLight('#ffffff', '#d9c7b8', 0.35))
  const meshes = await loadRealJaw()
  const upper = new THREE.Group(), lower = new THREE.Group(), model = new THREE.Group()
  model.add(upper, lower); model.rotation.x = LEVEL
  const enamel = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18, ior: 1.55 })
  const glass = num('gum', 1) < 1
  enamel.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float up; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = up;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${glass ? '' : 'if (vUp < -0.25) discard;'}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat crownM = smoothstep(-0.06, 0.06, vUp); roughnessFactor = mix(0.65, roughnessFactor, crownM);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= mix(0.1, 1.0, crownM);')
      .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
      { float nv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0); float rim = pow(1.0 - nv, 1.8);
        gl_FragColor.rgb *= mix(vec3(1.0), mix(vec3(0.66, 0.56, 0.47), vec3(0.74, 0.68, 0.63), crownM), rim * 0.7); }`)
  }
  for (const fdi of ALL_FDI) {
    if (q.has('no8') && fdi % 10 === 8) continue
    if ((q.get('hide') ?? '').split(',').includes(String(fdi))) continue
    const geo = realToothGeometry(fdi, meshes); if (!geo) continue
    paint(geo, fdi)
    ;(isUpper(fdi) ? upper : lower).add(new THREE.Mesh(geo, enamel))
  }
  const gumMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, depthWrite: !glass, side: THREE.FrontSide, color: q.get('pink') ? `#${q.get('pink')}` : '#ffffff', roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color('#ffb0bd'), transparent: num('gum', 1) < 1, opacity: num('gum', 1) })
  const info: unknown[] = []
  for (const jaw of ['upper', 'lower'] as Jaw[]) {
    if (q.get('gum') === '0') continue
    const { mesh, stats } = buildGum(jaw, meshes, num('step', 0.06))
    info.push([jaw, stats, mesh.indices.length / 3])
    // Короткая десна: глубже отметки — сжать по вертикали
    const col = new Float32Array(mesh.positions.length)
    const margin = new THREE.Color(q.get('c1') ? `#${q.get('c1')}` : '#e27c90'), body = new THREE.Color(q.get('c2') ? `#${q.get('c2')}` : '#c24462'), deepC = new THREE.Color(q.get('c3') ? `#${q.get('c3')}` : '#a92f50'), cc = new THREE.Color()
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const P = mesh.positions, lv = P[i + 1]! * Math.cos(LEVEL) + P[i + 2]! * Math.sin(LEVEL), k = jaw === 'upper' ? lv - 0.75 : -lv - 1.5
      cc.copy(margin).lerp(body, smooth(0, 0.7, k)).lerp(deepC, smooth(0.8, 2, k)); cc.toArray(col, i)
    }
    const short = num('short', glass ? 0 : 0.42), y0 = jaw === 'upper' ? 1.5 : 2.15
    if (short) for (let i = 0; i < mesh.positions.length; i += 3) {
      const P = mesh.positions, lv = P[i + 1]! * Math.cos(LEVEL) + P[i + 2]! * Math.sin(LEVEL), k = (jaw === 'upper' ? lv : -lv) - y0
      if (k > 0) { const d = (jaw === 'upper' ? -1 : 1) * k * short; P[i + 1] = P[i + 1]! + d * Math.cos(LEVEL); P[i + 2] = P[i + 2]! + d * Math.sin(LEVEL) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3)); g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(mesh.indices, 1)); g.computeVertexNormals()
    ;(jaw === 'upper' ? upper : lower).add(new THREE.Mesh(g, gumMat))
  }
  // Раскрытие: поворот нижней вокруг сустава из прикуса
  const open = num('open', 0.5), HY = 0.7, HZ = -8.2, a = open * 0.42
  lower.matrixAutoUpdate = false
  lower.matrix.makeTranslation(0, HY + 1.07, HZ).multiply(new THREE.Matrix4().makeRotationX(a)).multiply(new THREE.Matrix4().makeTranslation(0, -HY, -HZ))
  scene.add(model)
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3())
  const yaw = (num('yaw', -28) * Math.PI) / 180, pitch = (num('pitch', 4) * Math.PI) / 180, sz = box.getSize(new THREE.Vector3()), tanV = Math.tan((12 * Math.PI) / 180)
  const dist = num('dist', Math.max((sz.y * 0.5) / tanV, (Math.hypot(sz.x, sz.z) * 0.46) / (tanV * camera.aspect)) * num('zoom', 1) + 2)
  camera.position.set(c.x + dist * Math.sin(yaw) * Math.cos(pitch), c.y + dist * Math.sin(pitch), c.z + dist * Math.cos(yaw) * Math.cos(pitch))
  camera.lookAt(c); rig.position.copy(c); rig.rotation.y = yaw
  renderer.render(scene, camera)
  window.info = info; window.ready = true
}
main().catch((e: unknown) => { window.failed = e instanceof Error ? `${e.message}\n${e.stack}` : String(e) })
