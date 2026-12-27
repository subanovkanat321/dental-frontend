import type { Schemas } from '../../api/client'
import { teethOf, wholeJaws } from './labTeethCodes'

/** Сколько единиц в работе: зубы по номерам, челюсть целиком — одна (протез, капа); ничего не указано — одна. */
const count = (teeth?: string | null) => teethOf(teeth ?? '').length + wholeJaws(teeth ?? '').length || 1

/** Сколько единиц подставить технику и в сумму: количество из наряда, иначе — по зубам. */
export function unitsOf(page: Partial<Pick<Schemas['LabLinkViewsPage'], 'works' | 'teeth'>>): number {
  const works = page.works ?? []
  const n = works.length ? works.reduce((sum, w) => sum + (w.quantity ?? count(w.teeth)), 0) : count(page.teeth)
  return Math.min(99, Math.max(1, n))
}
