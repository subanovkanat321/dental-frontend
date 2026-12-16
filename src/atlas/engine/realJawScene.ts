import * as THREE from 'three'

import { ALL_FDI, fdiToIndex, isUpper } from '../fdi'
import { anteriorShift, BITE_POSES, ease, HINGE, lerpPose, lowerMotion, lowerPoint, poseOf, upperSideShift, type BiteType, type JawPose } from '../geometry/bite'
import { REAL_JAW_NERVE, REAL_JAW_SINUS, realTooth, type RealMesh } from '../geometry/realJaw'
import type { Materials } from './materials'
import { cloneSurface } from './surface'

/**
 * «Челюсть» на настоящей анатомии (BodyParts3D, 2026-12-16): нижняя и верхняя челюсть с нёбом и 28 зубов на своих
 * местах (модель scripts/jaw-real.mjs), «восьмёрки» — копии «семёрок». Тот же интерфейс, что у процедурной сцены
 * (jawScene.ts): смыкание и виды прикуса двигают нижнюю челюсть вокруг суставов и выдвигают передние зубы.
 *
 * Два вида, как на КТ (по примеру Diagnocat): обычный — цветная кость полупрозрачная, видны коронки и шейки; с
 * «Корни, кость и нерв» — кость почти прозрачная, зубы полупрозрачные, внутри красные каналы корней, нерв в канале
 * нижней челюсти и пазухи. Десны нет: розовая десна рядом с цветной костью смотрелась грубо (владелец).
 */
export function createRealJawScene(m: Materials, meshes: Map<string, RealMesh>) {
  const root = new THREE.Group()
  const upperJaw = new THREE.Group()
  const lowerJaw = new THREE.Group()
  lowerJaw.matrixAutoUpdate = false
  root.add(upperJaw, lowerJaw)
  const geos: THREE.BufferGeometry[] = []
  const geometry = (mesh: RealMesh) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals.slice(), 3))
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    g.computeBoundingSphere()
    geos.push(g)
    return g
  }

  // ---------- зубы ----------
  const toothMat = cloneSurface(m.toothJaw)
  const highlight = cloneSurface(m.toothJaw)
  highlight.color.set('#62d8cb')
  highlight.emissive.set('#0e8a80')
  const canalMat = new THREE.MeshStandardMaterial({ color: '#ff2d4f', emissive: '#d0103a', emissiveIntensity: 0.9, roughness: 0.45 })
  const teeth: THREE.Mesh[] = []
  const canals: THREE.Mesh[] = []
  /** Места зубов: группа (её двигают виды прикуса), шейка и верхний ли. */
  const places: { group: THREE.Group; neck: [number, number, number]; upper: boolean }[] = []
  for (const fdi of ALL_FDI) {
    const t = realTooth(fdi)
    if (!t) continue
    const src = meshes.get(`t${t.copy?.from ?? fdi}`)
    if (!src) continue
    const geo = geometry(src)
    if (t.copy) {
      // «Восьмёрка»: копия «семёрки» — масштаб вокруг шейки «семёрки» и сдвиг назад
      const seven = realTooth(t.copy.from)!
      geo.translate(-seven.neck[0], -seven.neck[1], -seven.neck[2])
      geo.scale(t.copy.scale, t.copy.scale, t.copy.scale)
      geo.translate(seven.neck[0] + t.copy.offset[0], seven.neck[1] + t.copy.offset[1], seven.neck[2] + t.copy.offset[2])
    }
    colorTooth(geo, t.neck, t.axis, t.crownH)
    const mesh = new THREE.Mesh(geo, toothMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.fdi = fdi
    mesh.renderOrder = 3
    const group = new THREE.Group()
    group.add(mesh)
    for (const line of t.canals) {
      if (line.length < 2) continue
      const curve = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p)), false, 'centripetal')
      const tube = new THREE.Mesh(taperedTube(curve, 0.032, 0.012), canalMat)
      geos.push(tube.geometry)
      tube.visible = false
      tube.raycast = () => {}
      tube.renderOrder = 2
      group.add(tube)
      canals.push(tube)
    }
    teeth[fdiToIndex(fdi)!] = mesh
    places.push({ group, neck: t.neck, upper: isUpper(fdi) })
    ;(isUpper(fdi) ? upperJaw : lowerJaw).add(group)
  }

  // ---------- кости, нерв, пазухи ----------
  const maxilla = new THREE.Mesh(geometry(meshes.get('maxilla')!), m.jawBoneUpper)
  const mandible = new THREE.Mesh(geometry(meshes.get('mandible')!), m.jawBone)
  for (const b of [maxilla, mandible]) {
    b.userData.part = 'jawbone'
    b.renderOrder = 4
  }
  upperJaw.add(maxilla)
  lowerJaw.add(mandible)
  const inner: THREE.Mesh[] = []
  for (const side of [REAL_JAW_NERVE.left, REAL_JAW_NERVE.right]) {
    const pts = side.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
    // Нерв длиннее канала: выходит из подбородочного отверстия к губе
    const last = pts[pts.length - 1]!, prev = pts[pts.length - 2]!
    const out = last.clone().add(last.clone().sub(prev).normalize().multiplyScalar(0.35)).add(new THREE.Vector3(0, 0.15, 0))
    const nerveCurve = new THREE.CatmullRomCurve3([...pts, out], false, 'centripetal')
    const canal = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.15, 12, false), m.canal)
    const nerve = new THREE.Mesh(new THREE.TubeGeometry(nerveCurve, 96, 0.07, 10, false), m.nerve)
    canal.renderOrder = 1
    for (const o of [canal, nerve]) { o.userData.part = 'nerve'; geos.push(o.geometry); inner.push(o); lowerJaw.add(o) }
  }
  const sphere = new THREE.SphereGeometry(1, 28, 18)
  geos.push(sphere)
  for (const s of [REAL_JAW_SINUS.left, REAL_JAW_SINUS.right]) {
    const mesh = new THREE.Mesh(sphere, m.sinus)
    mesh.position.set(s.center[0]!, s.center[1]!, s.center[2]!)
    mesh.scale.set(s.radii[0]!, s.radii[1]!, s.radii[2]!)
    mesh.userData.part = 'sinus'
    mesh.renderOrder = 1
    inner.push(mesh)
    upperJaw.add(mesh)
  }
  const pickable = [maxilla, mandible, ...inner]

  /** Вид: обычный — кость плотнее, зубы целые; «КТ» — всё прозрачнее, внутри каналы, нерв, пазухи. */
  const look = (ct: boolean) => {
    for (const mat of [m.jawBone, m.jawBoneUpper]) {
      mat.color.set(mat === m.jawBone ? '#6f9cf0' : '#b296f2')
      mat.roughness = 0.55
      mat.transparent = true
      mat.depthWrite = false
      mat.opacity = ct ? 0.3 : 0.62
      mat.emissiveIntensity = ct ? 0.45 : 0.35
      mat.needsUpdate = true
    }
    toothMat.transparent = ct
    toothMat.opacity = ct ? 0.6 : 1
    toothMat.needsUpdate = true
    for (const c of canals) c.visible = ct
    for (const o of inner) o.visible = ct
  }

  // ---------- движение ----------
  // Модель уже в прикусе «правильный»: виды прикуса сдвигают передние зубы и кость относительно него
  const base = BITE_POSES.normal
  const boneBase = [maxilla, mandible].map((b) => ({
    geo: b.geometry, upper: b === maxilla, base: Float32Array.from(b.geometry.getAttribute('position').array),
  }))
  const shiftY = (z: number, upper: boolean, p: JawPose) => anteriorShift(z, upper, p) - anteriorShift(z, upper, base)
  let bite: BiteType = 'normal'
  let closed = false
  let from: JawPose = poseOf(bite, closed)
  let to: JawPose = from
  let pose: JawPose = from
  let since = -10
  let duration = 0
  let reopen = 0
  let applied: JawPose | null = null
  let roots = false
  let selected: number | null = null
  const hinge = new THREE.Matrix4()
  const rot = new THREE.Matrix4()
  function apply(p: JawPose) {
    if (applied && (Object.keys(p) as (keyof JawPose)[]).every((k) => Math.abs(p[k] - applied![k]) < 1e-5)) return
    const eChanged = !applied || applied.eU !== p.eU || applied.eL !== p.eL || applied.cU !== p.cU
    applied = p
    const mo = lowerMotion(p)
    lowerJaw.matrix.makeTranslation(mo.dx, mo.dy + HINGE.y, mo.dz + HINGE.z)
      .multiply(rot.makeRotationY(mo.yaw))
      .multiply(rot.makeRotationX(mo.pitch))
      .multiply(hinge.makeTranslation(0, -HINGE.y, -HINGE.z))
    lowerJaw.matrixWorldNeedsUpdate = true
    if (!eChanged) return
    for (const t of places) {
      t.group.position.y = shiftY(t.neck[2], t.upper, p)
      t.group.position.x = t.upper ? upperSideShift(t.neck[0], t.neck[2], p) : 0
    }
    for (const { geo, upper, base: b } of boneBase) {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute
      const arr = pos.array as Float32Array
      for (let v = 0; v < arr.length; v += 3) {
        // Гнётся только альвеолярная часть у зубов, не вся кость (ветвь и скулы стоят)
        const near = Math.max(0, 1 - Math.abs(b[v + 1]! - (upper ? 1.3 : -1.9)) / 1.6)
        arr[v + 1] = b[v + 1]! + shiftY(b[v + 2]!, upper, p) * near
        if (upper) arr[v] = b[v]! + upperSideShift(b[v]!, b[v + 2]!, p) * near
      }
      pos.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingBox()
      geo.computeBoundingSphere()
    }
  }
  apply(pose)
  look(false)

  function go(next: JawPose, time: number, seconds: number, viaOpen: boolean) {
    from = pose
    to = next
    since = time
    duration = seconds
    reopen = viaOpen ? 1 : 0
    if (seconds === 0) { pose = to; apply(pose) }
  }

  return {
    root,
    teeth,
    pickable: () => (roots ? pickable : [maxilla, mandible]),
    select(fdi: number | null) {
      if (selected != null && teeth[selected]) teeth[selected]!.material = toothMat
      selected = fdi == null ? null : fdiToIndex(fdi)
      if (selected != null && teeth[selected]) teeth[selected]!.material = highlight
    },
    setRoots(show: boolean) {
      roots = show
      look(show)
    },
    setBite(next: BiteType, time: number, animate: boolean) {
      if (next === bite) return
      const wasClosed = pose.closed > 0.5
      bite = next
      go(poseOf(bite, closed), time, animate ? 1.1 : 0, wasClosed && closed)
    },
    setClosed(next: boolean, time: number, animate: boolean) {
      if (next === closed) return
      closed = next
      go(poseOf(bite, closed), time, animate ? 0.9 : 0, false)
    },
    moving(time: number) {
      return time - since < duration + 0.05
    },
    /** Метка зуба: над коронкой; у сомкнутых — над шейкой (коронку закрывает другая челюсть). */
    labelPoint(fdi: number): [number, number, number] {
      const t = realTooth(fdi)
      if (!t) return [0, 0, 0]
      const upper = isUpper(fdi)
      const tip: [number, number, number] = [t.tip[0] + t.axis[0] * 0.1, t.tip[1] + t.axis[1] * 0.1, t.tip[2] + t.axis[2] * 0.1]
      const gum: [number, number, number] = [t.neck[0] - t.axis[0] * 0.32, t.neck[1] - t.axis[1] * 0.32, t.neck[2] - t.axis[2] * 0.32]
      const k = pose.closed
      const at: [number, number, number] = [
        tip[0] + (gum[0] - tip[0]) * k + (upper ? upperSideShift(t.neck[0], t.neck[2], pose) : 0),
        tip[1] + (gum[1] - tip[1]) * k + shiftY(t.neck[2], upper, pose),
        tip[2] + (gum[2] - tip[2]) * k,
      ]
      return upper ? at : lowerPoint(at, pose)
    },
    livePoint(at: readonly [number, number, number]): [number, number, number] {
      return at[1] < 0 ? lowerPoint(at, pose) : [at[0], at[1], at[2]]
    },
    withFitPose<T>(fn: () => T): T {
      const keep = pose
      apply(poseOf('normal', false))
      root.updateMatrixWorld(true)
      try { return fn() } finally { apply(keep); root.updateMatrixWorld(true) }
    },
    update(time: number) {
      highlight.emissiveIntensity = 0.25 + 0.2 * Math.sin(time * 4)
      if (duration > 0 && time - since <= duration + 0.05) {
        const k = ease((time - since) / duration)
        pose = lerpPose(from, to, k)
        if (reopen) pose.closed = Math.max(0, pose.closed - 0.75 * reopen * Math.sin(Math.PI * Math.min(1, (time - since) / duration)))
        apply(pose)
      } else if (pose !== to) {
        pose = to
        apply(pose)
      }
    },
    dispose() {
      for (const g of geos) g.dispose()
      toothMat.dispose()
      highlight.dispose()
      canalMat.dispose()
    },
  }
}

/** Цвет зуба по вершинам: эмаль коронки (слоновая кость, край резца голубоватый) и цемент корня (теплее, темнее). */
function colorTooth(geo: THREE.BufferGeometry, neck: readonly number[], axis: readonly number[], crownH: number) {
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const colors = new Float32Array(p.count * 3)
  const ao = new Float32Array(p.count).fill(1)
  const lin = (c: number) => Math.pow(c, 2.2)
  for (let i = 0; i < p.count; i++) {
    const h = (p.getX(i) - neck[0]!) * axis[0]! + (p.getY(i) - neck[1]!) * axis[1]! + (p.getZ(i) - neck[2]!) * axis[2]!
    const enamel = Math.min(1, Math.max(0, (h + 0.03) / 0.06))
    const t = Math.min(1, Math.max(0, h / crownH))
    let r = 0.94, g = 0.925, b = 0.875
    const nk = 1 - Math.min(1, t / 0.32)
    r += (0.92 - r) * nk; g += (0.86 - g) * nk; b += (0.74 - b) * nk
    const edge = Math.max(0, (t - 0.8) / 0.2) * 0.5
    r += (0.8 - r) * edge; g += (0.83 - g) * edge; b += (0.88 - b) * edge
    const depth = Math.min(1, Math.max(0, -h / 1.6))
    const cr = 0.86 - 0.08 * depth, cg = 0.75 - 0.08 * depth, cb = 0.56 - 0.06 * depth
    colors[i * 3] = lin(cr + (r - cr) * enamel)
    colors[i * 3 + 1] = lin(cg + (g - cg) * enamel)
    colors[i * 3 + 2] = lin(cb + (b - cb) * enamel)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1))
}

/** Трубка канала, сужающаяся к верхушке. */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, 24, 1, 8, false)
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  const seg = 24, radial = 8
  const c = new THREE.Vector3()
  for (let i = 0; i <= seg; i++) {
    const u = i / seg
    curve.getPointAt(u, c)
    const r = r0 + (r1 - r0) * u
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r)
    }
  }
  geo.computeVertexNormals()
  return geo
}
export type RealJawScene = ReturnType<typeof createRealJawScene>
