import { useState } from 'react'

import { upload, type Schemas } from '../api/client'
import { telegram } from '../lib/telegram'
import { timeOf } from '../lib/time'
import { whenAt } from './i18n'
import type { T } from './i18n'
import { ticketPng, type TicketData } from './ticketImage'

type Booking = Schemas['BookingViewsBooking']
type Clinic = Schemas['BookingViewsMe']['clinic']

/**
 * «Талон на приём» — открывается сразу после записи и по кнопке «🎫 Талон» у записи (владелец 2026-12-21): узкая карточка
 * «как фискальный чек» — клиника, номер, когда, к кому, зачем, памятка. Кнопка «Скачать» отдаёт ту же карточку КАРТИНКОЙ
 * (PNG, одним листом): в браузере — файл, в приложении Tish — окно «Поделиться», в Telegram картинку (файл со страницы
 * Telegram не сохраняет) присылает бот. Данные — из записи и клиники, которые уже в приложении; имени и телефона пациента
 * на талоне нет — его можно показать и переслать. PDF-версия остаётся на сервере (GET /api/patient/booking/ticket).
 */
export function TicketScreen({ t, lang, b, clinic, doctorName, onDone }: {
  t: T; lang: 'ru' | 'ky'; b: Booking; clinic: Clinic; doctorName?: string | null; onDone: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<'sent' | 'failed' | null>(null)
  const end = b.endAt ? timeOf(b.endAt) : null
  const data: TicketData = {
    clinic: clinic?.name ?? clinic?.brandName ?? '',
    address: clinic?.address,
    phones: clinic?.phones,
    title: t('ticketTitle', { id: String(b.id) }),
    pending: b.status === 'REQUESTED' ? t('ticketPending') : null,
    when: `${whenAt(lang, b.startAt!)}${end ? ` – ${end}` : ''}`,
    doctorLabel: t('ticketDoctor'),
    doctor: doctorName,
    serviceLabel: t('ticketService'),
    service: b.serviceName,
    memo: t('ticketMemo'),
    mapUrl: clinic?.mapUrl,
    routeCaption: t('route'),
  }
  const save = async () => {
    setNote(null)
    setBusy(true)
    try {
      const png = await ticketPng(data)
      if (telegram()) {
        const body = new FormData()
        body.append('file', png, `tish-talon-${b.id}.png`)
        await upload(`/api/patient/booking/ticket/send-image?appointmentId=${b.id}`, body)
        setNote('sent')
      } else {
        const url = URL.createObjectURL(png)
        const a = document.createElement('a')
        a.href = url
        a.download = `tish-talon-${b.id}.png`
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
    } catch {
      setNote('failed')
    } finally {
      setBusy(false)
    }
  }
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
      <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}><span aria-hidden="true">⬇ </span>{t('ticketSave')}</button>
      {note === 'sent' && <p className="hint" role="status">{t('ticketSent')}</p>}
      {note === 'failed' && <p className="error" role="alert">{t('ticketFailed')}</p>}
      <button type="button" className="btn" onClick={onDone}>{t('ticketToBooking')}</button>
    </section>
  )
}
