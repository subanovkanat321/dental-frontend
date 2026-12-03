import * as THREE from 'three'

import { BITES } from './content'
import { anteriorShift, BITE_IDS, ease, lerpPose, lowerPoint, poseOf, upperSideShift, type BiteType } from './geometry/bite'
import { buildProceduralJawShapes, shapeOf, toothPlacement } from './geometry/jawModel'

/**
 * Прикусы проверяем по настоящим сеткам зубов атласа (те же процедурные формы, что строит Web Worker) — где окажутся
 * режущий край верхнего и нижнего резца и бугры моляров в положении каждого вида.
 */
const shapes = new Map(buildProceduralJawShapes(0.05))

function toothPoints(fdi: number, bite: BiteType, closed: boolean): [number, number, number][] {
  const pose = poseOf(bite, closed)
  const p = toothPlacement(fdi)
  const place = new THREE.Object3D()
  place.position.set(p.x, p.y, p.z)
  place.rotation.set(0, p.rotY, p.upper ? Math.PI : 0, 'YXZ')
  const flip = p.mirror ? -1 : 1
  const mesh = new THREE.Object3D()
  mesh.rotation.set(p.torque, flip * p.twist, flip * p.tip, 'YXZ')
  mesh.scale.set(flip * p.scale, p.scale, p.scale)
  place.add(mesh)
  place.updateMatrixWorld(true)
  const pos = shapes.get(shapeOf(fdi))!.positions
  const v = new THREE.Vector3()
  const out: [number, number, number][] = []
  for (let i = 0; i < pos.length; i += 3) {
    v.set(pos[i]!, pos[i + 1]!, pos[i + 2]!).applyMatrix4(mesh.matrixWorld)
    const q: [number, number, number] = [v.x + (p.upper ? upperSideShift(p.x, p.z, pose) : 0), v.y + anteriorShift(p.z, p.upper, pose), v.z]
    out.push(p.upper ? q : lowerPoint(q, pose))
  }
  return out
}

/** Пара зубов-антагонистов: перекрытие по высоте (+ — нижний заходит за верхний) и где их края по z (вперёд). */
function pair(upper: number, lower: number, bite: BiteType, closed = true) {
  const u = toothPoints(upper, bite, closed), l = toothPoints(lower, bite, closed)
  const uEdge = u.reduce((a, b) => (b[1] < a[1] ? b : a)), lEdge = l.reduce((a, b) => (b[1] > a[1] ? b : a))
  const centre = (pts: [number, number, number][]) => pts.reduce((s, q) => s + q[0], 0) / pts.length
  return { overlap: lEdge[1] - uEdge[1], overjet: uEdge[2] - lEdge[2], ux: centre(u), lx: centre(l) }
}

describe('виды прикуса (положение челюстей)', () => {
  it('раскрыто — между резцами и между молярами просвет', () => {
    expect(pair(11, 41, 'normal', false).overlap).toBeLessThan(-0.6)
    expect(pair(16, 46, 'normal', false).overlap).toBeLessThan(-0.3)
  })

  it('сомкнуто: жевательные зубы касаются при любом виде', () => {
    for (const bite of BITE_IDS) {
      const m = pair(16, 46, bite)
      expect(m.overlap, bite).toBeGreaterThan(-0.05)
      expect(m.overlap, bite).toBeLessThan(0.15)
    }
  })

  it('правильный — верхние резцы перекрывают нижние на 2–3 мм и стоят впереди; глубокий — больше половины', () => {
    const normal = pair(11, 41, 'normal')
    expect(normal.overlap * 9).toBeGreaterThan(1.5)
    expect(normal.overlap * 9).toBeLessThan(3.5)
    expect(normal.overjet).toBeGreaterThan(0)
    expect(normal.overjet * 9).toBeLessThan(4)
    expect(pair(11, 41, 'deep').overlap).toBeGreaterThan(normal.overlap + 0.25)
  })

  it('открытый — передние зубы не смыкаются (щель больше 3 мм)', () => {
    expect(pair(11, 41, 'open').overlap * 9).toBeLessThan(-3)
    expect(pair(12, 42, 'open').overlap).toBeLessThan(0)
  })

  it('дистальный — большая ступенька между резцами; мезиальный — нижние резцы впереди верхних', () => {
    expect(pair(11, 41, 'distal').overjet * 9).toBeGreaterThan(6)
    expect(pair(11, 41, 'mesial').overjet).toBeLessThan(0)
  })

  it('перекрёстный — справа у пациента нижние жевательные зубы снаружи верхних, слева — как обычно', () => {
    // Справа у пациента x < 0: «снаружи» — левее на экране
    const right = pair(15, 45, 'cross'), left = pair(25, 35, 'cross')
    expect(right.lx).toBeLessThan(right.ux)
    expect(left.lx).toBeLessThan(left.ux)
    const normal = pair(15, 45, 'normal')
    expect(normal.lx).toBeGreaterThan(normal.ux)
  })

  it('переход плавный: концы совпадают с видами, середина — между ними', () => {
    const a = poseOf('normal', false), b = poseOf('mesial', true)
    expect(lerpPose(a, b, 0)).toEqual(a)
    expect(lerpPose(a, b, 1)).toEqual(b)
    expect(lerpPose(a, b, 0.5).closed).toBeCloseTo(0.5)
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    expect(ease(0.5)).toBeCloseTo(0.5)
  })

  it('у каждого вида есть название и текст на двух языках', () => {
    expect(BITES.map((b) => b.id)).toEqual([...BITE_IDS])
    for (const b of BITES) {
      expect(b.ru.name).not.toBe('')
      expect(b.ky.name).not.toBe('')
      expect(b.ru.text.length).toBeGreaterThan(60)
      expect(b.ky.text.length).toBeGreaterThan(60)
    }
  })
})
