import type { Schemas } from '../api/client'
import { stagesOf } from '../lib/planStages'
import { somText } from '../lib/time'
import { totalsOf } from '../medical/stepDiscount'

type Step = Schemas['TreatmentStepView']

/** «3 зуба · 2 этапа · итого 18 500 сом» — первая строка листа, чтобы пациент сразу понял объём. */
export function planSummary(steps: Step[], prices: boolean, lang: 'ru' | 'ky' = 'ru'): string {
  const open = steps.filter((s) => !s.doneAt)
  const teeth = new Set(open.filter((s) => s.tooth != null).map((s) => s.tooth)).size
  const stages = stagesOf(open).length
  const total = prices && open.some((s) => s.priceSom != null) ? somText(totalsOf(open).pay) : null
  // По-кыргызски у существительного после числа нет множественного числа: «3 тиш», «5 процедура»
  if (lang === 'ky') {
    return [teeth ? `${teeth} тиш` : null, stages > 1 ? `${stages} этап` : null, open.length ? `${open.length} процедура` : null,
      total ? `жалпы ${total}` : null].filter(Boolean).join(' · ')
  }
  const parts = [
    teeth ? `${teeth} ${plural(teeth, 'зуб', 'зуба', 'зубов')}` : null,
    stages > 1 ? `${stages} ${plural(stages, 'этап', 'этапа', 'этапов')}` : null,
    open.length ? `${open.length} ${plural(open.length, 'процедура', 'процедуры', 'процедур')}` : null,
    total ? `итого ${total}` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10, h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}
