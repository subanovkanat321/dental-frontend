import type { Schemas } from '../api/client'
import { mustSendToCashier } from '../lib/roles'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/** Вид блока оплаты (PaymentBox): сводка, формы, «К оплате на кассе», «Оплата не отмечена». */
export type PayView = 'show' | 'edit' | 'bill' | 'extra' | 'rest' | 'refund' | 'billed' | 'unpaid'

/** Виды блока, где открыта форма (её кнопка «Принять оплату» — уже «Сохранить»). */
export const PAY_FORMS: PayView[] = ['edit', 'bill', 'extra', 'rest', 'refund']

/** С чего блок откроется: регистратура со счётом с кассы — сразу форма оплаты; не оплачено — строка с кнопкой. */
export function initialPayView(a: Appointment, me: Me): PayView {
  if (a.paidSom == null && a.chargeSom == null && mustSendToCashier(me)) return 'bill'
  return a.paidSom != null ? 'show' : a.chargeSom != null && !me.reception ? 'billed' : a.chargeSom != null ? 'edit' : 'unpaid'
}
