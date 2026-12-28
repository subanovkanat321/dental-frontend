import type { Schemas } from '../../api/client'
import { addDays, dateOf, timeOf, todayIn } from '../../lib/time'
import type { FindPreset } from '../FindScreen'
import { showsProgress } from '../care/progress'
import { bookingsOf, type Booking, type Me } from './model'
import { pastOf, type Checkup, type Past, type Smile } from './people'

type Plan = Schemas['PlanOffersPatientPlan']
type Papers = Schemas['PatientDocumentsView']

/** Что подставить в запись: услуга, врач, день и время; forName — записываем родственника. */
export type NextVisit = { preset: FindPreset; forName?: string }

/** Коррекция (активация) брекетов — в любом порядке слов. */
const BRACES = /брекет[^,+]*коррекц|коррекц[^,+]*брекет|активац[^,+]*брекет/i

/**
 * «Следующая коррекция брекетов»: визит прошёл, следующего нет — предложение «через месяц в это же время» (4 недели: тот же
 * день недели). Не серия на год: интервал решает врач, и график не забивают записями, на которые не придут.
 */
export function nextBraces(me: Me, smile: Smile | undefined, today = todayIn()): NextVisit | null {
  const bookings = bookingsOf(me)
  const last = pastOf(smile)
    .filter((v) => v.clinic.current)
    .filter((v) => (me.services ?? []).some((s) => s.id === v.serviceTypeId && BRACES.test(s.name ?? '')))
    // Давно не был — зовёт уже профосмотр и клиника, а не «в это же время»
    .filter((v) => dateOf(v.startAt!) >= addDays(today, -60))
    .filter((v) => (me.doctors ?? []).some((d) => d.id === v.doctorId))
    .find((v) => !bookings.some((b) => (v.self ? b.self !== false : b.patientName === v.patientName)))
  if (!last) return null
  let date = addDays(dateOf(last.startAt!), 28)
  while (date <= today) date = addDays(date, 7)
  // Дальше, чем открыта запись, не предлагаем
  if (date > addDays(today, me.daysAhead ?? 0)) return null
  return {
    preset: { serviceId: last.serviceTypeId!, doctorId: last.doctorId!, date, time: timeOf(last.startAt!) },
    forName: last.self ? undefined : last.patientName,
  }
}

/** План ждёт решения: согласия ещё нет, лечение по нему не начато, и цены в нём ещё действуют. */
export const planWaits = (plan: Plan, today = todayIn()) => !plan.agreedAt && !showsProgress(plan) && (!plan.validUntil || plan.validUntil >= today)

/** Что требует внимания пациента: по одной строке с кнопкой, самое срочное — первым. */
export type Attention =
  | { kind: 'deposit'; booking: Booking }
  | { kind: 'plan'; plan: Plan }
  | { kind: 'debt'; som: number; count: number }
  | { kind: 'braces'; next: NextVisit }
  | { kind: 'checkup'; checkup: Checkup }
  | { kind: 'rate'; visit: Past }

/**
 * «Важно» на главной: предоплата, план ждёт решения, долг, следующая коррекция брекетов, пора на осмотр, оценить приём. Чего не
 * загрузилось — о том молчим: главная работает и без этих ответов.
 */
export function attentionOf({ me, smile, plans, papers, today = todayIn() }: {
  me: Me; smile?: Smile; plans?: Plan[]; papers?: Papers; today?: string
}): Attention[] {
  const list: Attention[] = []
  for (const booking of bookingsOf(me)) {
    if (booking.depositStatus && booking.depositStatus !== 'RECEIVED' && booking.depositStatus !== 'REPORTED') list.push({ kind: 'deposit', booking })
  }
  for (const plan of plans ?? []) if (planWaits(plan, today)) list.push({ kind: 'plan', plan })
  const debts = (papers?.payments ?? []).filter((p) => p.debtSom > 0)
  if (debts.length) list.push({ kind: 'debt', som: debts.reduce((sum, p) => sum + p.debtSom, 0), count: debts.length })
  const next = nextBraces(me, smile, today)
  if (next) list.push({ kind: 'braces', next })
  for (const checkup of smile?.checkups ?? []) if (checkup.state === 'DUE' && checkup.canBook) list.push({ kind: 'checkup', checkup })
  const rate = pastOf(smile).find((v) => v.canRate)
  if (rate) list.push({ kind: 'rate', visit: rate })
  return list
}
