import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

import { ALL_FDI, isUpper } from '../fdi'
import { alignAt, BRACKET_H, BRACKET_TEETH, crowdedPose, type OrthoId } from '../geometry/orthoModel'
import type { RealMesh } from '../geometry/realJaw'
import { evenEnamel, evenGum, evenGumMaterial, evenTooth, evenToothFrame, evenToothGeometry } from './evenParts'
import { createLigatures } from './ligatures'
import { createPlayer, progressOf, type Player } from './player'
import { cropBy, hitSurface, REAL_CLOSE_DY } from './realParts'

/**
 * «Брекеты» на ровной челюсти с розовой десной (2026-12-30, как «Зубы в 3D»; раньше — корни в прозрачной синей кости). 28 зубов, передние
 * скучены по orthoModel.ts и встают на место за ролик. Брекеты клеятся на губную поверхность коронки (точку находит луч), дуга —
 * трубка через замочки; элайнеры — прозрачные «чехлы» по коронкам, план — полупрозрачные зубы там, куда их сдвинут.
 */

const DURATIONS: Record<OrthoId, readonly number[]> = {
  braces: [0.6, 2.0, 1.6, 4.5, 2.0],
  aligners: [0.6, 2.0, 1.6, 4.5, 1.6],
}
const RETAINER_TEETH = [13, 12, 11, 21, 22, 23, 43, 42, 41, 31, 32, 33]
/** Нижняя челюсть приоткрыта: щель между зубами, чтобы видеть брекеты внизу (в файле она опущена на CLOSE_DY). */
const LOWER_LIFT = REAL_CLOSE_DY - 0.5

export function createRealBracesScene(meshes: Map<string, RealMesh>) {
  const root = new THREE.Group()
  const lowerJaw = new THREE.Group()
  lowerJaw.position.y = LOWER_LIFT
  root.add(lowerJaw)
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const own = <T extends THREE.Material>(x: T): T => { mats.push(x); return x }
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }

  const toothMat = own(evenEnamel())
  const shell = own(new THREE.MeshPhysicalMaterial({ color: '#eaf6fa', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.38, depthWrite: false }))
  const ghost = own(evenEnamel())
  ghost.vertexColors = false
  ghost.color.set('#7fe3d6')
  ghost.transparent = true
  ghost.opacity = 0.35
  ghost.depthWrite = false
  // Зуб, который двигает врач (правка руками)
  const picked = own(evenEnamel())
  picked.vertexColors = false
  picked.color.set('#ffcf5a')
  const metal = own(new THREE.MeshPhysicalMaterial({ color: '#d4d9de', metalness: 1, roughness: 0.25 }))
  const wireMat = own(new THREE.MeshPhysicalMaterial({ color: '#c9ced4', metalness: 1, roughness: 0.2 }))
  const gumMat = own(evenGumMaterial())

  const lig = createLigatures()
  const bracketGeo = keep(new RoundedBoxGeometry(0.26, 0.24, 0.09, 2, 0.03))
  const slotGeo = keep(new THREE.BoxGeometry(0.3, 0.05, 0.05))
  slotGeo.translate(0, 0, 0.045)

  type Tooth = {
    fdi: number; pose: THREE.Group; frame: ReturnType<typeof evenToothFrame>
    bracket?: THREE.Group; slot?: THREE.Object3D; lingual?: THREE.Object3D; cap: THREE.Mesh; ghost?: THREE.Mesh
  }
  const teeth: Tooth[] = []
  const basis = new THREE.Matrix4()
  for (const fdi of ALL_FDI) {
    if (fdi % 10 === 8) continue
    const t = evenTooth(fdi)
    const geo = evenToothGeometry(fdi, meshes)
    if (!geo) continue
    keep(geo)
    const frame = evenToothFrame(fdi)
    const upper = isUpper(fdi)
    // Поза зуба — вокруг его шейки: группа pose стоит в шейке, сетка внутри сдвинута на −шейку
    const pose = new THREE.Group()
    pose.position.copy(frame.neck)
    const mesh = new THREE.Mesh(geo, toothMat)
    mesh.position.copy(frame.neck).negate()
    mesh.castShadow = mesh.receiveShadow = true
    mesh.renderOrder = 3
    mesh.userData.fdi = fdi
    pose.add(mesh)
    ;(upper ? root : lowerJaw).add(pose)
    // Элайнер: «чехол» по коронке чуть больше зуба (масштаб вокруг середины коронки)
    const cap = new THREE.Mesh(keep(cropBy(geo, (_x, y) => (y - t.neck[1]) * t.axis[1] > -0.04)), shell)
    const mid = frame.neck.clone().addScaledVector(frame.axis, t.crownH * 0.5)
    cap.scale.setScalar(1.06)
    cap.position.copy(mid).multiplyScalar(1 - 1.06)
    cap.renderOrder = 4
    mesh.add(cap)
    const tooth: Tooth = { fdi, pose, frame, cap }
    // Луч ищет поверхность по отдельной сетке в координатах модели (сцена ещё не собрана)
    const probe = new THREE.Mesh(geo)
    // Ориентация брекета: z — от зуба к губе, y — к коронке
    const zAxis = frame.out.clone()
    const yAxis = frame.axis.clone().addScaledVector(zAxis, -frame.axis.dot(zAxis)).normalize()
    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis)
    basis.makeBasis(xAxis, yAxis, zAxis)
    if (BRACKET_TEETH.includes(fdi)) {
      const at = frame.neck.clone().addScaledVector(frame.axis, t.crownH * BRACKET_H)
      const surf = hitSurface(probe, at.clone().addScaledVector(frame.out, 2), frame.out.clone().negate())
        ?? at.clone().addScaledVector(frame.out, 0.3)
      // Координаты сетки зуба — модельные (mesh сдвинут на −шейку, pose стоит в шейке): мир = модель на старте
      const b = new THREE.Group()
      b.position.copy(surf).addScaledVector(frame.out, 0.035)
      b.quaternion.setFromRotationMatrix(basis)
      const box = new THREE.Mesh(bracketGeo, metal)
      box.castShadow = true
      b.add(box, new THREE.Mesh(slotGeo, metal))
      lig.attach(b, isUpper(tooth.fdi))
      mesh.add(b)
      const slot = new THREE.Object3D()
      slot.position.copy(surf).addScaledVector(frame.out, 0.09)
      mesh.add(slot)
      tooth.bracket = b
      tooth.slot = slot
    }
    if (RETAINER_TEETH.includes(fdi)) {
      const at = frame.neck.clone().addScaledVector(frame.axis, t.crownH * 0.35)
      const surf = hitSurface(probe, at.clone().addScaledVector(frame.out, -1.2), frame.out)
        ?? at.clone().addScaledVector(frame.out, -0.3)
      const l = new THREE.Object3D()
      l.position.copy(surf).addScaledVector(frame.out, -0.03)
      mesh.add(l)
      tooth.lingual = l
    }
    // План лечения (элайнеры): зуб там, где он встанет, — только у сдвинутых
    const c = crowdedPose(fdi)
    if (c.dn || c.dt || c.dy || c.rot) {
      const g = new THREE.Mesh(geo, ghost)
      g.renderOrder = 5
      ;(upper ? root : lowerJaw).add(g)
      tooth.ghost = g
    }
    teeth.push(tooth)
  }

  // Десна едет за сдвинутым зубом: иначе у скученных корень торчит из неё
  const gums: (() => void)[] = []
  for (const upper of [true, false]) {
    const gum = new THREE.Mesh(keep(evenGum(upper, meshes)), gumMat)
    gum.receiveShadow = true
    ;(upper ? root : lowerJaw).add(gum)
    gums.push(followTeeth(gum.geometry, teeth.filter((t) => isUpper(t.fdi) === upper).map((t) => ({ neck: t.frame.neck, body: t.pose }))))
  }

  // Дуги (верх и низ) и ретейнер — трубки, перестраиваются по месту замочков
  const wires = [new THREE.Mesh(new THREE.BufferGeometry(), wireMat), new THREE.Mesh(new THREE.BufferGeometry(), wireMat)]
  const retainers = [new THREE.Mesh(new THREE.BufferGeometry(), wireMat), new THREE.Mesh(new THREE.BufferGeometry(), wireMat)]
  root.add(...wires, ...retainers)
  const order = (upper: boolean) => (upper ? [15, 14, 13, 12, 11, 21, 22, 23, 24, 25] : [45, 44, 43, 42, 41, 31, 32, 33, 34, 35])
  const byFdi = new Map(teeth.map((t) => [t.fdi, t]))
  const v = new THREE.Vector3()
  const pointsOf = (list: number[], pick: (t: Tooth) => THREE.Object3D | undefined) => list.flatMap((f) => {
    const t = byFdi.get(f)
    const o = t && pick(t)
    if (!o) return []
    o.getWorldPosition(v)
    return [root.worldToLocal(v.clone())]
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
  const q = new THREE.Quaternion()

  /** Зубы на доле лечения a: сдвиги orthoModel — в осях места зуба (к губе, вдоль дуги, к плоскости смыкания). */
  function pose(a: number) {
    if (Math.abs(a - lastA) < 1e-4) return
    lastA = a
    for (const t of teeth) {
      const p = alignAt(t.fdi, a)
      const { neck, axis, out, along } = t.frame
      t.pose.position.copy(neck).addScaledVector(out, p.dn).addScaledVector(along, p.dt).addScaledVector(axis, p.dy)
      t.pose.quaternion.copy(q.setFromAxisAngle(axis, (p.rot * Math.PI) / 180))
    }
    for (const move of gums) move()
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
    /** Правка зубов руками (медкарта → «Ход лечения»): сетки зубов для луча, их оси в мире и подсветка выбранного. */
    pickables(): THREE.Object3D[] { return teeth.map((t) => t.pose.children[0]!) },
    axesOf(fdi: number): { origin: THREE.Vector3; out: THREE.Vector3; along: THREE.Vector3; axis: THREE.Vector3 } | null {
      const t = byFdi.get(fdi)
      if (!t) return null
      root.updateMatrixWorld(true)
      const m = t.pose.parent!.matrixWorld
      return {
        origin: t.pose.getWorldPosition(new THREE.Vector3()),
        out: t.frame.out.clone().transformDirection(m), along: t.frame.along.clone().transformDirection(m), axis: t.frame.axis.clone().transformDirection(m),
      }
    },
    highlight(fdi: number | null) {
      for (const t of teeth) (t.pose.children[0] as THREE.Mesh).material = t.fdi === fdi ? picked : toothMat
    },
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
export type RealBracesScene = ReturnType<typeof createRealBracesScene>

/**
 * Десна тянется за зубами: у каждой точки — доли ближних зубов (по расстоянию от шейки вдоль дуги), глубже к краю модели сдвиг гаснет.
 * Возвращает «пересчитать по нынешним местам зубов».
 */
export function followTeeth(geo: THREE.BufferGeometry, teeth: { neck: THREE.Vector3; body: THREE.Object3D }[]): () => void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, rest = Float32Array.from(pos.array)
  const pulls: { i: number; tooth: number; k: number }[] = []
  for (let i = 0; i < pos.count; i++) {
    const near = teeth.map((t, tooth) => {
      const dx = rest[i * 3]! - t.neck.x, dz = rest[i * 3 + 2]! - t.neck.z
      return { i, tooth, k: Math.exp(-(dx * dx + dz * dz) / 0.1), deep: Math.abs(rest[i * 3 + 1]! - t.neck.y) }
    }).filter((n) => n.k > 0.001)
    const sum = Math.max(0.01, near.reduce((a, n) => a + n.k, 0))
    for (const n of near) pulls.push({ i, tooth: n.tooth, k: (n.k / sum) * Math.min(1, Math.max(0, 1.35 - n.deep / 1.3)) })
  }
  return () => {
    const out = pos.array as Float32Array
    out.set(rest)
    for (const { i, tooth, k } of pulls) {
      const { neck, body } = teeth[tooth]!
      out[i * 3]! += (body.position.x - neck.x) * k
      out[i * 3 + 1]! += (body.position.y - neck.y) * k
      out[i * 3 + 2]! += (body.position.z - neck.z) * k
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
}
