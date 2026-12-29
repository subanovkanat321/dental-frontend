import type { Implant } from '../implants/api'
import { implantLine } from '../implants/text'
import { teethOf } from './text'
import type { WorkDraft } from './workDraft'

/** Больше комментарий для лаборатории не вмещает (LabOrders.MAX_LAB_NOTE). */
const MAX = 500

/**
 * Что техник обычно переспрашивает по телефону: система, размер и платформа импланта под его коронку. Берём из учёта имплантов
 * пациента, по зубам наряда. Партию не пишем: технику она не нужна.
 */
export function implantLines(works: readonly Pick<WorkDraft, 'kind' | 'teeth'>[], implants: readonly Implant[]): string[] {
  const teeth = works.filter((w) => w.kind === 'CROWN' || w.kind === 'BRIDGE' || w.kind === 'DENTURE' || w.kind === 'OTHER').flatMap((w) => teethOf(w.teeth))
  return implants.filter((i) => i.stage !== 'REMOVED' && teeth.includes(i.tooth) && (i.system || i.diameterMm != null))
    .sort((a, b) => a.tooth - b.tooth)
    .map((i) => [`Имплант ${i.tooth}: ${implantLine(i)}`, i.platform && `платформа ${i.platform}`, i.article && `арт. ${i.article}`].filter(Boolean).join(' · '))
}

/** Комментарий для лаборатории вместе с имплантами; своё врач уже написал — не повторяем, не влезло — оставляем его слова. */
export function withImplants(note: string, lines: readonly string[]): string {
  return lines.reduce((all, line) => {
    const next = all.includes(line) ? all : [all, line].filter(Boolean).join('\n')
    return next.length > MAX ? all : next
  }, note.trim())
}
