import type { Schemas } from '../api/client'
import type { T } from './i18n'

/** Протез на всю дугу (All-on-4/6, V442) на рисунке плана: вид, зубы, опоры и понтики — без материала и заметок. */
export type ArchProsthesisData = Schemas['PlanPictureChartProsthesis']

/** Зуб → протез, в который он входит (на одном зубе — один протез). */
export function prosthesisOf(list: readonly ArchProsthesisData[] | null | undefined, n: number): ArchProsthesisData | undefined {
  return list?.find((p) => p.teeth.includes(n))
}

/** «Постоянный несъёмный протез на имплантах, на балке» — подпись строки и карточки зуба на языке пациента. */
export function prosthesisName(p: ArchProsthesisData, t: T): string {
  return `${t(`archProsthesis_${p.kind}`)}${p.bar ? `, ${t('archProsthesisBar')}` : ''}`
}
