import type { Schemas } from '../api/client'
import { somText } from './time'

type Debt = Schemas['PaymentQueryDebt']

/**
 * Долг пациента за несколько визитов одной оплатой (2026-12-10, владелец: «долг 6 тыс по нескольким визитам — принять
 * оплату даёт только 2 тыс»). Здесь — только подсказка в форме: раскладывает сумму сервер (POST /api/patients/{id}/pay,
 * тот же порядок: этот приём, дальше старые). Долги — GET /api/appointments/debts?patientId=…: сервер отдаёт только те,
 * что сотрудник видит, а значит, может принять (врачу — свои приёмы).
 */

/** Долги пациента по другим приёмам — старые первыми. */
export function otherDebts(debts: Debt[] | undefined, appointmentId: number): Debt[] {
  return (debts ?? [])
    .filter((d) => d.appointmentId !== appointmentId && d.debtSom > 0)
    .sort((x, y) => (x.startAt ?? '').localeCompare(y.startAt ?? ''))
}

/** Сколько куда ляжет: null — этот приём. */
export type SpreadPart = { appointmentId: number | null; startAt?: string; som: number }

/** Сумма по долгам: сначала этот приём (его долг), остальное — по другим визитам, старые первыми. */
export function spreadPlan(amount: number, ownDebt: number, others: Debt[]): SpreadPart[] {
  let left = Math.max(amount, 0)
  const plan: SpreadPart[] = []
  const own = Math.min(left, Math.max(ownDebt, 0))
  if (own > 0) plan.push({ appointmentId: null, som: own })
  left -= own
  for (const d of others) {
    if (left <= 0) break
    const som = Math.min(left, d.debtSom)
    plan.push({ appointmentId: d.appointmentId, startAt: d.startAt, som })
    left -= som
  }
  return plan
}

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', day: 'numeric', month: 'short' })

/** «2 000 сом — этот приём · 3 000 сом — приём 12 нояб». */
export function spreadText(plan: SpreadPart[]): string {
  return plan.map((p) => `${somText(p.som)} — ${p.appointmentId == null ? 'этот приём'
    : p.startAt ? `приём ${DAY_MONTH.format(new Date(p.startAt)).replace(/\./g, '')}` : 'другой приём'}`).join(' · ')
}
