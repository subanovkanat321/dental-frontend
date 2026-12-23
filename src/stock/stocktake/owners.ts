import type { Schemas } from '../../api/client'
import { isAssistant } from '../../lib/roles'

type Me = Schemas['BookingViewsMe']
export type OwnerChoice = { value: string; label: string; owner: 'ALL' | 'SHARED' | 'DOCTOR'; doctorId?: number }

/**
 * Чей склад можно считать при «своём складе у каждого врача» — то же правило, что на сервере (StockAccess): врач — свой
 * и общий; ассистент — общий и склады своих врачей; руководитель, регистратура и сотрудник без кресла — любой, в том
 * числе весь разом. Склад один на всех — выбирать не из чего (пусто). Сервер всё равно проверит.
 */
export function ownerChoices(me: Me): OwnerChoice[] {
  if (!me.clinic?.separateSupplies) return []
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const shared: OwnerChoice = { value: 'SHARED', label: 'Общий склад', owner: 'SHARED' }
  const stockOf = (d: (typeof doctors)[number]): OwnerChoice => ({
    value: `D${d.id}`, label: d.id === me.doctorId ? 'Мой склад' : `Склад: ${d.fullName ?? ''}`, owner: 'DOCTOR', doctorId: d.id,
  })
  if (isAssistant(me)) return [shared, ...doctors.filter((d) => me.assistantOf!.includes(d.id)).map(stockOf)]
  if (me.admin || me.reception || me.doctorId == null) {
    return [{ value: 'ALL', label: 'Весь склад клиники', owner: 'ALL' }, shared, ...doctors.map(stockOf)]
  }
  return [...doctors.filter((d) => d.id === me.doctorId).map(stockOf), shared]
}
