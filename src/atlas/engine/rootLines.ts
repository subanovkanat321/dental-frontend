import * as THREE from 'three'

type Pt = THREE.Vector3

/** Середины корней сверху вниз: на уровне ниже развилки точки сетки распадаются на два облака вдоль дуги. */
export function rootLines(pos: ArrayLike<number>, root: number): [Pt[], Pt[]] {
  const front: Pt[] = [], back: Pt[] = []
  // Снизу вверх, пока корни стоят порознь: выше развилки щель в сетке — случайная
  for (let k = 12; k >= 0; k--) {
    const y = -root * (0.3 + (k / 12) * 0.64), band: [number, number][] = []
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1]! - y) < 0.045) band.push([pos[i]!, pos[i + 2]!])
    band.sort((a, b) => a[0] - b[0])
    let cut = 0, gap = 0.07
    for (let i = 1; i < band.length; i++) { const d = band[i]![0] - band[i - 1]![0]; if (d > gap) { gap = d; cut = i } }
    if (!cut || Math.min(cut, band.length - cut) < 5) { if (front.length) break; continue }
    const mid = (part: [number, number][]) => {
      const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
      for (const p of part) for (const d of [0, 1] as const) { lo[d] = Math.min(lo[d]!, p[d]); hi[d] = Math.max(hi[d]!, p[d]) }
      return new THREE.Vector3((lo[0]! + hi[0]!) / 2, y, (lo[1]! + hi[1]!) / 2)
    }
    back.unshift(mid(band.slice(0, cut)))
    front.unshift(mid(band.slice(cut)))
  }
  // Середины по коробке дрожат — сглаживаем, концы на месте
  for (const line of [front, back]) {
    for (let n = 0; n < 10; n++) for (let i = 1; i < line.length - 1; i++) line[i]!.set((line[i - 1]!.x + line[i]!.x * 2 + line[i + 1]!.x) / 4, line[i]!.y, (line[i - 1]!.z + line[i]!.z * 2 + line[i + 1]!.z) / 4)
  }
  return [front, back]
}
