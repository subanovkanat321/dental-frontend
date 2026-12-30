import type { XrayExam, XrayKind } from './api'

/** Названия видов — как в журнале на бумаге; в форме их же присылает сервер (presets). */
const KIND: Record<XrayKind, string> = {
  INTRAORAL: 'Прицельный', PANORAMIC: 'Панорамный (ОПТГ)', CEPH: 'ТРГ', CBCT: 'КТ (КЛКТ)', OTHER: 'Другой снимок',
}

export const kindText = (kind: XrayKind) => KIND[kind]

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })

/** «≈ 24 мкЗв» — доза примерная (справочник), «7,2 мкЗв» — из паспорта аппарата. */
export function doseText(usv: number, estimated: boolean): string {
  return `${estimated ? '≈ ' : ''}${number.format(usv)} мкЗв`
}

/** «Прицельный · 36 · 3 снимка» — что снимали, одной строкой. */
export function examTitle(e: Pick<XrayExam, 'kind' | 'area' | 'shots'>): string {
  return [kindText(e.kind), e.area, e.shots > 1 ? `${e.shots} сн.` : ''].filter(Boolean).join(' · ')
}

/** Записи того же дня: вторая картинка — скорее всего того же снимка. Больше трёх не показываем. */
export const sameDay = (exams: XrayExam[], day: string) => exams.filter((e) => e.doneOn === day).slice(0, 3)

/** «2,4» или «2.4» → 2.4; не число — undefined. */
export function parseDose(text: string): number | undefined {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : undefined
}

/** Число в поле формы: 2.4 → «2,4». */
export const doseInput = (usv?: number | null) => (usv == null ? '' : String(usv).replace('.', ','))
