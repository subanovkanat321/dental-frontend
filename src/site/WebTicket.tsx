import { useState } from 'react'

import { formatPhone } from '../lib/time'
import type { T, WebLang } from '../patient/i18n'
import { TicketPaper } from '../patient/TicketPaper'
import type { TicketData } from '../patient/ticketImage'
import { downloadTicket, ticketWhen } from '../patient/ticketWhen'
import type { WebBooked } from './web'

/**
 * Талон сразу после записи на сайте (владелец 2026-12-24: «записался — талон не открылся»): до этого он был только в
 * приложении пациента. Номера записи здесь нет: заявку шлют без входа, и ответ не должен отличаться у настоящей заявки и
 * у пойманного бота (WebBookingService). Имени и телефона пациента тоже нет — талон можно показать и переслать.
 */
export function WebTicket({ t, lang, booked: b }: { t: T; lang: WebLang; booked: WebBooked }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const data: TicketData = {
    clinic: b.clinicName ?? '',
    address: b.address,
    phones: b.phones?.map(formatPhone),
    title: t('webTicketTitle'),
    pending: t('webTicketPending'),
    when: ticketWhen(lang, b.startAt, b.endAt),
    doctorLabel: t('ticketDoctor'),
    doctor: b.doctorName,
    serviceLabel: t('ticketService'),
    service: b.serviceName,
    memo: t('webTicketMemo'),
    mapUrl: b.mapUrl,
    routeCaption: t('route'),
  }
  const save = async () => {
    setFailed(false)
    setBusy(true)
    try {
      // Рисование картинки нужно только по нажатию — не в первой загрузке страницы клиники
      const { ticketPng } = await import('../patient/ticketImage')
      downloadTicket(await ticketPng(data), 'tish-talon.png')
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="ticket-screen">
      <TicketPaper data={data} />
      <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}><span aria-hidden="true">⬇ </span>{t('ticketSave')}</button>
      {failed && <p className="error" role="alert">{t('ticketFailed')}</p>}
      {b.mapUrl && <a className="btn" href={b.mapUrl} target="_blank" rel="noopener noreferrer">🗺 {t('route')}</a>}
    </div>
  )
}
