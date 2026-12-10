import type { Schemas } from '../api/client'

/**
 * Показывать ли «🖨 Выписка» (2026-12-10, решение владельца): только когда у пациента есть хоть один диагноз в заметках о
 * приёмах — выписка без диагноза другой клинике и страховой не нужна. Заметки — те, что видит этот сотрудник (те же
 * правила, что у выписки на сервере).
 */
export function hasDiagnosis(notes: Schemas['VisitNoteView'][] | undefined): boolean {
  return (notes ?? []).some((n) => (n.sections?.diagnosisCodes ?? []).length > 0 || !!n.sections?.diagnosis?.trim())
}
