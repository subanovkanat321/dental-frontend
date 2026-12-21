import type { LearnId } from '../../atlas/engine/learnScene'
import type { AtlasMode } from '../../atlas/ids'

/**
 * Что показать пациенту про услугу визита («Что это было — в 3D», 2026-12-20): по названию услуги в прайсе клиники.
 * Сцены — готовые из 3D-атласа (learnScene): чистка — зуб с налётом и камнем и он же чистый; отбеливание — улыбка до и после
 * (ролик); виниры — тонкие фарфоровые накладки встают на передние зубы (ролик, 2026-12-20); герметик, заживление лунки после удаления — ролики; имплант — ролик атласа по шагам.
 */
export type StoryId = 'clean' | 'whiten' | 'veneer' | 'sealant' | 'extract' | 'implant' | 'periodontitis' | 'canals' | 'gum' | 'filling' | 'crown'

type Vec = readonly [number, number, number]

export interface StoryScene {
  /** Сцена презентаций (learnScene) или режим зуба атласа */
  learn?: LearnId
  mode?: AtlasMode
  /** Камера: откуда, куда, угол */
  pose?: { pos: Vec; target: Vec; fov: number }
  /** Ролик со временем: кнопка «Ещё раз» */
  replay: boolean
}

const DIR = (() => { const v = [2.65, 1.78, 5.0]; const l = Math.hypot(...v); return v.map((x) => x / l) })()
const cam = (target: Vec, dist: number, fov: number, dir = DIR) => ({
  pos: target.map((t, i) => t + dir[i]! * dist) as unknown as Vec, target, fov,
})

export const SCENES: Record<StoryId, { before?: StoryScene; main: StoryScene }> = {
  clean: {
    before: { learn: 'gingivitis', pose: cam([0.1, -0.2, 0], 4.1, 34), replay: false },
    main: { learn: 'healthy', pose: cam([0.1, -0.2, 0], 4.1, 34), replay: false },
  },
  periodontitis: {
    before: { learn: 'abscess', pose: cam([0.1, -0.62, 0], 5.04, 42), replay: false },
    main: { mode: 'endo', replay: true },
  },
  gum: {
    before: { learn: 'gingivitis', pose: cam([0.1, -0.2, 0], 4.1, 34), replay: false },
    main: { learn: 'healthy', pose: cam([0.1, -0.2, 0], 4.1, 34), replay: false },
  },
  filling: { before: { mode: 'caries', replay: false }, main: { mode: 'filling', replay: true } },
  crown: { main: { mode: 'crown', replay: true } },
  canals: { main: { mode: 'endo', replay: true } },
  whiten: { main: { learn: 'whiten', pose: { pos: [0, 0.95, 6.4], target: [0, 0.62, 0.5], fov: 26 }, replay: true } },
  veneer: { main: { learn: 'veneer', pose: { pos: [0, 0.95, 6.4], target: [0, 0.62, 0.5], fov: 26 }, replay: true } },
  sealant: { main: { learn: 'sealant-apply', pose: cam([0, 0.55, 0], 2.9, 30, [0.9 / 3.3, 3.0 / 3.3, 2.2 / 3.3]), replay: true } },
  extract: { main: { learn: 'socket-heal', pose: cam([0.1, -0.62, 0], 5.04, 42), replay: true } },
  implant: { main: { mode: 'implant', replay: true } },
}

/** Какая история подходит услуге; null — для этой услуги сцены нет. */
export function storyOf(serviceName: string | undefined | null): StoryId | null {
  const s = (serviceName ?? '').toLowerCase()
  if (!s) return null
  if (/отбел|whiten|агарт/.test(s)) return 'whiten'
  if (/винир|veneer|люминир/.test(s)) return 'veneer'
  if (/герметик|герметизац|запечатыван/.test(s)) return 'sealant'
  if (/чистк|гигиен|отложен|камн|налёт|налет|скейлинг|тазалоо/.test(s)) return 'clean'
  if (/имплант/.test(s) && !/коронк|абатмент|удален/.test(s)) return 'implant'
  if (/^(простое |сложное |хирургическое |атипичное )?удаление (зуба|зубов|корня|молочного|мудрости|восьмерки)|экстракц|жулуу/.test(s)) return 'extract'
  if (/гингивит|пародонтит|кюретаж|шинирован|десн/.test(s)) return 'gum'
  if (/периодонтит|періодонтит/.test(s)) return 'periodontitis'
  if (/канал|пульпит|эндодонт|депульп|түтүк/.test(s)) return 'canals'
  if (/коронк|вкладк|таажы/.test(s) && !/имплант|удален|снят|коррекц/.test(s)) return 'crown'
  if (/пломб|кариес|реставрац/.test(s)) return 'filling'
  return null
}
