import type { Schemas } from '../api/client'
import { stagesOf } from '../lib/planStages'
import { somText } from '../lib/time'
import { totalsOf } from '../medical/stepDiscount'

type Step = Schemas['TreatmentStepView']

/** «3 зуба · 2 этапа · итого 18 500 сом» — первая строка листа, чтобы пациент сразу понял объём. */
export function planSummary(steps: Step[], prices: boolean): string {
  const open = steps.filter((s) => !s.doneAt)
  const teeth = new Set(open.filter((s) => s.tooth != null).map((s) => s.tooth)).size
  const stages = stagesOf(open).length
  const parts = [
    teeth ? `${teeth} ${plural(teeth, 'зуб', 'зуба', 'зубов')}` : null,
    stages > 1 ? `${stages} ${plural(stages, 'этап', 'этапа', 'этапов')}` : null,
    open.length ? `${open.length} ${plural(open.length, 'процедура', 'процедуры', 'процедур')}` : null,
    prices && open.some((s) => s.priceSom != null) ? `итого ${somText(totalsOf(open).pay)}` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10, h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}
