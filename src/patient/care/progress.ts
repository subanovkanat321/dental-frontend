import type { Schemas } from '../../api/client'

type Plan = Schemas['PlanOffersPatientPlan']

/** Прогресс показываем, когда лечение началось или пациент согласился: до этого «0 из 5» только пугает. */
export function showsProgress(plan: Plan): boolean {
  const p = plan.progress
  return !!p && p.total > 0 && (p.done > 0 || !!plan.agreedAt)
}
