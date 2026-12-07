import type { LabKind } from './api'
import { defaultQuantity } from './text'

/**
 * Одна работа в форме наряда (V339): вид, зубы, количество, материал, цвет. qty null — количество «само» (по числу зубов у
 * работы «за зуб»); нажали −/+ — своё.
 */
export type WorkDraft = { key: number; kind: LabKind; kindNote: string; teeth: string; shade: string; qty: number | null }

let nextKey = 1

export function newWork(init: Partial<Omit<WorkDraft, 'key'>> = {}): WorkDraft {
  return { key: nextKey++, kind: 'CROWN', kindNote: '', teeth: '', shade: '', qty: null, ...init }
}

/** Количество, которое уйдёт в наряд: своё или по зубам. */
export function quantityOf(w: WorkDraft): number {
  return w.qty ?? defaultQuantity(w.kind, w.teeth)
}
