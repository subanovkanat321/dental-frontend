/**
 * Вид картинок зубов: белая глянцевая коронка, матовый корень цвета слоновой кости, мягкий свет спереди. Так выглядел первый
 * набросок ряда для листа плана, и владелец 2026-12-28 выбрал его: «а что если такие сделать в плане? и в целом в зубах тоже».
 * Одно место и для вида сбоку (side.ts), и сверху (top.ts): поменяли цвет или свет — `node scripts/tooth-sprites.mjs`.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/** Эмаль и цемент корня, sRGB. */
export const ENAMEL: readonly number[] = [0.955, 0.925, 0.862]
export const CEMENT: readonly number[] = [0.875, 0.8, 0.675]

/** sRGB → линейный цвет вершин three.js. */
export const lin = (c: number) => c ** 2.2
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export type Look = {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; material: THREE.Material
  /** Куда смотрит коронка: 1 — вверх (y > 0), −1 — вниз; от неё материал знает, где эмаль, а где корень */
  uSign: { value: number }
}

export function studio(canvas: HTMLCanvasElement): Look {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02
  const scene = new THREE.Scene()
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.05).texture
  scene.environmentIntensity = 0.42
  const light = (color: string, power: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); return l }
  // Снизу — почти так же ярко, как сверху: иначе верхние коронки серее нижних. Слева и справа — одинаково: картинку зеркалим
  scene.add(light('#fff6ea', 2.5, 0, 5, 7), light('#fff1e4', 1.7, 0, -6, 6), light('#eef4ff', 0.45, -7, 1, 2), light('#eef4ff', 0.45, 7, 1, 2),
    new THREE.HemisphereLight('#ffffff', '#d9c7b8', 0.35))
  const uSign = { value: 1 }
  return { renderer, scene, material: tooth(uSign), uSign }
}

/** Эмаль — глянец, корень — матовый; к краям зуб темнее: объём виден и при прямом свете. */
function tooth(uSign: { value: number }): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.2, sheen: 0.2, sheenColor: new THREE.Color('#fff1e0'), ior: 1.55 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSign = uSign
    const put = (src: string, at: string, code: string) => {
      if (!src.includes(at)) throw new Error(`Шейдер three.js изменился: нет «${at}»`)
      return src.replace(at, `${at}\n${code}`)
    }
    shader.vertexShader = put(put(shader.vertexShader, '#include <common>', 'varying float vMm;'), '#include <begin_vertex>', 'vMm = position.y;')
    let f = put(shader.fragmentShader, '#include <common>', 'varying float vMm;\nuniform float uSign;')
    f = put(f, '#include <roughnessmap_fragment>', 'float crownM = smoothstep(-0.6, 0.6, vMm * uSign);\nroughnessFactor = mix(0.72, roughnessFactor, crownM);')
    f = put(f, '#include <lights_physical_fragment>', 'material.clearcoat *= mix(0.06, 1.0, crownM);')
    shader.fragmentShader = put(f, '#include <tonemapping_fragment>', `{
  float nv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
  float rim = pow(1.0 - nv, 1.7);
  gl_FragColor.rgb *= mix(vec3(1.0), mix(vec3(0.66, 0.56, 0.47), vec3(0.70, 0.62, 0.55), crownM), rim * 0.75);
}`)
  }
  return m
}
