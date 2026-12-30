import * as THREE from 'three'

import type { WisdomPosition } from '../content'
import { CANAL_R, NERVE_R } from '../geometry/boneModel'
import type { RealMesh } from '../geometry/realJaw'
import { canalShift, REAL_WISDOM_SCALE, realWisdomPose, wisdomCanalLine, wisdomFrame } from '../geometry/realWisdom'
import type { Materials } from './materials'
import { cropBy, ownBone, realGeometry, realToothGeometry, whiten } from './realParts'
import { cloneSurface } from './surface'

/**
 * «Зуб мудрости» на настоящей анатомии (BodyParts3D, 2026-12-16): участок нижней челюсти слева — кость, 36 и 37,
 * настоящий канал с нервом (десны нет — как на «Челюсти»: розовая полоса по гребню кости ложилась поперёк коронок). Зуб мудрости — копия 37 поменьше в одном из положений
 * (geometry/realWisdom.ts). Оси — как у прежней схемы (jawScene.createWisdomScene), поэтому камера и подписи те же.
 */
export function createRealWisdomScene(m: Materials, meshes: Map<string, RealMesh>) {
  const root = new THREE.Group()
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const own = <T extends THREE.Material>(x: T): T => { mats.push(x); return x }
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }

  // Модель → оси участка (строки базиса — оси участка): сначала минус начало, потом поворот
  const f = wisdomFrame()
  const toLocal = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z)).transpose()
    .multiply(new THREE.Matrix4().makeTranslation(-f.origin[0], -f.origin[1], -f.origin[2]))
  const local = (g: THREE.BufferGeometry) => { g.applyMatrix4(toLocal); return keep(g) }

  const toothMat = own(cloneSurface(m.toothJaw))
  const wisdomMat = own(cloneSurface(m.toothJaw))
  wisdomMat.color.set('#a6eae2')
  wisdomMat.emissive.set('#0e8a80')
  for (const fdi of [35, 36, 37]) {
    const g = whiten(realToothGeometry(fdi, meshes))
    if (!g) continue
    const t = new THREE.Mesh(local(g), toothMat)
    t.castShadow = true
    t.renderOrder = 3
    root.add(t)
  }
  // Зуб мудрости: 37 в осях участка, уменьшенный вокруг своей шейки (начала осей)
  const wGeo = local(whiten(realToothGeometry(37, meshes))!)
  wGeo.scale(REAL_WISDOM_SCALE, REAL_WISDOM_SCALE, REAL_WISDOM_SCALE)
  const wisdom = new THREE.Mesh(wGeo, wisdomMat)
  wisdom.castShadow = true
  wisdom.renderOrder = 3
  root.add(wisdom)

  // Кость — кусок нижней челюсти у моляров (до ветви), цвета слоновой кости, полупрозрачная
  const boneMat = own(ownBone(m.jawBone, 0.62))
  boneMat.color.set('#f3d9a8')
  boneMat.emissive.set('#d9b778')
  boneMat.emissiveIntensity = 0.4
  const box = (x: number, y: number, z: number) => x > -2.25 && x < 3.2 && y > -3.9 && y < 0.6 && Math.abs(z) < 1.6
  const boneAll = local(realGeometry(meshes.get('mandible')!))
  const boneGeo = keep(cropBy(boneAll, box))
  const bone = new THREE.Mesh(boneGeo, boneMat)
  bone.renderOrder = 5
  root.add(bone)
  // Канал с нервом — настоящий (по кости модели); у положения «близко к нерву» поднят к корням (realWisdom.canalShift)
  const canal = new THREE.Group()
  const pts = wisdomCanalLine().map((p) => new THREE.Vector3(...p))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  canal.add(new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 96, CANAL_R, 12, false)), m.canal))
  canal.add(new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 96, NERVE_R, 10, false)), m.nerve))
  canal.children.forEach((c, i) => { c.renderOrder = i === 0 ? 1 : 0 })
  root.add(canal)

  type Pose = { x: number; y: number; tilt: number; canal: number }
  const poseOfPos = (pos: WisdomPosition): Pose => ({ ...realWisdomPose(pos), canal: canalShift(pos) })
  let from = poseOfPos('vertical')
  let to = from
  let since = -10
  let current = from
  const place = (p: Pose) => {
    current = p
    wisdom.position.set(p.x, p.y, 0)
    wisdom.rotation.set(0, 0, p.tilt)
    canal.position.y = p.canal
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
      for (const x of mats) x.dispose()
    },
  }
}
export type RealWisdomScene = ReturnType<typeof createRealWisdomScene>
