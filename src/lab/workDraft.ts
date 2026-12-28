import type { LabPrice } from '../lib/labSite'
import type { LabKind } from './api'
import { defaultQuantity } from './text'

/**
 * Одна работа в форме наряда (V339): вид, зубы, количество, материал, цвет. qty null — количество «само» (по числу зубов у
 * работы «за зуб»); нажали −/+ — своё. priced — строка прайса лаборатории, которую выбрали для этой работы: из неё цена и срок;
 * null — от подставленной строки отказались.
 * kind null — вид ещё не выбран: работу заводят из расхода, а по его комментарию не понять, что делали.
 */
export type WorkDraft = { key: number; kind: LabKind | null; kindNote: string; teeth: string; shade: string; qty: number | null; priced?: LabPrice | null }

let nextKey = 1

export function newWork(init: Partial<Omit<WorkDraft, 'key'>> = {}): WorkDraft {
  return { key: nextKey++, kind: 'CROWN', kindNote: '', teeth: '', shade: '', qty: null, ...init }
}

/** Количество, которое уйдёт в наряд: своё или по зубам. */
export function quantityOf(w: WorkDraft): number {
  return w.qty ?? (w.kind ? defaultQuantity(w.kind, w.teeth, w.kindNote) : 1)
}
