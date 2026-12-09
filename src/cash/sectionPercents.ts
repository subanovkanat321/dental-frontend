import type { Schemas } from '../api/client'
import type { ServiceGroup } from '../clinic/services'

type Row = Schemas['SalaryControllerSalaryRow']

/** Свой процент в разделе — как в форме: строкой, чтобы «30,5» печаталось без прыжков. */
export type SectionDraft = { group: ServiceGroup; percent: string }

/** Свои проценты врача из строки «Зарплаты» — начальное значение формы условий. */
export function ownSections(r: Row): SectionDraft[] {
  return (r.sections ?? []).filter((s) => s.own && s.group).map((s) => ({ group: s.group!, percent: String(Number(s.percent ?? 0)) }))
}

/** То, что уйдёт на сервер: проценты числом; пустой процент — раздел не задан. */
export function sectionsBody(list: SectionDraft[]): Schemas['SalaryControllerSectionPercent'][] {
  return list.filter((s) => s.percent !== '').map((s) => ({ group: s.group, percent: Number(s.percent.replace(',', '.')) }))
}

