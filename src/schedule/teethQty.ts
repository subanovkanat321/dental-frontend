import type { Schemas } from '../api/client'

type Service = Schemas['ServiceTypeView']

/** Единицы прайса, у которых количество не по зубам: «за челюсть», «за посещение», «за час» — одна штука на группу. */
const NOT_PER_TOOTH = ['за челюсть', 'за посещение', 'за час']

/** Сколько поставить в строку: по числу зубов, если цена не за челюсть / посещение / час (единица не указана — по зубам). */
export function qtyForTeeth(service: Pick<Service, 'priceUnit'> | undefined, teeth: number): number {
  const unit = service?.priceUnit?.trim().toLowerCase()
  return unit && NOT_PER_TOOTH.includes(unit) ? 1 : Math.max(1, teeth)
}
