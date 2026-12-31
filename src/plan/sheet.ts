import type { Schemas } from '../api/client'
import type { PlanKind, ToothWork } from '../medical/planKinds'

/**
 * Лист «План лечения», понятный пациенту (бэкенд PlanSheet): цели, врач, этапы простыми словами, вопросы, «можно / нельзя» и с чего
 * начать. Слова и суммы — готовые с сервера: один и тот же лист печатает клиника, уходит PDF и видит пациент.
 */
export type PlanSheet = Schemas['PlanSheet']
export type SheetGroup = Schemas['PlanSheetGroup']
export type SheetRow = Schemas['PlanSheetRow']
export type SheetVariant = Schemas['PlanSheetVariant']

/** Работа → её цвет и пометка на зубе; то же правило у PDF на сервере (PlanWork.kind). */
const KIND: Partial<Record<SheetRow['work'], PlanKind>> = {
  FILLING: 'FILLING', RESTORATION: 'FILLING', TREATMENT: 'FILLING', ENDO: 'ENDO',
  CORE: 'CROWN', CROWN: 'CROWN', IMPLANT_CROWN: 'CROWN', VENEER: 'CROWN', BRIDGE: 'BRIDGE', DENTURE: 'BRIDGE',
  BONE: 'IMPLANT', IMPLANT: 'IMPLANT', HEALING: 'IMPLANT', ABUTMENT: 'IMPLANT', EXTRACTION: 'EXTRACTION', WISDOM: 'EXTRACTION',
}

export const kindOf = (work: SheetRow['work']): PlanKind => KIND[work] ?? 'OTHER'

/** Заголовок над этапами: «Лечение по этапам», «По зубам», «По срочности»; этап один — «Что сделаем». */
export function headingOf(groups: readonly SheetGroup[], labels: PlanSheet['labels']): string | undefined {
  const by = groups.find((g) => g.kind !== 'DONE')?.kind ?? 'STAGE'
  return by === 'TOOTH' ? labels.byTooth : by === 'PRIORITY' ? labels.byPriority : groups.length > 1 ? labels.stages : labels.works
}

/** Вариант, по которому рисунок и «с чего начать»: который рекомендует врач, иначе первый; план один — null. */
export function shownVariant(sheet: PlanSheet): SheetVariant | null {
  const variants = sheet.variants ?? []
  return variants.find((v) => v.recommended) ?? variants[0] ?? null
}

/** Что делаем с каждым зубом — из строк листа; сделанное отдельно (на рисунке — «✓»). */
export function workOf(groups: readonly SheetGroup[]): Map<number, ToothWork> {
  const out = new Map<number, { plan: PlanKind[]; done: PlanKind[] }>()
  for (const row of groups.flatMap((g) => g.rows)) {
    for (const tooth of row.teeth) {
      const work = out.get(tooth) ?? { plan: [], done: [] }
      const list = row.doneOn ? work.done : work.plan
      const kind = kindOf(row.work)
      if (!list.includes(kind)) list.push(kind)
      out.set(tooth, work)
    }
  }
  return out
}

/** «На рисунке: {0}», «Этап {0}» — подписи со вставкой приходят с сервера шаблоном. */
export const fill = (template: string | undefined, value: string | number) => (template ?? '{0}').replace('{0}', String(value))
