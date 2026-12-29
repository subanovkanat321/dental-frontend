import type { LabPrice } from '../lib/labSite'
import { perUnits } from '../site/lab/labUnits'
import type { LabKind } from './api'
import { orthoJaws } from './ortho'
import { KINDS, labKindOf, named, perTooth } from './text'
import { quantityOf, type WorkDraft } from './workDraft'

/** Прайс лаборатории в наряде клиники (V563 бэкенда): что из него подходит к виду работы и во сколько выйдет весь наряд. */

/** Вид работы прайса; весь раздел «Ортодонтия» — ортодонту, как бы аппарат ни назвали. */
const kindOf = (p: LabPrice) => /ортодонт/i.test(p.section ?? '') ? 'ORTHO' : labKindOf(p.name)

/** Работы прайса для выбранного вида; единицы моста лаборатории считают коронками — у моста видны и они. */
export function pricesFor(kind: LabKind | null, prices: readonly LabPrice[]): LabPrice[] {
  return kind == null ? [] : prices.filter((p) => {
    const own = kindOf(p)
    return kind === 'OTHER' ? own == null : own === kind || kind === 'BRIDGE' && own === 'CROWN'
  })
}

/** «Коронка циркониевая» → «циркониевая»: вид в наряде уже назван. Одно слово вида («Винир») — материала нет. */
export function materialOf(kind: LabKind | null, name: string): string {
  if (kind == null || named(kind)) return name
  const word = KINDS.map(([, label]) => label).find((label) => name.toLowerCase().startsWith(label.toLowerCase()))
  const rest = word ? name.slice(word.length).trim() : name
  // «E-max» остаётся как есть, «Съёмный протез» — с маленькой: внутри строки наряда
  return /^[А-ЯЁ][а-яё]/.test(rest) ? rest.charAt(0).toLowerCase() + rest.slice(1) : rest
}

/**
 * Цена сама (2026-12-28): у лаборатории ровно одна такая работа — или одна из этого материала — берём её, пока врач не выбрал другую. Из
 * нескольких не угадываем: они кнопками. Ортодонту и «Другому» — тоже: там решает название.
 */
export function withPrices(works: readonly WorkDraft[], prices: readonly LabPrice[]): WorkDraft[] {
  return works.map((w) => {
    if (w.priced !== undefined || w.kind == null || named(w.kind)) return w
    const note = w.kindNote.trim().toLowerCase()
    const fit = pricesFor(w.kind, prices).filter((p) => !note || materialOf(w.kind, p.name).toLowerCase() === note)
    return fit.length === 1 ? { ...w, priced: fit[0], kindNote: note ? w.kindNote : materialOf(w.kind, fit[0]!.name) } : w
  })
}

/** Сколько раз взять цену: «за зуб» — количество наряда, «за работу» и «за челюсть» — сколько их в «Зубах»; двум капам — две. */
const times = (w: WorkDraft, per: LabPrice['per']) => per === 'UNIT' || (w.qty != null && w.kind != null && !perTooth(w.kind)) ? quantityOf(w)
  : perUnits(per, w.teeth.trim() || (w.kind === 'ORTHO' ? orthoJaws(w.kindNote).join(', ') : ''))

/** Наряд целиком по прайсу; хоть у одной работы цены нет — null: неполную сумму не подставляем. */
export function totalOf(works: readonly WorkDraft[]): number | null {
  let sum = 0
  for (const w of works) {
    if (w.priced?.priceSom == null) return null
    sum += w.priced.priceSom * times(w, w.priced.per)
  }
  return sum
}

/** Срок наряда — по самой долгой работе; срок не указан — null. */
export function daysOf(works: readonly WorkDraft[]): number | null {
  const days = works.flatMap((w) => (w.priced?.days ? [w.priced.days] : []))
  return days.length > 0 ? Math.max(...days) : null
}
