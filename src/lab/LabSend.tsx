import { useState, type FormEvent } from 'react'

import type { Schemas } from '../api/client'
import { copyText } from '../lib/clipboard'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { draftOf, useSaveOrder, useVisits, type LabOrder } from './api'
import { Sheet } from './LabOrderDialog'
import { clinicName, fittingText, orderText, technicianPhone } from './text'

type Me = Schemas['BookingViewsMe']

/**
 * Заказ-наряд технику: текст на виду (видно, что уйдёт) и «Отправить технику в WhatsApp» — WhatsApp лаборатории с этим
 * текстом. У лаборатории нет номера — «Скопировать текст» (вставить в чат с техником самим). Текст собирает браузер
 * (lab/text.ts → orderText): имя пациента не уходит ни на сервер, ни в адрес CRM.
 */
export function SendToTechnician({ order, me }: { order: LabOrder; me: Me }) {
  const text = orderText(order, clinicName(me))
  const phone = technicianPhone(order)
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = phone ? whatsappUrl(phone, text) : null
  return (
    <div className="lab-send">
      <pre className="lab-send-text" aria-label="Текст заказа технику">{text}</pre>
      <div className="row lab-send-actions">
        {url ? (
          <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer" onClick={inTelegram(url)}>
            Отправить технику в WhatsApp
          </a>
        ) : (
          <p className="hint small">У «{order.labName}» нет номера WhatsApp — скопируйте текст и отправьте технику сами.</p>
        )}
        <button type="button" className={url ? 'btn' : 'btn primary'} onClick={() => void copyText(text).then(setCopied)}>
          {copied ? 'Скопировано' : 'Скопировать текст'}
        </button>
      </div>
      {copied === false && <p className="error" role="alert">Не скопировалось — выделите текст выше и скопируйте вручную.</p>}
    </div>
  )
}

/** «⋯ → Отправить технику в WhatsApp» у работы в списке: тот же заказ-наряд, отдельным окном. */
export function SendDialog({ order, me, onClose }: { order: LabOrder; me: Me; onClose: () => void }) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onClose()
  }
  return (
    <Sheet title={`Технику: ${order.work}`} onClose={onClose} onSubmit={submit} className="lab-send-sheet">
      <SendToTechnician order={order} me={me} />
      <div className="confirm-actions">
        <button type="submit" className="btn">Готово</button>
      </div>
    </Sheet>
  )
}

/**
 * «Пришла» — а примерки впереди нет (2026-12-03, аудит: предупреждение о примерке работало, только если приём выбрали
 * при заказе). Есть будущие приёмы пациента — «Сделать примеркой приём <дата>» (тот же PUT заказа с приёмом); нет —
 * «Записать на примерку»: новая запись с этим пациентом и врачом заказа (onBook). Примерка уже впереди — окна нет
 * (решает тот, кто открывает: {@link hasFutureFitting}).
 */
export function FittingPrompt({ order, onBook, onClose }: {
  order: LabOrder
  onBook?: (patientId: number, doctorId: number) => void
  onClose: () => void
}) {
  const visits = useVisits(order.patientId)
  const save = useSaveOrder()
  const list = visits.data ?? []
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onClose()
  }
  const link = (appointmentId: number) => save.mutate({ id: order.id, body: draftOf(order, { fittingAppointmentId: appointmentId }) },
    { onSuccess: onClose })
  return (
    <Sheet title="Работа пришла" onClose={onClose} onSubmit={submit} className="lab-fitting">
      <p>{order.work} — {order.patientName}</p>
      {visits.isPending && <p className="hint">Ищем приёмы пациента…</p>}
      {visits.isSuccess && list.length === 0 && (
        <p className="lab-fitting-ask">Работа пришла — записать пациента на примерку?</p>
      )}
      {list.length > 0 && (
        <div className="lab-fitting-visits" role="group" aria-label="Будущие приёмы пациента">
          <p className="lab-fitting-ask">У пациента есть приём — сделать его примеркой?</p>
          {list.slice(0, 3).map((v) => (
            <button key={v.appointmentId} type="button" className="btn" disabled={save.isPending} onClick={() => link(v.appointmentId)}>
              Сделать примеркой приём {fittingText(v.startAt)}{v.doctorId !== order.doctorId ? ` — ${v.doctorName}` : ''}
            </button>
          ))}
        </div>
      )}
      {(save.error ?? visits.error) && <p className="error" role="alert">{(save.error ?? visits.error)!.message}</p>}
      <div className="confirm-actions">
        <button type="submit" className="btn">Не сейчас</button>
        {onBook && visits.isSuccess && (
          <button type="button" className={list.length ? 'btn' : 'btn primary'} onClick={() => { onClose(); onBook(order.patientId, order.doctorId) }}>
            {list.length ? 'Новая запись на примерку' : 'Записать на примерку'}
          </button>
        )}
      </div>
    </Sheet>
  )
}
