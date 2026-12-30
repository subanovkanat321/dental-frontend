import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { porcelain, bakeMatrix, smoothSurface } from '../atlas/engine/porcelain'
import { realToothFrame, realToothGeometry } from '../atlas/engine/realParts'
import { loadRealJaw, realTooth } from '../atlas/geometry/realJaw'
import { watchVisible } from '../lib/visibleLoop'
import { TOOTH3D_COLORS } from '../medical/bigToothText'
import { placesAt, type ImplantKind } from './assembly'
import { abutmentOuter, abutmentShaft, boreOf, crownCavity, implantBody, retainingScrew, SEAT, type BodyShape } from './implantParts'
import { capGeometry, crownBox, modelOf, TOOTH_PART_RU, type ToothPartLabel, type ToothPartTexts } from './scene'

/** Форма тела: длина и толщина — относительно обычного конусного. */
const SHAPES: Record<ImplantKind, BodyShape & { long: number; thick: number; ceramic?: boolean }> = {
  tapered: { long: 1, thick: 1, taper: 0.28 }, straight: { long: 1, thick: 1, taper: 0.02, turns: 12 }, ceramic: { long: 1, thick: 1.04, taper: 0.16, turns: 8, ceramic: true },
  short: { long: 0.68, thick: 1.1, taper: 0.12, turns: 7 }, narrow: { long: 1.04, thick: 0.8, taper: 0.2, turns: 13 }, wide: { long: 0.9, thick: 1.3, taper: 0.24, turns: 8 },
}

export interface ImplantView {
  /** 0 — части врозь, 1 — собрано */
  setProgress(p: number): void
  setCut(on: boolean): void
  setKind(kind: ImplantKind): void
  drag(dx: number, dy: number): void
  onLabels(cb: (labels: ToothPartLabel[]) => void, texts?: ToothPartTexts): void
  resize(width: number, height: number): void
  dispose(): void
}

/**
 * Имплант по деталям: тело с гнездом, абатмент, винт и коронка этого зуба. «В разрезе» срезана передняя половина тела,
 * абатмента и коронки; винт, как на чертежах, не режем — видно, как он идёт по резьбе.
 *
 * Срез — изнанка детали, закрашенная ровным цветом со штриховкой: у выпуклой детали она закрывает ровно место среза.
 * Гнёзда и шахты — свои поверхности внутрь, они ближе к зрителю и ложатся поверх.
 */
export async function createImplantView(canvas: HTMLCanvasElement, number: number, start: { progress: number; cut: boolean; kind: ImplantKind }): Promise<ImplantView> {
  const model = modelOf(number)
  const real = model && realTooth(model.fdi)
  if (!model || !real) throw new Error('Нет модели зуба')
  const meshes = await loadRealJaw()
  const src = realToothGeometry(model.fdi, meshes)
  if (!src) throw new Error('Нет модели зуба')
  const f = realToothFrame(model.fdi)
  const toLocal = new THREE.Matrix4().makeBasis(f.along, f.axis, f.out).transpose().multiply(new THREE.Matrix4().makeTranslation(-f.neck.x, -f.neck.y, -f.neck.z))
  bakeMatrix(src, toLocal)
  const tooth = smoothSurface(src)
  src.dispose()
  const box = crownBox(tooth)
  tooth.dispose()

  const radius = Math.min(box.hw, box.hd) * 0.42, length = real.rootLen * 0.95, height = box.top * 0.56
  const stub = Math.min(length * 0.68 * 0.32, height * 0.62), canal = length * 0.68 * 0.8
  // Головка винта садится на уступ шахты, конец — чуть выше дна канала
  const head = radius * 0.42, headY = height * SEAT + head * 0.79, screwLen = headY - head * 0.7 + canal * 0.96
  const sizes = { height, stub, screw: screwLen, crown: box.top }

  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }
  const own = <T extends THREE.Material>(m: T): T => { mats.push(m); return m }

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6), cutWorld = new THREE.Plane(), clip = [cutWorld]
  const ratio = Math.min(window.devicePixelRatio || 1, (navigator.hardwareConcurrency || 8) <= 4 ? 1.5 : 2)
  /** Срез: ровный цвет и косая штриховка, как на чертеже; у соседних деталей — в разные стороны. */
  const face = (color: string, slant: 1 | -1) => {
    const m = own(new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, clippingPlanes: clip }))
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float cutLine = smoothstep(0.78, 0.9, fract((gl_FragCoord.x + ${slant.toFixed(1)} * gl_FragCoord.y) / ${(11 * ratio).toFixed(1)}));
        outgoingLight *= 1.0 - 0.13 * cutLine;
        #include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => `cut-face-${slant}`
    return m
  }
  const metal = (color: string, roughness = 0.3) => own(new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, clippingPlanes: clip }))
  // Гнездо — изнанка своей поверхности: видно дальнюю стенку, ближняя срезана
  const hollow = (color: string, metalness = 1) => own(new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.45, side: THREE.BackSide, clippingPlanes: clip }))

  const root = new THREE.Group(), pivot = new THREE.Group()
  pivot.add(root)
  root.scale.setScalar(model.scale)
  const bodyRig = new THREE.Group(), abutRig = new THREE.Group(), screwRig = new THREE.Group(), capRig = new THREE.Group()
  root.add(bodyRig, abutRig, screwRig, capRig)

  // ---------- Тело: меняется вместе с формой ----------
  const titan = metal('#aab4bd', 0.3), white = own(new THREE.MeshStandardMaterial({ color: '#f3efe6', metalness: 0, roughness: 0.35, clippingPlanes: clip }))
  const titanCut = face('#93a5bd', 1), whiteCut = face('#e6dcc6', 1), titanHole = hollow('#74808c'), whiteHole = hollow('#c9bfab', 0)
  let bodyGeos: THREE.BufferGeometry[] = []
  let bodyLen = length
  const build = (kind: ImplantKind) => {
    const s = SHAPES[kind], r = radius * s.thick
    bodyLen = length * s.long
    for (const g of bodyGeos) g.dispose()
    bodyRig.clear()
    // Гнездо у всех форм одно — под тот же абатмент, поэтому доля радиуса своя
    bodyGeos = [implantBody(bodyLen, r, { ...s, bore: Math.min(0.96, radius * 0.64 / r) }), boreOf(radius, stub * 1.02, canal)]
    const [body, bore] = bodyGeos as [THREE.BufferGeometry, THREE.BufferGeometry]
    bodyRig.add(new THREE.Mesh(body, s.ceramic ? white : titan), new THREE.Mesh(body, s.ceramic ? whiteCut : titanCut), new THREE.Mesh(bore, s.ceramic ? whiteHole : titanHole))
  }
  build(start.kind)

  // ---------- Абатмент ----------
  const outer = keep(abutmentOuter(height, radius, stub))
  abutRig.add(new THREE.Mesh(outer, metal('#c3cbd2', 0.24)), new THREE.Mesh(outer, face('#b4c1cf', -1)), new THREE.Mesh(keep(abutmentShaft(height, radius, stub)), hollow('#6c7884')))

  // ---------- Винт: синий, как анодированные винты у врача; не режем ----------
  const pin = retainingScrew(screwLen, head)
  const blue = own(new THREE.MeshStandardMaterial({ color: '#2f6fd6', metalness: 0.85, roughness: 0.3 }))
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b9c3cc', metalness: 1, roughness: 0.28 }))
  const dark = own(new THREE.MeshStandardMaterial({ color: '#12254a', metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }))
  ;(pin.children as THREE.Mesh[]).forEach((m, i) => { keep(m.geometry); m.material = i === 0 ? blue : i === 1 ? steel : dark })
  screwRig.add(pin)

  // ---------- Коронка ----------
  const cap = keep(capGeometry(model.fdi, meshes, toLocal, box))
  cap.translate(-box.cx, 0, -box.cz)
  // Снаружи — глазурованная керамика, изнанка — срез; передняя сторона отдельно, иначе фарфор закрасил бы штриховку
  const glaze = own(new THREE.MeshStandardMaterial({ color: TOOTH3D_COLORS.crown, roughness: 0.3, clippingPlanes: clip }))
  porcelain(glaze, { gloss: 1.8 })
  capRig.add(new THREE.Mesh(cap, glaze), new THREE.Mesh(cap, face('#ead9b8', 1)), new THREE.Mesh(keep(crownCavity(height, radius)), hollow('#cdb88f', 0)))

  const scene = new THREE.Scene()
  scene.add(pivot, new THREE.AmbientLight('#ffffff', 0.7))
  const key = new THREE.DirectionalLight('#ffffff', 1.6), fill = new THREE.DirectionalLight('#eef6ff', 0.7)
  key.position.set(-2, 4, 4)
  fill.position.set(3, 1, 2)
  scene.add(key, fill)
  const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 200)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.localClippingEnabled = true
  renderer.setPixelRatio(ratio)
  renderer.setClearColor(0x000000, 0)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env
  pmrem.dispose()

  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  let progress = start.progress, cutOn = start.cut, cutK = cutOn ? 1 : 0
  let yaw = -0.5, pitch = 0.2, lastDrag = -Infinity, last = performance.now(), raf = 0, dead = false, aspect = 1
  let labelCb: ((l: ToothPartLabel[]) => void) | null = null, texts = TOOTH_PART_RU
  const reach = Math.max(box.hw, box.hd) * 1.1
  /** Сколько места занимает имплант сейчас: собранный — крупно, по частям — отъезжаем ровно настолько, чтобы влез. */
  const span = () => {
    const at = placesAt(progress, sizes)
    const top = Math.max(box.top * 1.04 + at.crown, headY + head + at.screw), bottom = -bodyLen
    return { at, top, bottom, tall: (top - bottom) * model.scale }
  }
  let zoom = 0
  const right = new THREE.Vector3()
  const labels = (at: ReturnType<typeof placesAt>): ToothPartLabel[] => {
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    const one = (name: string, text: string, y: number, side: 'left' | 'right', wide: number): ToothPartLabel => {
      const p = root.localToWorld(new THREE.Vector3(0, y, 0)).addScaledVector(right, (side === 'right' ? 1 : -1) * wide * model.scale).project(camera)
      return { key: name, text, x: (p.x + 1) / 2, y: (1 - p.y) / 2, tx: (p.x + 1) / 2, side }
    }
    const out = [one('top', texts.crown, box.top * 0.6 + at.crown, 'right', reach * 0.75), one('root', texts.implant, -bodyLen * 0.62, 'right', radius * 0.7)]
    // Собран и цел — абатмент и винт внутри коронки: подпись показывала бы на керамику
    if (at.crown > box.top * 0.55 || cutK > 0.9) out.push(one('abut', texts.abutment, height * 0.2 + at.abutment, 'left', radius))
    if (at.screw > height * 0.7 || cutK > 0.9) out.push(one('pin', texts.screw, headY + at.screw, 'left', head * 0.6))
    return out
  }

  const frame = (now: number) => {
    if (dead) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const want = cutOn ? 1 : 0
    cutK = still ? want : cutK + (want - cutK) * Math.min(1, dt * 5)
    const s = span()
    abutRig.position.y = s.at.abutment
    screwRig.position.y = headY + s.at.screw
    // Правая резьба: сверху — по часовой стрелке
    pin.rotation.y = -s.at.turns * Math.PI * 2
    capRig.position.y = s.at.crown
    root.position.y = -(s.top + s.bottom) / 2 * model.scale
    if (!still && now - lastDrag > 3000) {
      if (cutOn) {
        // Срез всегда к зрителю: только покачивается
        const d = Math.atan2(Math.sin(0.3 * Math.sin(now / 2600) - yaw), Math.cos(0.3 * Math.sin(now / 2600) - yaw))
        yaw += d * Math.min(1, dt * 2.5)
        pitch += (0.12 - pitch) * Math.min(1, dt * 2)
      } else yaw += dt * 0.3
    }
    pivot.rotation.set(pitch, yaw, 0)
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    // По ширине — с местом для подписей по бокам
    const need = Math.max(s.tall / 2 / half * 1.16, reach * model.scale * 2.1 / half / aspect)
    zoom = zoom === 0 || still ? need : zoom + (need - zoom) * Math.min(1, dt * 6)
    camera.position.set(0, 0, zoom + reach)
    camera.updateProjectionMatrix()
    pivot.updateMatrixWorld(true)
    cutPlane.constant = cutK < 0.002 ? 1e6 : (1 - cutK) * reach * 1.6
    cutWorld.copy(cutPlane).applyMatrix4(root.matrixWorld)
    renderer.render(scene, camera)
    labelCb?.(labels(s.at))
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  const unwatch = watchVisible(canvas, (on) => {
    if (dead) return
    cancelAnimationFrame(raf)
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame) }
  })

  return {
    setProgress(p) { progress = p },
    setCut(on) { cutOn = on },
    setKind(kind) { build(kind) },
    drag(dx, dy) {
      lastDrag = performance.now()
      yaw += dx * 0.01
      pitch = Math.max(-0.3, Math.min(0.9, pitch + dy * 0.01))
      // Из-за среза назад не заглядываем: там пустая изнанка
      if (cutOn) yaw = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(yaw), Math.cos(yaw))))
    },
    onLabels(cb, t = TOOTH_PART_RU) { labelCb = cb; texts = t },
    resize(width, height2) {
      if (width <= 0 || height2 <= 0) return
      renderer.setSize(width, height2, false)
      camera.aspect = aspect = width / height2
      zoom = 0
    },
    dispose() {
      dead = true
      unwatch()
      cancelAnimationFrame(raf)
      for (const g of [...geos, ...bodyGeos]) g.dispose()
      for (const m of mats) m.dispose()
      env.dispose()
      renderer.dispose()
    },
  }
}
