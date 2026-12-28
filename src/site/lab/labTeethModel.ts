import { LOWER_ROW, UPPER_ROW } from '../../medical/dentition'
import { isUpperJaw, SPRITE_META, spriteScale, spriteShape } from '../../medical/toothSprites'
import { shadeColor } from './labShades'
import { shownTeeth, type LabJaw } from './labTeethCodes'

/** Чем работа будет на зубе — от этого зависит рисунок «Вблизи» и цвет в 3D. */
export type WorkLook = 'crown' | 'bridge' | 'veneer' | 'inlay' | 'implant' | 'denture' | 'tray' | 'ortho' | 'other'
export type TeethWork = { work: string; teeth?: string | null; shade?: string | null; material?: string | null }

/** Вид — по названию работы: у своих заказов лаборатории и прайса оно своё («Мост циркониевый», «Капа ночная»). Порядок важен: «коронка на имплант» — имплант. */
const LOOKS: [WorkLook, RegExp][] = [
  ['implant', /имплант|абатмент/i], ['bridge', /мост|көпүрө/i], ['veneer', /винир|люминир/i], ['inlay', /вкладк|накладк|онле|инле|оверле/i],
  ['tray', /кап[аыу]|каппа|сплинт|элайнер/i], ['ortho', /ортодонт|пластин|ретейнер|расширител|брекет/i], ['denture', /протез|бюгел/i],
  ['crown', /корон|циркон|e-?max|металлокерам/i],
]
export const lookOf = (work: string): WorkLook => LOOKS.find(([, re]) => re.test(work))?.[0] ?? 'other'

/** Работа, для которой рисуем зубы: только та, где они названы. */
export interface DrawnWork {
  work: string
  look: WorkLook
  teeth: number[]
  /** Цвет из наряда и он же на экране; не указан или не узнали — null */
  shade?: string
  color: string | null
  /** Промежуточные зубы моста: крайние считаем опорами — в наряде этого не пишут, поэтому подпись «условно» */
  pontics: number[]
}

const jawRow = (jaw: LabJaw) => (jaw === 'upper' ? UPPER_ROW : LOWER_ROW)

/** Подряд стоящие зубы одной челюсти: [16, 15], [21]. */
export function segments(teeth: readonly number[], jaw: LabJaw): number[][] {
  const out: number[][] = []
  let last = -2
  jawRow(jaw).forEach((n, i) => {
    if (!teeth.includes(n)) return
    if (i === last + 1) out[out.length - 1]!.push(n)
    else out.push([n])
    last = i
  })
  return out
}

export function drawnWorks(works: readonly TeethWork[]): DrawnWork[] {
  return works.flatMap((w) => {
    const teeth = shownTeeth(w.teeth ?? '')
    if (!teeth.length) return []
    const look = lookOf(`${w.work} ${w.material ?? ''}`)
    const bridge = look === 'bridge' || /мост/i.test(w.work)
    const pontics = bridge ? (['upper', 'lower'] as const).flatMap((jaw) => segments(teeth, jaw).flatMap((s) => s.slice(1, -1))) : []
    return [{ work: w.work, look, teeth, shade: w.shade || undefined, color: shadeColor(w.shade), pontics }]
  })
}

/** Цвет зуба заказа, когда оттенок не назван: виден на белой челюсти и на схеме. */
export const WORK_COLOR = '#37d6c8'

/** С какой стороны больше работы: 1-я и 4-я четверти — слева на экране. */
export const sideOf = (teeth: readonly number[]): 'left' | 'right' => teeth.filter((n) => [1, 4].includes(Math.floor(n / 10))).length * 2 >= teeth.length ? 'left' : 'right'

/** Челюсть работы: одна или обе. */
export function jawOf(teeth: readonly number[]): LabJaw | 'both' {
  const up = teeth.some(isUpperJaw), low = teeth.some((n) => !isUpperJaw(n))
  return up && low ? 'both' : up ? 'upper' : 'lower'
}

const EDGE = 3
const GAP = 9
/** Половина ширины коронки на рисунке: соседние касаются, как во рту. */
const half = (n: number) => SPRITE_META[spriteShape(n)].hw * spriteScale(n)

export interface Span { from: number; to: number; teeth: { n: number; at: number }[] }

/** Где на рисунке стоит каждый зуб: подряд — вплотную, через пропуск — с зазором. */
export function layout(groups: readonly number[][]): { spans: Span[]; width: number } {
  let x = EDGE
  const spans: Span[] = []
  for (const g of groups) {
    const from = x
    const teeth: Span['teeth'] = []
    for (const n of g) {
      teeth.push({ n, at: x + half(n) })
      x += half(n) * 2 + 0.4
    }
    spans.push({ from, to: x, teeth })
    x += GAP
  }
  return { spans, width: x - GAP + EDGE }
}
