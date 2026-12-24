import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { whenAt, type T, type WebLang } from './i18n'

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']

/** Что подставить в запись: услуга, врач, день и время; forName — записываем родственника. */
export type NextVisit = { preset: { serviceId: number; doctorId: number; date: string; time: string }; forName?: string }

/** Коррекция (активация) брекетов — в любом порядке слов. */
const BRACES = /брекет[^,+]*коррекц|коррекц[^,+]*брекет|активац[^,+]*брекет/i

/**
 * «Следующая коррекция брекетов»: визит прошёл, следующего нет — одна кнопка «через месяц в это же время» (4 недели: тот же
 * день недели). Не серия на год: интервал решает врач, и график не забивают записями, на которые не придут. После
 * приёма, а не до: предстоящая запись у человека может быть только одна.
 */
export function NextBraces({ t, lang, me, bookings, onBook }: {
  t: T; lang: WebLang; me: Me; bookings: Booking[]; onBook: (next: NextVisit) => void
}) {
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const today = todayIn()
  const visits = (smile.data?.clinics ?? []).find((c) => c.current)?.visits ?? []
  const last = visits
    .filter((v) => (me.services ?? []).some((s) => s.id === v.serviceTypeId && BRACES.test(s.name ?? '')))
    // Давно не был — зовёт уже профосмотр и клиника, а не «в это же время»
    .filter((v) => dateOf(v.startAt!) >= addDays(today, -60))
    .filter((v) => (me.doctors ?? []).some((d) => d.id === v.doctorId))
    .filter((v) => !bookings.some((b) => (v.self ? b.self !== false : b.patientName === v.patientName)))
    .sort((a, b) => b.startAt!.localeCompare(a.startAt!))[0]
  if (!last) return null
  let date = addDays(dateOf(last.startAt!), 28)
  while (date <= today) date = addDays(date, 7)
  const time = timeOf(last.startAt!)
  // Дальше, чем открыта запись, не предлагаем
  if (date > addDays(today, me.daysAhead ?? 0)) return null
  const next: NextVisit = {
    preset: { serviceId: last.serviceTypeId!, doctorId: last.doctorId!, date, time },
    forName: last.self ? undefined : last.patientName,
  }
  return (
    <div className="booking-card next-braces">
      <p className="big"><span aria-hidden="true">🔧 </span>{t('bracesNext')}</p>
      <p>{last.self ? '' : `${last.patientName} · `}{whenAt(lang, `${date}T${time}:00+06:00`)}</p>
      <button type="button" className="btn primary" onClick={() => onBook(next)}>{t('bracesBook')}</button>
    </div>
  )
}
