import type { Schemas } from '../api/client'

type Patient = Schemas['PatientView']
type Me = Schemas['BookingViewsMe']
export type Reason = NonNullable<Schemas['NoBooking']['reason']>

/** Причины «Не записывать» (V353 бэкенда, NoBooking.Reason). */
export const NO_BOOKING_REASONS: [Reason, string][] = [['RUDE', 'грубил'], ['NO_PAY', 'не платит'], ['OTHER', 'другое']]

/** «⛔ Не записывать: не платит — долг с весны»; отметки нет — null. Только сотрудникам: пациент причину не видит. */
export function noBookingText(p: Pick<Patient, 'noBooking'> | undefined | null): string | null {
  const nb = p?.noBooking
  if (!nb?.reason) return null
  const reason = NO_BOOKING_REASONS.find(([r]) => r === nb.reason)?.[1] ?? ''
  const head = nb.reason === 'OTHER' && nb.note ? nb.note : reason
  return `⛔ Не записывать: ${head}${nb.reason !== 'OTHER' && nb.note ? ` — ${nb.note}` : ''}`
}

/** Ставят и снимают руководитель и регистратура (как ВИП и метки). */
export const canSetNoBooking = (me: Me) => Boolean(me.admin || me.reception)
