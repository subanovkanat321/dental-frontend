import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { download } from '../lib/download'
import { telegram } from '../lib/telegram'
import { isNativeApp } from '../native/native'
import { timeOf } from '../lib/time'
import { whenAt } from './i18n'
import type { T } from './i18n'

type Booking = Schemas['BookingViewsBooking']
type Clinic = Schemas['BookingViewsMe']['clinic']

/** Файл со страницы не сохранить в Telegram и в приложении Tish: там талон присылает бот (Telegram) или кнопки нет (приложение). */
const canSave = () => telegram() || !isNativeApp()

/**
 * «Талон на приём» сразу после записи (владелец 2026-12-21): узкая карточка «как фискальный чек» — клиника, номер, когда,
 * к кому, зачем, памятка. Одна кнопка «Скачать талон»: в браузере — PDF-лента файлом, в Telegram — бот присылает его в чат
 * (файл со страницы Telegram не сохраняет). Данные — из записи и клиники, которые уже в приложении; имени и телефона
 * пациента на талоне нет — его можно показать и переслать.
 */
export function TicketScreen({ t, lang, b, clinic, doctorName, onDone }: {
  t: T; lang: 'ru' | 'ky'; b: Booking; clinic: Clinic; doctorName?: string | null; onDone: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<'sent' | 'failed' | null>(null)
  const save = () => {
    setNote(null)
    setBusy(true)
    const done = telegram()
      ? unwrap(api.POST('/api/patient/booking/ticket/send', { params: { query: { appointmentId: b.id } } })).then(() => setNote('sent'))
      : download(`/api/patient/booking/ticket?appointmentId=${b.id}`, `tish-talon-${b.id}.pdf`)
    done.catch(() => setNote('failed')).finally(() => setBusy(false))
  }
  const end = b.endAt ? timeOf(b.endAt) : null
  return (
    <section className="screen ticket-screen">
      <div className="ticket" role="group" aria-label={t('ticketTitle', { id: String(b.id) })}>
        <p className="ticket-clinic">{clinic?.name ?? clinic?.brandName ?? ''}</p>
        {clinic?.address && <p className="ticket-small">{clinic.address}</p>}
        {clinic?.phones && clinic.phones.length > 0 && <p className="ticket-small">{clinic.phones.join(', ')}</p>}
        <hr className="ticket-rule" />
        <h2 className="ticket-title">{t('ticketTitle', { id: String(b.id) })}</h2>
        {b.status === 'REQUESTED' && <p className="ticket-small">{t('ticketPending')}</p>}
        <p className="ticket-when">{whenAt(lang, b.startAt!)}{end ? ` – ${end}` : ''}</p>
        {doctorName && <p><b>{t('ticketDoctor')}:</b> {doctorName}</p>}
        {b.serviceName && <p><b>{t('ticketService')}:</b> {b.serviceName}</p>}
        <hr className="ticket-rule" />
        <p className="ticket-small">{t('ticketMemo')}</p>
      </div>
      {canSave() && (
        <button type="button" className="btn primary" disabled={busy} onClick={save}><span aria-hidden="true">⬇ </span>{t('ticketSave')}</button>
      )}
      {note === 'sent' && <p className="hint" role="status">{t('ticketSent')}</p>}
      {note === 'failed' && <p className="error" role="alert">{t('ticketFailed')}</p>}
      <button type="button" className="btn" onClick={onDone}>{t('ticketToBooking')}</button>
    </section>
  )
}
