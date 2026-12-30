import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

import { bufferOf, enamel, loadEvenJaw, metaOf, rightOf } from '../../src/jaw3d/scene/evenModel'

// Картинка первого экрана сайта лаборатории (public/about/lab-model.webp): наша нижняя челюсть, отлитая в гипсе, и на ней
// керамические коронки. Снять — tools/lab-model/make.mjs.
const canvas = document.querySelector<HTMLCanvasElement>('#c')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(1800, 1520, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.55
const camera = new THREE.PerspectiveCamera(24, 1800 / 1520, 0.1, 100)
const sun = new THREE.DirectionalLight('#fff4e4', 2.6)
sun.position.set(-6, 11, 7)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.radius = 6
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 })
const fill = new THREE.DirectionalLight('#dff3f0', 0.7)
fill.position.set(8, 4, 4)
scene.add(sun, fill, new THREE.HemisphereLight('#ffffff', '#cfe3df', 0.35))

/** Зубы под керамикой: передний мост и две одиночные коронки — остальные остаются гипсовыми. */
const CERAMIC = new Set([43, 42, 41, 31, 32, 33, 46, 35])
const plaster = new THREE.MeshStandardMaterial({ color: '#e6d3ad', roughness: 0.92, side: THREE.DoubleSide })
const ceramic = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, ior: 1.55 })
const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; scene.add(x); return x }

const meshes = await loadEvenJaw()
const gum = bufferOf(meshes.get('gum-lower')!)
gum.computeBoundingBox()
const box = gum.boundingBox!
add(gum, plaster)
for (const q of [3, 4]) for (let n = 1; n <= 7; n++) {
  const fdi = q * 10 + n, right = rightOf(fdi), src = meshes.get(`t${right}`)
  if (!src) continue
  const g = bufferOf(src, right !== fdi)
  enamel(g, metaOf(fdi), n, -1)
  // Корни под гипсом не нужны
  const p = g.getAttribute('position'), up = g.getAttribute('up')
  for (let i = 0; i < p.count; i++) if (up.getX(i) < -0.3) p.setY(i, p.getY(i) + (-0.3 - up.getX(i)))
  add(g, CERAMIC.has(fdi) ? ceramic : plaster)
}
// Цоколь: подрезанная подковой пластина, как у модели из лаборатории
const { min, max } = box, w = max.x + 0.25, front = max.z + 0.3, back = min.z - 0.1
const shape = new THREE.Shape()
shape.moveTo(-w, -back); shape.lineTo(-w, -(front - 3.2)); shape.lineTo(-w * 0.55, -front); shape.lineTo(w * 0.55, -front); shape.lineTo(w, -(front - 3.2)); shape.lineTo(w, -back); shape.closePath()
const base = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 4 })
base.rotateX(-Math.PI / 2)
base.translate(0, min.y - 0.35, 0)
add(base, plaster)
document.title = JSON.stringify({ min: min.toArray(), max: max.toArray() })
const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const mid = new THREE.Vector3(num('x', 0), num('y', min.y * 0.6), (min.z + max.z) / 2 + num('z', 0))
const az = num('az', 28) * Math.PI / 180, el = num('el', 38) * Math.PI / 180, r = num('r', 22)
camera.position.set(mid.x + r * Math.sin(az) * Math.cos(el), mid.y + r * Math.sin(el), mid.z + r * Math.cos(az) * Math.cos(el))
camera.lookAt(mid)
renderer.render(scene, camera)
document.body.dataset.ready = '1'
