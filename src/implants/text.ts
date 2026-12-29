import { addDays, todayIn } from '../lib/time'
import type { Implant, ImplantLoss, ImplantStage } from './api'

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, useGrouping: false })

/** «Ø 4,5 × 10 мм»; известно одно — «Ø 4,5 мм» или «10 мм». */
export function sizeText(d?: number | null, l?: number | null): string {
  if (d == null && l == null) return ''
  return `${[d == null ? '' : `Ø ${number.format(d)}`, l == null ? '' : number.format(l)].filter(Boolean).join(' × ')} мм`
}

/** Число в поле формы: 4.5 → «4,5». */
export const inputNumber = (n?: number | null) => (n == null ? '' : number.format(n))

/** «4,5» или «4.5» → 4.5; пусто — undefined; не число — NaN. */
export function parseNumber(text: string): number | undefined {
  const t = text.trim().replace(',', '.')
  if (!t) return undefined
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN
}

/** «Osstem TSIII»; не записали — «Система не записана». */
export const systemText = (i: Pick<Implant, 'system'>) => i.system || 'Система не записана'

/** «Osstem TSIII · Ø 4,5 × 10 мм» — имплант одной строкой, без зуба. */
export function implantLine(i: Pick<Implant, 'system' | 'diameterMm' | 'lengthMm'>): string {
  return [systemText(i), sizeText(i.diameterMm, i.lengthMm)].filter(Boolean).join(' · ')
}

export const isUpper = (tooth: number) => tooth < 30

/** Дней от a до b (даты без времени). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

/** `date` плюс месяцы; такого дня в месяце нет (31 → февраль) — последний день месяца. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}

/** Сколько дней имплант приживается и сколько ещё: пока коронки нет и срок назначен. Коронку ставят сразу — ничего. */
export function healing(i: Implant, today = todayIn()): { passed: number; total: number; left: number } | null {
  if ((i.stage !== 'PLACED' && i.stage !== 'OPENED') || !i.placedOn || !i.crownFrom) return null
  const total = daysBetween(i.placedOn, i.crownFrom)
  if (total < 1) return null
  const passed = Math.max(0, Math.min(total, daysBetween(i.placedOn, today)))
  return { passed, total, left: total - passed }
}

export type Tone = 'due' | 'healing' | 'opened' | 'crowned' | 'removed' | 'plain'

/** Состояние одним словом и цветом: «Пора ставить коронку», «Приживается», «Раскрыт», «С коронкой», «Снят». */
export function stateOf(i: Implant): { tone: Tone; text: string } {
  if (i.stage === 'REMOVED') return { tone: 'removed', text: 'Снят' }
  if (i.stage === 'CROWNED') return { tone: 'crowned', text: 'С коронкой' }
  if (i.crownDue) return { tone: 'due', text: 'Пора ставить коронку' }
  if (i.stage === 'OPENED') return { tone: 'opened', text: 'Раскрыт' }
  return i.placedOn ? { tone: 'healing', text: 'Приживается' } : { tone: 'plain', text: 'Без коронки' }
}

export const LOSS: Record<ImplantLoss, string> = {
  NOT_HEALED: 'Не прижился', INFLAMED: 'Воспаление', BROKEN: 'Сломался', OTHER: 'Другое',
}

/** Этап словами — в меню и в заголовке окна. */
export const STAGE_DONE: Record<Exclude<ImplantStage, 'PLACED'>, string> = {
  OPENED: 'Раскрыли имплант', CROWNED: 'Поставили коронку', REMOVED: 'Имплант снят',
}

/** Срок до коронки: сразу, недели или месяцы. */
export type Term = { key: string; label: string; days?: number; months?: number }

/** Кнопки срока до коронки; своя дата — отдельным полем. */
export const TERMS: Term[] = [
  { key: 'now', label: 'Сразу', days: 0 }, { key: '6w', label: '6 недель', days: 42 }, { key: '2m', label: '2 месяца', months: 2 },
  { key: '3m', label: '3 месяца', months: 3 }, { key: '4m', label: '4 месяца', months: 4 }, { key: '6m', label: '6 месяцев', months: 6 },
]

/** День, с которого можно ставить коронку, если срок — `term`. */
export function termDate(placedOn: string, t: Term): string {
  return t.months != null ? addMonths(placedOn, t.months) : addDays(placedOn, t.days ?? 0)
}

/** Кнопка, ближайшая к обычному сроку клиники в днях (183 → «6 месяцев», 91 → «3 месяца»). */
export function usualTerm(days: number): Term {
  const inDays = (t: Term) => t.days ?? (t.months ?? 0) * 30.4
  return TERMS.reduce((best, t) => (Math.abs(inDays(t) - days) < Math.abs(inDays(best) - days) ? t : best))
}

/**
 * Производители, которых чаще всего ставят, — подсказки, пока у клиники нет своих записей. Линейку и размер врач допишет с
 * наклейки.
 */
export const MAKERS = ['Osstem', 'Dentium', 'Straumann', 'Nobel Biocare', 'MegaGen', 'Neobiotech', 'DIO', 'Dentis', 'Hiossen', 'Neodent',
  'Astra Tech', 'Ankylos', 'BioHorizons', 'Zimmer', 'MIS', 'Alpha-Bio', 'Bego', 'ICX']

/** Какая коронка — быстрые варианты; врач может дописать. */
export const CROWNS = ['Цирконий, на винте', 'Цирконий, на цементе', 'Металлокерамика', 'E.max', 'Временная', 'Съёмный протез']
