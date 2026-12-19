import * as THREE from 'three'

/**
 * Лигатуры брекетов — цветные резиночки вокруг замочков (врач выбирает цвет при установке, журнал дуг: «Лигатуры»). Одна на
 * каждый замочек; цвет — свой на верхней и нижней челюсти. null — резиночек нет (металлические лигатуры, самолигирующие
 * брекеты). Общий помощник обеих сцен брекетов (bracesScene.ts, realBracesScene.ts).
 */
export function createLigatures() {
  const geo = new THREE.TorusGeometry(0.115, 0.032, 8, 24)
  const mats = [0, 1].map(() => new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.45, clearcoat: 0.6 }))
  const rings: [THREE.Mesh[], THREE.Mesh[]] = [[], []]
  let colors: [string | null, string | null] = [null, null]
  const apply = () => {
    for (const j of [0, 1] as const) {
      if (colors[j]) mats[j]!.color.set(colors[j]!)
      for (const r of rings[j]) r.visible = colors[j] !== null
    }
  }
  return {
    /** Кольцо на замочек (группа брекета); upper — верхняя челюсть. */
    attach(bracket: THREE.Object3D, upper: boolean) {
      const j = upper ? 0 : 1
      const ring = new THREE.Mesh(geo, mats[j])
      ring.position.set(0, 0, 0.05)
      ring.visible = colors[j] !== null
      bracket.add(ring)
      rings[j].push(ring)
    },
    set(upper: string | null, lower: string | null) {
      colors = [upper, lower]
      apply()
    },
    dispose() {
      geo.dispose()
      for (const m of mats) m.dispose()
    },
  }
}
export type Ligatures = ReturnType<typeof createLigatures>
