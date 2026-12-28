import { useState } from 'react'

import { upload, type Schemas } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { formatPhone } from '../lib/phone'
import { telegram } from '../lib/telegram'
import { TicketPaper } from './TicketPaper'
import type { T } from './i18n'
import { ticketPng, type TicketData } from './ticketImage'
import { downloadTicket, ticketWhen } from './ticketWhen'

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
  const data: TicketData = {
    clinic: clinic?.name ?? clinic?.brandName ?? '',
    address: clinic?.address,
    phones: clinic?.phones?.map(formatPhone),
    title: t('ticketTitle', { id: String(b.id) }),
    pending: b.status === 'REQUESTED' ? t('ticketPending') : null,
    when: ticketWhen(lang, b.startAt!, b.endAt),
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
        downloadTicket(png, `tish-talon-${b.id}.png`)
      }
    } catch {
      setNote('failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="screen pa-page ticket-screen">
      <TicketPaper data={data} />
      <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}><LineIcon name="download" size={18} />{t('ticketSave')}</button>
      {note === 'sent' && <p className="hint" role="status">{t('ticketSent')}</p>}
      {note === 'failed' && <p className="error" role="alert">{t('ticketFailed')}</p>}
      <button type="button" className="btn" onClick={onDone}>{t('ticketToBooking')}</button>
    </section>
  )
}
