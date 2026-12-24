import type { Schemas } from '../api/client'
import { labKindOf } from '../lab/text'

type Line = Schemas['ServiceLine']
type Service = Schemas['ServiceTypeView']
type Step = Schemas['TreatmentStepView']

/** Услуги, которые делают на конкретном зубе: чистке, осмотру и снимку зуб не подставляем. */
const ON_TOOTH: ReadonlySet<string | undefined> = new Set(['THERAPY', 'SURGERY', 'PROSTHETICS', 'IMPLANTS'])

/** «Вписать зуб 36 в «Лечение кариеса»». */
export type TeethHint = { line: Line; teeth: number[] }

/**
 * Зуб в услуге не указан, а на приёме он отмечен: зубы отмеченных этапов плана с этой же услугой, иначе — зубы приёма.
 * Предлагаем, только когда всё однозначно: такая строка одна и зубов ровно столько, сколько в ней штук (сумма не меняется).
 */
export function teethHint(lines: readonly Line[], services: readonly Service[], visitTeeth: readonly number[], chosen: readonly Step[]): TeethHint | null {
  const empty = lines.filter((l) => l.id > 0 && l.teeth.length === 0 && ON_TOOTH.has(services.find((s) => s.id === l.serviceTypeId)?.group))
  const line = empty[0]
  if (!line || empty.length > 1) return null
  const taken = new Set(lines.flatMap((l) => l.teeth))
  const uniq = (list: readonly number[]) => [...new Set(list)].filter((t) => !taken.has(t)).sort((a, b) => a - b)
  const fromPlan = uniq(chosen.flatMap((s) => s.serviceTypeId === line.serviceTypeId && s.tooth != null ? [s.tooth] : []))
  const teeth = fromPlan.length ? fromPlan : uniq(visitTeeth)
  return teeth.length > 0 && teeth.length === line.qty ? { line, teeth } : null
}

/**
 * Зубы этого приёма, на которых по плану впереди работа техника (коронка, винир…), — предложить наряд. Уже есть наряд у
 * техника или этап сделан — не предлагаем: заказывают до установки, а не после.
 */
export function labHint(steps: readonly Step[], doneIds: readonly number[], visitTeeth: readonly number[], orders: readonly { status: string }[]): Step[] {
  if (orders.some((o) => o.status !== 'FITTED')) return []
  return steps.filter((s) => !s.doneAt && !doneIds.includes(s.id) && s.tooth != null && visitTeeth.includes(s.tooth) && labKindOf(s.title) != null)
}
