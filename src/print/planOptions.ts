import { useState } from 'react'

import type { Schemas } from '../api/client'
import { planPrioritized, VIEW_PDF, type PlanSheetOptions } from './planImage'

type Step = Schemas['TreatmentStepView']
type Variant = Schemas['PlanVariantsVariantView']

/** От чего зависит план: этапы и варианты. Поправили — лист загрузится заново. */
export function planVersion(steps: Step[], variants?: Variant[]): string {
  const of = (list: Step[]) => list.map((s) => [s.id, s.stage, s.tooth, s.title, s.priceSom, s.netSom, s.doneAt, s.dueOn, s.doctorId, s.priority, s.canals].join(':')).join('|')
  return [of(steps), ...(variants ?? []).map((v) => `${v.id}${v.label}${v.recommended}${of(v.steps ?? [])}`)].join('#')
}

/** Настройки листа плана: в окне печати и в «Отправить план» — одни и те же. */
export function usePlanOptions(steps: Step[], variants?: Variant[], initial?: Partial<PlanSheetOptions>) {
  return useState<PlanSheetOptions>(() => ({
    view: planPrioritized(steps, variants) ? 'priority' : 'stages', withPrices: true, note: '', lang: 'ru', details: false, ...initial,
  }))
}

export const sheetQuery = ({ view, withPrices, lang }: PlanSheetOptions) => ({ view: VIEW_PDF[view], prices: withPrices, lang })
