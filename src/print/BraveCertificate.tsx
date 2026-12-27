import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useBack } from '../lib/back'
import { LOGO_TOOTH } from '../lib/logo'
import { CloseButton } from '../layout/SheetHead'
import { canPrint } from './paper'
import './brave.css'

type Appointment = Schemas['AppointmentView']
type Certificate = Schemas['BraveCertificatesCertificate']

/** «03.12.2026» — день приёма. */
const day = (iso: string) => iso.split('-').reverse().join('.')

/**
 * Сертификат «Смелый пациент» (V310 бэкенда) в карточке состоявшегося приёма ребёнка младше 12: «Распечатать» — лист A5 с
 * именем ребёнка (можно поправить), клиникой и днём; «Отправить родителю» — в бот, если родитель там есть. Сервер сам решает,
 * кому предлагать (offer): взрослым и во взрослой клинике блока нет.
 */
export function BraveDocs({ appointment: a }: { appointment: Appointment }) {
  const cert = useQuery({
    queryKey: ['brave', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/brave', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const [printing, setPrinting] = useState(false)
  const send = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/brave/send', { params: { path: { id: a.id } } })),
  })
  if (!cert.data?.offer) return null
  const c = cert.data
  return (
    <div className="doc-box brave-box">
      <p className="line-edit"><span>🏅 Сертификат «Смелый пациент» — для {c.firstName}</span></p>
      <div className="doc-actions">
        <button type="button" className="btn small" onClick={() => setPrinting(true)}>🖨 Распечатать</button>
        {c.canSend && (
          <button type="button" className="btn small" disabled={send.isPending || send.isSuccess} onClick={() => send.mutate()}>
            {send.isSuccess ? '✓ Отправлено родителю' : 'Отправить родителю'}
          </button>
        )}
      </div>
      {!c.canSend && <p className="hint small">Родителя нет в боте — сертификат можно распечатать и вручить.</p>}
      {send.error && <p className="error" role="alert">{send.error.code === 'not-delivered' ? 'Не доставлено: родителя нет в боте' : send.error.message}</p>}
      {printing && <BraveSheet cert={c} onClose={() => setPrinting(false)} />}
    </div>
  )
}

/** Лист A5 (альбомный) поверх CRM — как PrintSheet: в адресе ни имени, ни id; открылся — окно печати. */
function BraveSheet({ cert, onClose }: { cert: Certificate; onClose: () => void }) {
  const [name, setName] = useState(cert.firstName)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    document.body.classList.add('printing')
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    const timer = canPrint() ? window.setTimeout(() => window.print(), 400) : 0
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('printing')
    }
  }, [])
  return createPortal(
    <div className="print-root" role="dialog" aria-label="Печать: Смелый пациент">
      <style>{'@media print { @page { size: A5 landscape; margin: 0 } }'}</style>
      <div className="print-toolbar">
        <h2>Смелый пациент</h2>
        <label className="field brave-name-field"><span>Имя на сертификате</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        {canPrint() && <button type="button" className="btn primary" onClick={() => window.print()}>🖨 Печать</button>}
        <CloseButton className="print-x" onClick={onClose} />
      </div>
      <article className="brave-sheet" aria-label="Сертификат «Смелый пациент»">
        <div className="brave-frame">
          <img className="brave-tooth" src={LOGO_TOOTH} alt="" width={85} height={120} />
          <p className="brave-kicker">Сертификат</p>
          <h1 className="brave-title">Смелый пациент</h1>
          <p className="brave-for">вручается</p>
          <p className="brave-child">{name.trim() || cert.firstName}</p>
          <p className="brave-why">за храбрость на приёме у стоматолога</p>
          <div className="brave-foot">
            <span>{day(cert.date)}</span>
            <span className="brave-stars" aria-hidden="true">★ ★ ★</span>
            <span>{cert.clinicName}</span>
          </div>
        </div>
      </article>
    </div>,
    document.body,
  )
}
