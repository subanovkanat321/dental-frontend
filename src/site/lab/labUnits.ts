import type { Schemas } from '../../api/client'
import { jawsOf, shownTeeth, teethOf, wholeJaws } from './labTeethCodes'

/** За что цена или ставка: за зуб (единицу), за всю работу, за челюсть. */
export type Per = Schemas['LabPriceViewsPriceRow']['per']

/** Сколько единиц в работе: зубы по номерам, челюсть целиком — одна (протез, капа); ничего не указано — одна. */
const count = (teeth?: string | null) => teethOf(teeth ?? '').length + wholeJaws(teeth ?? '').length || 1

/** Сколько раз взять цену: за зуб — по числу единиц, за челюсть — по челюстям, за работу — один раз. Так же считает сервер (LabPer). */
export const perUnits = (per: Per, teeth?: string | null): number =>
  per === 'WORK' ? 1 : per === 'JAW' ? jawsOf(shownTeeth(teeth ?? '')).length || 1 : unitsOf({ teeth: teeth ?? undefined })

/** Сколько единиц подставить технику и в сумму: количество из наряда, иначе — по зубам. */
export function unitsOf(page: Partial<Pick<Schemas['LabLinkViewsPage'], 'works' | 'teeth'>>): number {
  const works = page.works ?? []
  const n = works.length ? works.reduce((sum, w) => sum + (w.quantity ?? count(w.teeth)), 0) : count(page.teeth)
  return Math.min(99, Math.max(1, n))
}

/** То же для своего заказа: у работы «за штуку» количество в нём — одна, а зубов технику делать три. Зубы не записали — по количеству. */
export const ownUnits = (works: Schemas['LabClientViewsWork'][]): number => unitsOf({ works: works.map((w) => ({ work: w.work, teeth: w.teeth, quantity: w.teeth ? undefined : w.units })) })
