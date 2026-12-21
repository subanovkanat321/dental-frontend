import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { download } from '../lib/download'
import { openLink, telegram } from '../lib/telegram'
import { isNativeApp } from '../native/native'
import type { T } from './i18n'
import { googleCalendarUrl } from './calendarLink'

type Booking = Schemas['BookingViewsBooking']
type Clinic = Schemas['BookingViewsMe']['clinic']

/** В Telegram и в приложении Tish скачать файл нельзя (окно не сохраняет blob) — там календарь открывается ссылкой Google. */
const fileWorks = () => !telegram() && !isNativeApp()

/**
 * «📅 В календарь» и «🗺 Как добраться» прямо на карточке записи (бэклог 2026-12-14, п. 9). Календарь: в браузере — файл
 * .ics с сервера (GET /api/patient/booking/calendar, вход тот же, в адресе только id записи) — его открывает календарь
 * телефона или компьютера; в Telegram и в приложении — Google Календарь ссылкой. «Как добраться» — 2ГИС клиники, если
 * клиника его указала. full — экран записи: подписи длиннее и ещё «Google Календарь» рядом с файлом.
 */
export function BookingLinks({ t, b, clinic, doctorName, full = false }: {
  t: T; b: Booking; clinic: Clinic; doctorName?: string | null; full?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ticketNote, setTicketNote] = useState<'sent' | 'failed' | null>(null)
  const google = () => openLink(googleCalendarUrl(t, b, clinic, doctorName))
  const toCalendar = () => {
    setFailed(false)
    if (!fileWorks()) {
      google()
      return
    }
    setBusy(true)
    download(`/api/patient/booking/calendar?appointmentId=${b.id}`, 'tish-zapis.ics')
      .catch(() => setFailed(true))
      .finally(() => setBusy(false))
  }
  // «Талон»: в браузере — PDF файлом; в Telegram файл со страницы не скачать — бот присылает его в чат; в приложении Tish — пока нет
  const ticket = () => {
    setTicketNote(null)
    setBusy(true)
    const done = telegram()
      ? unwrap(api.POST('/api/patient/booking/ticket/send', { params: { query: { appointmentId: b.id } } })).then(() => setTicketNote('sent'))
      : download(`/api/patient/booking/ticket?appointmentId=${b.id}`, 'tish-talon.pdf')
    done.catch(() => setTicketNote('failed')).finally(() => setBusy(false))
  }
  const canTicket = telegram() || fileWorks()
  return (
    <div className="booking-links">
      <button type="button" className="btn small" disabled={busy} onClick={toCalendar}>
        <span aria-hidden="true">📅 </span>{full ? t('addToCalendar') : t('toCalendar')}
      </button>
      {full && fileWorks() && <button type="button" className="btn small" onClick={google}>{t('googleCalendar')}</button>}
      {canTicket && b.status !== 'CANCELLED' && (
        <button type="button" className="btn small" disabled={busy} onClick={ticket}><span aria-hidden="true">🎫 </span>{t('ticket')}</button>
      )}
      {clinic?.mapUrl && (
        <button type="button" className="btn small" onClick={() => openLink(clinic.mapUrl!)}>
          <span aria-hidden="true">🗺 </span>{t('route')}
        </button>
      )}
      {failed && <p className="error" role="alert">{t('calendarFailed')}</p>}
      {ticketNote === 'sent' && <p className="hint small" role="status">{t('ticketSent')}</p>}
      {ticketNote === 'failed' && <p className="error" role="alert">{t('ticketFailed')}</p>}
    </div>
  )
}
