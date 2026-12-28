import * as THREE from 'three'
import { loadRealJaw, realTooth } from '../../src/atlas/geometry/realJaw'
import { realToothFrame, realToothGeometry } from '../../src/atlas/engine/realParts'
void (async () => {
  const meshes = await loadRealJaw()
  const rows: string[] = []
  for (const q of [1, 2, 3, 4]) for (let n = 1; n <= 8; n++) {
    const fdi = q * 10 + n
    const g = realToothGeometry(fdi, meshes)!, f = realToothFrame(fdi), t = realTooth(fdi)!
    const up = q <= 2 ? f.axis.clone().negate() : f.axis.clone()
    const x = new THREE.Vector3().crossVectors(up, f.out)
    const p = g.getAttribute('position'), v = new THREE.Vector3()
    let lo = 1e9, hi = -1e9, zl = 1e9, zh = -1e9, tip = -1e9, ap = 1e9
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).sub(f.neck)
      const h = v.dot(f.axis)
      tip = Math.max(tip, h); ap = Math.min(ap, h)
      if (h > 0.05 * t.crownH) { const a = v.dot(x), b = v.dot(f.out); lo = Math.min(lo, a); hi = Math.max(hi, a); zl = Math.min(zl, b); zh = Math.max(zh, b) }
    }
    const mm = (k: number) => (k * 9).toFixed(1)
    rows.push(`${fdi} ширина ${mm(hi - lo)} (${mm(lo)}…${mm(hi)}) толщина ${mm(zh - zl)} коронка ${mm(tip)} корень ${mm(-ap)} точек ${p.count} mesial·x ${f.along.dot(x).toFixed(2)}`)
  }
  ;(window as any).out = rows.join('\n')
})().catch((e) => { (window as any).out = 'ошибка ' + e })
