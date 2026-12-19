import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

import { ALL_FDI, isUpper } from '../fdi'
import { CROWN_H, shapeOf, toothPlacement } from '../geometry/jawModel'
import { alignAt, BRACKET_H, BRACKET_TEETH, crowdedPose, labialZ, lingualZ, type OrthoId } from '../geometry/orthoModel'
import { cropAbove } from './archScene'
import { gumGeometry } from './jawScene'
import type { Materials } from './materials'
import { createLigatures } from './ligatures'
import { createPlayer, progressOf, type Player } from './player'
import { cloneSurface } from './surface'

/**
 * Вид «Брекеты»: обе челюсти спереди со скученными передними зубами (geometry/orthoModel.ts). Брекеты — замочки на
 * губной стороне коронок, дуга — трубка через замочки (перестраивается, пока зубы двигаются). Элайнеры — прозрачные
 * «чехлы» по форме коронок, план — полупрозрачные зубы там, куда их сдвинут. Ролик — по шагам (player.ts).
 */

const DURATIONS: Record<OrthoId, readonly number[]> = {
  braces: [0.6, 2.0, 1.6, 4.5, 2.0],
  aligners: [0.6, 2.0, 1.6, 4.5, 1.6],
}
const RETAINER_TEETH = [13, 12, 11, 21, 22, 23, 43, 42, 41, 31, 32, 33]

export function createBracesScene(m: Materials, shapes: Map<string, THREE.BufferGeometry>) {
  const root = new THREE.Group()
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const own = <T extends THREE.Material>(x: T): T => { mats.push(x); return x }

  const shell = own(new THREE.MeshPhysicalMaterial({ color: '#eaf6fa', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.38, depthWrite: false }))
  const ghost = own(cloneSurface(m.toothJaw))
  ghost.color.set('#7fe3d6')
  ghost.transparent = true
  ghost.opacity = 0.35
  ghost.depthWrite = false
  const metal = own(new THREE.MeshPhysicalMaterial({ color: '#d4d9de', metalness: 1, roughness: 0.25 }))
  const wireMat = own(new THREE.MeshPhysicalMaterial({ color: '#c9ced4', metalness: 1, roughness: 0.2 }))

  const lig = createLigatures()
  const bracketGeo = new RoundedBoxGeometry(0.26, 0.24, 0.09, 2, 0.03)
  const slotGeo = new THREE.BoxGeometry(0.3, 0.05, 0.05)
  slotGeo.translate(0, 0, 0.045)
  geos.push(bracketGeo, slotGeo)
  const crowns = new Map<string, THREE.BufferGeometry>()
  const crownOf = (name: string) => {
    let g = crowns.get(name)
    if (!g) { g = cropAbove(shapes.get(name)!, -0.04); geos.push(g); crowns.set(name, g) }
    return g
  }

  type Tooth = { fdi: number; pose: THREE.Group; mesh: THREE.Mesh; bracket?: THREE.Group; slot?: THREE.Object3D; lingual?: THREE.Object3D; cap: THREE.Mesh; ghost?: THREE.Mesh }
  const teeth: Tooth[] = []
  for (const fdi of ALL_FDI) {
    if (fdi % 10 === 8) continue
    const p = toothPlacement(fdi)
    const place = new THREE.Group()
    place.position.set(p.x, p.y, p.z)
    place.rotation.set(0, p.rotY, p.upper ? Math.PI : 0, 'YXZ')
    const pose = new THREE.Group()
    const flip = p.mirror ? -1 : 1
    const mesh = new THREE.Mesh(shapes.get(shapeOf(fdi)), m.toothJaw)
    mesh.rotation.set(p.torque, flip * p.twist, flip * p.tip, 'YXZ')
    mesh.scale.set(flip * p.scale, p.scale, p.scale)
    mesh.castShadow = mesh.receiveShadow = true
    pose.add(mesh)
    place.add(pose)
    root.add(place)
    // Элайнер: «чехол» по коронке чуть больше зуба
    const cap = new THREE.Mesh(crownOf(shapeOf(fdi)), shell)
    cap.scale.setScalar(1.06)
    cap.renderOrder = 2
    mesh.add(cap)
    const t: Tooth = { fdi, pose, mesh, cap }
    if (BRACKET_TEETH.includes(fdi)) {
      const y = CROWN_H[shapeOf(fdi)] * BRACKET_H
      const z = labialZ(fdi)
      const b = new THREE.Group()
      b.position.set(0, y, z + 0.035)
      const box = new THREE.Mesh(bracketGeo, metal)
      box.castShadow = true
      b.add(box, new THREE.Mesh(slotGeo, metal))
      lig.attach(b, isUpper(fdi))
      mesh.add(b)
      const slot = new THREE.Object3D()
      slot.position.set(0, y, z + 0.09)
      mesh.add(slot)
      t.bracket = b
      t.slot = slot
    }
    if (RETAINER_TEETH.includes(fdi)) {
      const l = new THREE.Object3D()
      l.position.set(0, CROWN_H[shapeOf(fdi)] * 0.35, lingualZ(fdi) - 0.03)
      mesh.add(l)
      t.lingual = l
    }
    // План лечения (элайнеры): зуб там, где он встанет, — только у сдвинутых
    const c = crowdedPose(fdi)
    if (c.dn || c.dt || c.dy || c.rot) {
      const g = new THREE.Mesh(shapes.get(shapeOf(fdi)), ghost)
      g.rotation.copy(mesh.rotation)
      g.scale.copy(mesh.scale)
      g.renderOrder = 3
      place.add(g)
      t.ghost = g
    }
    teeth.push(t)
  }
  for (const upper of [true, false]) {
    const g = gumGeometry(upper)
    geos.push(g)
    const gum = new THREE.Mesh(g, m.gumJaw)
    gum.receiveShadow = true
    root.add(gum)
  }

  // Дуги (верх и низ) и ретейнер — трубки, перестраиваются по месту замочков
  const wires = [new THREE.Mesh(new THREE.BufferGeometry(), wireMat), new THREE.Mesh(new THREE.BufferGeometry(), wireMat)]
  const retainers = [new THREE.Mesh(new THREE.BufferGeometry(), wireMat), new THREE.Mesh(new THREE.BufferGeometry(), wireMat)]
  root.add(...wires, ...retainers)
  const order = (upper: boolean) => (upper ? [15, 14, 13, 12, 11, 21, 22, 23, 24, 25] : [45, 44, 43, 42, 41, 31, 32, 33, 34, 35])
  const byFdi = new Map(teeth.map((t) => [t.fdi, t]))
  const v = new THREE.Vector3()
  const pointsOf = (list: number[], pick: (t: Tooth) => THREE.Object3D | undefined) => list.map((f) => {
    const o = pick(byFdi.get(f)!)!
    o.getWorldPosition(v)
    return root.worldToLocal(v.clone())
  })
  function tube(mesh: THREE.Mesh, pts: THREE.Vector3[], r: number) {
    mesh.geometry.dispose()
    mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 96, r, 8, false)
  }
  let wireKey = ''

  let id: OrthoId = 'braces'
  let player: Player = createPlayer(DURATIONS.braces)
  let lastA = -1
  // Кабинет пациента: доля лечения задана врачом (null — ролик с шагами)
  let fixed: number | null = null

  function pose(a: number) {
    if (Math.abs(a - lastA) < 1e-4) return
    lastA = a
    for (const t of teeth) {
      const p = alignAt(t.fdi, a)
      t.pose.position.set(p.dt, p.dy, p.dn)
      t.pose.rotation.y = (p.rot * Math.PI) / 180
    }
  }

  return {
    root,
    setPlan(next: OrthoId, time: number) {
      id = next
      player = createPlayer(DURATIONS[id])
      player.start(time)
      lastA = -1
      wireKey = ''
    },
    /** Показать лечение пациента на доле a (0 — до, 1 — после); null — вернуть ролик. */
    setFixed(a: number | null) { fixed = a; lastA = -1; wireKey = '' },
    setLigatures(upper: string | null, lower: string | null) { lig.set(upper, lower) },
    replay(time: number) { player.start(time); wireKey = '' },
    stepTo(step: number, time: number) { player.go(step, time); wireKey = '' },
    viewDir: () => new THREE.Vector3(0, 0.12, 1).normalize(),
    update(time: number): number {
      const tick = player.update(time)
      const step = fixed === null ? tick.step : 3
      const k = fixed === null ? tick.k : fixed
      const braces = id === 'braces'
      // Доля лечения: шаг 4 (индекс 3) — зубы двигаются; у элайнеров — ступеньками, по одной каппе
      let a = step < 3 ? 0 : step > 3 ? 1 : k
      if (!braces && step === 3 && fixed === null) {
        const n = 6
        const i = Math.floor(k * n)
        const f = Math.min(1, (k * n - i) * 3)
        a = Math.min(1, (i + f * f * (3 - 2 * f)) / n)
      }
      pose(a)
      root.updateMatrixWorld(true)
      const bracketP = braces ? progressOf(1, step, k) : 0
      const off = braces && step >= 4 ? 1 - k : 1
      teeth.forEach((t, i) => {
        if (t.bracket) {
          // Замочки появляются по очереди от середины
          const order = Math.abs((i % 14) - 6.5) / 7
          const p = Math.min(1, Math.max(0, bracketP * 1.6 - order * 0.6)) * off
          t.bracket.visible = p > 0.01
          t.bracket.scale.setScalar(Math.max(0.01, p))
        }
        t.cap.visible = !braces && step >= 2 && !(step === 4 && k > 0.5)
        if (t.ghost) {
          t.ghost.visible = !braces && (step === 1 || step === 2)
          ;(t.ghost.material as THREE.MeshPhysicalMaterial).opacity = 0.22 + 0.15 * Math.sin(time * 3)
        }
      })
      shell.opacity = !braces && step === 2 ? 0.38 * k : 0.38
      // Дуга: на шаге 3 «вставляется», потом идёт за замочками; на последнем — исчезает вместе с ними
      const wireOn = braces && step >= 2 && !(step === 4 && k > 0.6)
      const key = wireOn ? `${a.toFixed(3)}:${step}` : 'off'
      if (key !== wireKey) {
        wireKey = key
        ;[true, false].forEach((upper, j) => {
          if (wireOn) tube(wires[j]!, pointsOf(order(upper), (t) => t.slot), 0.022)
          wires[j]!.visible = wireOn
        })
      }
      for (const w of wires) {
        const count = w.geometry.index?.count ?? 0
        w.geometry.setDrawRange(0, braces && step === 2 ? Math.floor(count * k / 6) * 6 : Infinity)
      }
      const retOn = braces ? step === 4 && k > 0.4 : step === 4
      ;[true, false].forEach((upper, j) => {
        const r = retainers[j]!
        if (retOn && !r.visible) tube(r, pointsOf(RETAINER_TEETH.filter((f) => isUpper(f) === upper), (t) => t.lingual), 0.02)
        r.visible = retOn
      })
      return step
    },
    dispose() {
      for (const g of geos) g.dispose()
      for (const w of [...wires, ...retainers]) w.geometry.dispose()
      for (const x of mats) x.dispose()
      lig.dispose()
    },
  }
}
export type BracesScene = ReturnType<typeof createBracesScene>
