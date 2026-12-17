import type { Schemas } from '../api/client'
import type { LabKind } from './api'
import { labKindOf } from './text'

type VisitTooth = Schemas['VisitToothView']
type Step = Schemas['TreatmentStepView']

/** Работа в новом наряде из приёма: вид и зубы через запятую. */
export type PresetWork = { kind: LabKind; teeth: string }

/** Работ в наряде — не больше (сервер — LabOrders.MAX_WORKS). */
const MAX_WORKS = 10

const join = (teeth: number[]) => [...new Set(teeth)].sort((a, b) => a - b).join(', ')

/**
 * Наряд из приёма (2026-12-17, «🧪 В лабораторию» в карточке приёма): работы по зубам этого приёма, чтобы врачу не набирать
 * заново. Источники по порядку:
 * 1) этапы плана с работой техника («Коронка металлокерамика» → коронка) — несделанные и сделанные на этом приёме, на зубах,
 *    отмеченных на приёме (не отмечено ни одного — все такие этапы плана); по виду — одна работа со всеми зубами;
 * 2) нет таких этапов — одна работа на отмеченные зубы: вид по услуге приёма, иначе по состоянию зуба (коронка), иначе коронка;
 * 3) ничего не отмечено и этапов нет — вид по услуге, зубы пусто (врач выберет на мини-формуле).
 * Цвет, материал, срок и комментарий — в форме: их знает только врач.
 */
export function visitWorks(appointmentId: number, teeth: readonly VisitTooth[], steps: readonly Step[], service?: string | null): PresetWork[] {
  const marked = teeth.map((t) => t.number)
  const byKind = new Map<LabKind, number[]>()
  for (const s of steps) {
    if (s.tooth == null || (s.doneAt && s.doneAppointmentId !== appointmentId)) continue
    if (marked.length && !marked.includes(s.tooth)) continue
    const kind = labKindOf(s.title)
    if (!kind) continue
    byKind.set(kind, [...(byKind.get(kind) ?? []), s.tooth])
  }
  if (byKind.size) return [...byKind].slice(0, MAX_WORKS).map(([kind, list]) => ({ kind, teeth: join(list) }))
  const kind = labKindOf(service ?? undefined) ?? 'CROWN'
  return [{ kind, teeth: join(marked) }]
}

/** Наряд с одного зуба (карта зуба): вид — по этапу плана на этом зубе, иначе коронка. */
export function toothWork(tooth: number, steps: readonly Step[]): PresetWork {
  const step = steps.find((s) => s.tooth === tooth && !s.doneAt && labKindOf(s.title))
  return { kind: (step && labKindOf(step.title)) ?? 'CROWN', teeth: String(tooth) }
}
