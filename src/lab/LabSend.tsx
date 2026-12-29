import { useEffect, useState, type FormEvent } from 'react'

import type { Schemas } from '../api/client'
import { canShareFile, save, usePdf } from '../print/sheetFiles'
import { copyText } from '../lib/clipboard'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { draftOf, labPdf, useLabLink, useLabs, useSaveOrder, useVisits, type LabOrder } from './api'
import { Sheet } from './LabOrderDialog'
import { clinicName, fittingText, orderText, technicianPhone, telegramShareUrl, tishInvite } from './text'

type Me = Schemas['BookingViewsMe']

/**
 * Заказ-наряд технику: текст на виду (видно, что уйдёт) и «Отправить технику в WhatsApp» — WhatsApp лаборатории с этим
 * текстом. У лаборатории нет номера — «Скопировать текст» (вставить в чат с техником самим). «✈️ В Telegram» — окно
 * Telegram «Переслать» с тем же текстом (лабораторию выбирают в списке чатов), «📄 PDF наряда» — лист для печати или
 * вложения. Текст собирает браузер (lab/text.ts → orderText): пациент — только кодом наряда; в конце — ссылка лаборатории
 * (url), если она есть, и приглашение в Tish, если лаборатории там ещё нет.
 */
export function SendToTechnician({ order, me, url: link }: { order: LabOrder; me: Me; url?: string | null }) {
  // И убранные из списка: старый наряд мог уйти лаборатории, которой в справочнике уже нет
  const labs = useLabs(true)
  const invite = labs.data ? tishInvite(labs.data.find((l) => l.id === order.labId)) : ''
  const text = orderText(order, clinicName(me), new Date(), link, invite)
  const phone = technicianPhone(order)
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = phone ? whatsappUrl(phone, text) : null
  return (
    <div className="lab-send">
      <pre className="lab-send-text" aria-label="Текст заказа технику">{text}</pre>
      {invite && <p className="hint small">Этой лаборатории ещё нет в Tish, поэтому внизу письма — приглашение. Зарегистрируется — оно пропадёт само.</p>}
      <div className="row lab-send-actions">
        {url ? (
          <a className="btn primary" data-tone="wa" href={url} target="_blank" rel="noopener noreferrer" onClick={inTelegram(url)}>
            Отправить технику в WhatsApp
          </a>
        ) : (
          <p className="hint small">У «{order.labName}» нет номера WhatsApp — скопируйте текст и отправьте технику сами.</p>
        )}
        <a className="btn" href={telegramShareUrl(text, link)} target="_blank" rel="noopener noreferrer"
          onClick={inTelegram(telegramShareUrl(text, link))}>✈️ В Telegram</a>
        <button type="button" className={url ? 'btn' : 'btn primary'} onClick={() => void copyText(text).then(setCopied)}>
          {copied ? 'Скопировано' : 'Скопировать текст'}
        </button>
        <OrderPdf order={order} />
      </div>
      {copied === false && <p className="error" role="alert">Не скопировалось — выделите текст выше и скопируйте вручную.</p>}
    </div>
  )
}

/**
 * «📄 PDF наряда» (2026-12-17): лист A4 для лаборатории — тот же наряд, пациент только кодом, без цены. Грузим сразу при
 * показе: «Поделиться» (телефон: WhatsApp, Telegram лаборатории) браузер разрешает только прямо по нажатию; на компьютере —
 * «Скачать». Имя файла — номер наряда.
 */
function OrderPdf({ order }: { order: LabOrder }) {
  const fileName = `naryad-${order.number}.pdf`
  const pdf = usePdf({ fileName, load: () => labPdf(order.id) }, String(order.id))
  if (pdf.error) return <p className="error small" role="alert">PDF не получился: {pdf.error}</p>
  if (!pdf.ready) return <span className="hint small">Готовим PDF…</span>
  const ready = pdf.ready
  if (canShareFile(ready.file)) {
    return <button type="button" className="btn" onClick={() => void navigator.share({ files: [ready.file], title: `Наряд № ${order.number}` }).catch(() => undefined)}>📄 PDF наряда</button>
  }
  return <button type="button" className="btn" onClick={() => save(ready.url, fileName)}>📄 PDF наряда</button>
}

/**
 * «⋯ → Отправить технику в WhatsApp» / «Новая ссылка для лаборатории» у работы в списке: тот же заказ-наряд, отдельным
 * окном, с новой ссылкой (секрет хранится только хешем — старую ссылку показать нельзя, она перестаёт открываться).
 * Адрес сайта не настроен на сервере (409) — заказ-наряд без ссылки, как раньше.
 */
export function SendDialog({ order, me, onClose, mode = 'wa' }: {
  order: LabOrder
  me: Me
  onClose: () => void
  /** link — «Ссылка лаборатории»: только ссылка и «Скопировать ссылку» (переслать самим), без текста наряда */
  mode?: 'wa' | 'link'
}) {
  const link = useLabLink()
  const { mutate } = link
  useEffect(() => {
    mutate(order.id)
  }, [mutate, order.id])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onClose()
  }
  return (
    <Sheet title={mode === 'link' ? `Ссылка лаборатории: наряд № ${order.number}` : `Технику: ${order.work}`} onClose={onClose} onSubmit={submit}
      className="lab-send-sheet">
      {link.isPending ? <p className="hint">Готовим ссылку для лаборатории…</p> : mode === 'link' ? (
        <LinkOnly url={link.data?.url} error={link.error?.message} />
      ) : (
        <>
          {link.data && <p className="hint small">Ссылка новая — прежняя больше не открывается. По ней лаборатория отметит статус, срок и сумму; пациента она не видит.</p>}
          {link.error && <p className="hint small">Ссылку не сделать: {link.error.message}</p>}
          <SendToTechnician order={order} me={me} url={link.data?.url} />
        </>
      )}
      <div className="confirm-actions">
        <button type="submit" className="btn">Готово</button>
      </div>
    </Sheet>
  )
}

/** Новая ссылка лаборатории на виду и «Скопировать ссылку»: прежняя больше не открывается. */
function LinkOnly({ url, error }: { url?: string; error?: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  if (!url) return <p className="hint small">Ссылку не сделать{error ? `: ${error}` : ''}</p>
  return (
    <div className="lab-send">
      <p className="hint small">Ссылка новая — прежняя больше не открывается. По ней лаборатория видит наряд и отмечает статус, срок и сумму; пациента она не видит.</p>
      <div className="field"><input className="lab-link-url" readOnly value={url} aria-label="Ссылка для лаборатории" onFocus={(e) => e.currentTarget.select()} /></div>
      <div className="row lab-send-actions">
        <button type="button" className="btn primary" onClick={() => void copyText(url).then(setCopied)}>{copied ? 'Скопировано' : 'Скопировать ссылку'}</button>
      </div>
      {copied === false && <p className="error" role="alert">Не скопировалось — выделите ссылку и скопируйте вручную.</p>}
    </div>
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
