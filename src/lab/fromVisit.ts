import type { Schemas } from '../api/client'
import type { LabKind } from './api'
import { applianceOf } from './ortho'
import { labKindOf } from './text'

type VisitTooth = Schemas['VisitToothView']
type Step = Schemas['TreatmentStepView']

/** Работа в новом наряде из приёма: вид и зубы через запятую; у ортодонтии — и аппарат. */
export type PresetWork = { kind: LabKind; teeth: string; kindNote?: string }

/** Работ в наряде — не больше (сервер — LabOrders.MAX_WORKS). */
const MAX_WORKS = 10

/** Что уже сказано в названии услуги: «Ночная капа от скрежета» → ночная, «Культевая вкладка» → культевая. Врачу не повторять. */
const DETAILS: [LabKind, RegExp, string][] = [
  ['SPLINT', /ночн|скреж|бруксизм/, 'ночная, от скрежета'], ['SPLINT', /спорт/, 'спортивная'], ['SPLINT', /отбел/, 'для отбеливания'],
  ['INLAY', /культев/, 'культевая'], ['DENTURE', /починк/, 'починка'], ['DENTURE', /бюгел/, 'бюгельный'], ['DENTURE', /нейлон/, 'нейлоновый'],
]
function detail(kind: LabKind, title: string): { kindNote?: string } {
  const note = DETAILS.find(([k, re]) => k === kind && re.test(title))?.[2]
  return note ? { kindNote: note } : {}
}

/** «Ретейнер несъёмный» в плане или услуге → вид и аппарат; не работа техника — null. */
function named(title: string | null | undefined): Omit<PresetWork, 'teeth'> | null {
  const kind = labKindOf(title ?? undefined)
  return kind && (kind === 'ORTHO' ? { kind, kindNote: applianceOf(title!)!.name } : { kind, ...detail(kind, title!.toLowerCase()) })
}

const join = (teeth: number[]) => [...new Set(teeth)].sort((a, b) => a - b).join(', ')

/**
 * Наряд из приёма (2026-12-17, «🧪 В лабораторию» в карточке приёма): работы по зубам этого приёма, чтобы врачу не набирать
 * заново. Источники по порядку:
 * 1) этапы плана с работой техника («Коронка металлокерамика» → коронка) — несделанные и сделанные на этом приёме, на зубах,
 *    отмеченных на приёме (не отмечено ни одного — все такие этапы плана); по виду (аппарату) — одна работа со всеми зубами;
 * 2) нет таких этапов — одна работа на отмеченные зубы: вид по услуге приёма, иначе по состоянию зуба (коронка), иначе коронка;
 * 3) ничего не отмечено и этапов нет — вид по услуге, зубы пусто (врач выберет на мини-формуле).
 * Цвет, материал, срок и комментарий — в форме: их знает только врач.
 */
export function visitWorks(appointmentId: number, teeth: readonly VisitTooth[], steps: readonly Step[], service?: string | null): PresetWork[] {
  const marked = teeth.map((t) => t.number)
  const works = new Map<string, Omit<PresetWork, 'teeth'> & { list: number[] }>()
  for (const s of steps) {
    if (s.tooth == null || (s.doneAt && s.doneAppointmentId !== appointmentId)) continue
    if (marked.length && !marked.includes(s.tooth)) continue
    const work = named(s.title)
    if (!work) continue
    const key = work.kindNote ?? work.kind
    works.set(key, { ...work, list: [...(works.get(key)?.list ?? []), s.tooth] })
  }
  if (works.size) return [...works.values()].slice(0, MAX_WORKS).map(({ list, ...work }) => ({ ...work, teeth: join(list) }))
  return [{ ...named(service) ?? { kind: 'CROWN' }, teeth: join(marked) }]
}

/** Наряд с одного зуба (карта зуба): вид — по этапу плана на этом зубе, иначе коронка. */
export function toothWork(tooth: number, steps: readonly Step[]): PresetWork {
  const step = steps.find((s) => s.tooth === tooth && !s.doneAt && labKindOf(s.title))
  return { ...named(step?.title) ?? { kind: 'CROWN' }, teeth: String(tooth) }
}
