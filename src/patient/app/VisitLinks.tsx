import { useState } from 'react'

import { download } from '../../lib/download'
import { openLink, telegram } from '../../lib/telegram'
import { isNativeApp } from '../../native/native'
import { googleCalendarUrl } from '../calendarLink'
import type { T } from '../i18n'
import type { Booking, Me } from './model'
import { PaAction } from './ui'

/** В Telegram и в приложении Tish скачать файл нельзя (окно не сохраняет blob) — там календарь открывается ссылкой Google. */
const fileWorks = () => !telegram() && !isNativeApp()

/**
 * «Талон», «В календарь» и «Как добраться» — у ближайшего приёма и на экране приёма (бэклог 2026-12-14, п. 9). Календарь: в
 * браузере — файл .ics с сервера (вход тот же, в адресе только номер записи), его открывает календарь телефона или компьютера; в
 * Telegram и в приложении — Google Календарь ссылкой. «Как добраться» — 2ГИС клиники, если она его указала. full — экран приёма:
 * рядом с файлом ещё и «Google Календарь».
 */
export function VisitLinks({ t, b, clinic, doctorName, full = false, onTicket }: {
  t: T; b: Booking; clinic: Me['clinic']; doctorName?: string | null; full?: boolean; onTicket: () => void
}) {
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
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
  return (
    <div className="pa-actions pa-visit-links">
      <PaAction icon="ticket" onClick={onTicket}>{t('ticket')}</PaAction>
      <PaAction icon="calendar" disabled={busy} onClick={toCalendar}>{t('toCalendar')}</PaAction>
      {full && fileWorks() && <PaAction icon="calendar" onClick={google}>{t('googleCalendar')}</PaAction>}
      {clinic?.mapUrl && <PaAction icon="pin" onClick={() => openLink(clinic.mapUrl!)}>{t('route')}</PaAction>}
      {failed && <p className="error" role="alert">{t('calendarFailed')}</p>}
    </div>
  )
}
