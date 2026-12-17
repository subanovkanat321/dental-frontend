import type { Schemas } from '../api/client'
import type { T } from './i18n'

type Booking = Schemas['BookingViewsBooking']
type Clinic = Schemas['BookingViewsMe']['clinic']

/** 2026-12-20T04:00:00Z → 20261220T040000Z: время для Google Календаря, в UTC. */
const googleTime = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/**
 * Ссылка «Google Календарь» на запись. В адресе — только то, что и так видно всем: «Стоматолог · клиника», время, адрес
 * клиники и врач. Ни имени пациента, ни услуги (она бывает медицинской), ни телефона: адрес остаётся в истории браузера.
 */
export function googleCalendarUrl(t: T, b: Booking, clinic: Clinic, doctorName?: string | null): string {
  const clinicName = clinic?.brandName || clinic?.name || ''
  const start = googleTime(b.startAt!)
  // Старый сервер без endAt — полчаса: событие в календаре всё равно нужно
  const end = googleTime(b.endAt ?? new Date(new Date(b.startAt!).getTime() + 30 * 60_000).toISOString())
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: clinicName ? `${t('calendarEvent')} · ${clinicName}` : t('calendarEvent'),
    dates: `${start}/${end}`,
    details: [doctorName ? t('calendarDoctor', { name: doctorName }) : '', t('calendarMore')].filter(Boolean).join('\n'),
  })
  const location = clinic?.address || clinicName
  if (location) params.set('location', location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
