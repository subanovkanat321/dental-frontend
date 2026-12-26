import type { Schemas } from '../../api/client'

/** Сколько единиц подставить технику: количество из наряда, иначе — число зубов; на всю челюсть — одна. */
export function unitsOf(page: Partial<Pick<Schemas['LabLinkViewsPage'], 'works' | 'teeth'>>): number {
  const count = (teeth?: string | null) => teeth?.match(/\d{2}/g)?.length ?? 1
  const works = page.works ?? []
  const n = works.length ? works.reduce((sum, w) => sum + (w.quantity ?? count(w.teeth)), 0) : count(page.teeth)
  return Math.min(99, Math.max(1, n))
}
