import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { ActSheet, ReceiptSheet } from '../print/VisitDocs'
import { PrintSheet } from '../print/PrintSheet'
import { docNumber } from '../print/paper'
import { ask } from '../lib/confirm'
import { useBack } from '../lib/back'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { somText } from '../lib/time'
import { canalsText } from './canals'
import { Thumb } from './Thumb'
import { stateText } from './toothStates'
import { dmy, whatText, whoText, type HistoryItem } from './toothHistoryText'
import { PatientHistory } from './PatientHistory'
import './toothHistory.css'

type Card = Schemas['ToothHistoryCard']
type Event = Schemas['ToothHistoryEvent']
type FileRef = Schemas['ToothHistoryFileRef']
type Link = Schemas['ToothHistoryLink']

/**
 * «История зуба 36» (V340 бэкенда) — кнопка в окне зуба (медкарта и приём): раскрывает хронологию зуба. Сервер решает
 * всё: права (кто видит медкарту), суммы (кто видит деньги приёма), снимки дня приёма. Медданные — только на экране:
 * в адрес, консоль и localStorage не пишем.
 *
 * @param phone телефон пациента или представителя — для «Ссылкой в WhatsApp»; нет — только QR
 */
export function ToothHistoryButton({ patientId, number, phone }: { patientId: number; number: number; phone?: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="tooth-history-wrap">
      <button type="button" className="btn small" aria-expanded={open} onClick={() => setOpen(!open)}>
        История зуба {number} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && <ToothHistoryPanel patientId={patientId} number={number} phone={phone} />}
    </div>
  )
}

export function ToothHistoryPanel({ patientId, number, phone }: { patientId: number; number: number; phone?: string | null }) {
  const card = useQuery({
    queryKey: ['tooth-history', patientId, number],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth/{number}/history', { params: { path: { patientId, number } } })),
    retry: false,
  })
  const [showing, setShowing] = useState(false)
  if (card.isPending) return <p className="hint small">Загружаем историю…</p>
  if (card.error) return <p className="error small" role="alert">{card.error.message}</p>
  const c: Card = card.data
  return (
    <section className="tooth-history" aria-label={`История зуба ${number}`}>
      <div className="tooth-history-head">
        <h3>История зуба {number}</h3>
        {c.events.length > 0 && <button type="button" className="btn small" onClick={() => setShowing(true)}>Показать пациенту</button>}
      </div>
      {c.firstVisit && !c.firstVisit.marked && (
        <p className="hint small">Первичный приём {dmy(c.firstVisit.startAt)}{c.firstVisit.doctorName ? `, д-р ${c.firstVisit.doctorName}` : ''}: зуб не отмечали.</p>
      )}
      {c.before && (
        <p className="hint small">
          До первой отметки в приёме на карте было: {stateText(number, c.before.state, c.before.surfaces, c.before.endo).toLowerCase()}
          {c.before.doneElsewhere ? ' (сделано не у нас)' : ''}.
        </p>
      )}
      {c.events.length === 0 ? (
        <p className="hint">По этому зубу записей пока нет: ни в приёмах, ни правок карты.</p>
      ) : (
        <ol className="tooth-history-list">
          {c.events.map((e, i) => <EventRow key={`${e.kind}-${e.appointmentId ?? i}-${e.at}`} number={number} event={e} patientId={patientId} />)}
        </ol>
      )}
      {c.files.length > 0 && (
        <div className="tooth-history-files">
          <p className="hint small">Снимки, где в подписи есть зуб {number}:</p>
          <Files patientId={patientId} files={c.files} />
        </div>
      )}
      {showing && <PatientShow patientId={patientId} number={number} phone={phone} onClose={() => setShowing(false)} />}
    </section>
  )
}

function EventRow({ number, event: e, patientId }: { number: number; event: Event; patientId: number }) {
  const item: HistoryItem = { ...e, doctorName: e.kind === 'VISIT' ? e.doctorName : e.authorName }
  const who = whoText(item)
  const canals = canalsText(e.canals)
  // Отметку поставил не врач приёма (админ, коллега) — видно, кто
  const marker = e.kind === 'VISIT' && e.authorName && e.authorName !== e.doctorName ? `отметил(а) ${e.authorName}` : ''
  return (
    <li className={e.doneElsewhere ? 'elsewhere' : undefined}>
      <div className="th-date">
        <b>{dmy(e.at)}</b>
        {e.firstVisit && <span className="th-tag">первичный приём</span>}
        {e.doneElsewhere && <span className="th-tag th-before">было до нас</span>}
      </div>
      <p className="th-what">{whatText(number, item)}</p>
      {(who || marker || canals) && <p className="hint small">{[who, marker, canals].filter(Boolean).join(' · ')}</p>}
      {e.note && <p className="hint small th-note">Заметка врача: {e.note}</p>}
      {e.money && e.appointmentId != null && <Proof appointmentId={e.appointmentId} money={e.money} />}
      {e.files.length > 0 && <Files patientId={patientId} files={e.files} />}
    </li>
  )
}

/** Оплата и документы приёма: «Оплачено 2 000 сом · Квитанция № 000012 — Просмотр · Акт — Просмотр». */
function Proof({ appointmentId, money: m }: { appointmentId: number; money: Schemas['ToothHistoryMoney'] }) {
  const [doc, setDoc] = useState<'RECEIPT' | 'ACT' | null>(null)
  return (
    <p className="th-proof small">
      <span className={m.paidSom > 0 ? 'tone-ok' : undefined}>{m.paidSom > 0 ? `Оплачено ${somText(m.paidSom)}` : 'Не оплачено'}</span>
      {m.debtSom > 0 && <span className="th-debt"> · долг {somText(m.debtSom)}</span>}
      {/* Квитанция — когда есть оплата или выданный номер; акт — только выданный (V340: «акт, если есть») */}
      {(m.paidSom > 0 || m.receiptNumber != null) && (
        <span className="th-doc"> · Квитанция{m.receiptNumber != null ? ` ${docNumber(m.receiptNumber)}` : ''}{' '}
          <button type="button" className="link" onClick={() => setDoc('RECEIPT')}>Просмотр</button></span>
      )}
      {m.actNumber != null && (
        <span className="th-doc"> · Акт {docNumber(m.actNumber)}{' '}
          <button type="button" className="link" onClick={() => setDoc('ACT')}>Просмотр</button></span>
      )}
      {doc && <DocView appointmentId={appointmentId} kind={doc} onClose={() => setDoc(null)} />}
    </p>
  )
}

/** Квитанция или акт приёма листом — тот же, что в карточке приёма (права на деньги проверяет сервер). */
function DocView({ appointmentId: id, kind, onClose }: { appointmentId: number; kind: 'RECEIPT' | 'ACT'; onClose: () => void }) {
  const receipt = useQuery({
    queryKey: ['receipt-view', id, kind],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/receipt', { params: { path: { id }, query: { kind } } })),
    retry: false,
  })
  if (receipt.error) return <span className="error small" role="alert"> {receipt.error.message}</span>
  if (!receipt.data) return <span className="hint small"> …</span>
  const r = receipt.data
  const act = kind === 'ACT'
  return (
    <PrintSheet title={act ? 'Акт выполненных работ' : 'Квитанция об оплате'} formats={!act} onClose={onClose}>
      {(format) => (act ? <ActSheet r={r} /> : <ReceiptSheet r={r} narrow={format === 'receipt'} />)}
    </PrintSheet>
  )
}

function Files({ patientId, files }: { patientId: number; files: FileRef[] }) {
  const open = async (f: FileRef) => {
    const blob = await fetchBlob(`/api/patients/${patientId}/files/${f.id}`)
    window.open(URL.createObjectURL(blob), '_blank', 'noopener')
  }
  return (
    <ul className="files th-files" aria-label="Снимки и фото">
      {files.map((f) => (
        <li key={f.id}>
          <button type="button" className="file" onClick={() => void open(f)} aria-label={`Открыть: ${f.caption ?? 'снимок'} от ${f.day.split('-').reverse().join('.')}`}>
            <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />
          </button>
          <span className="hint small">{f.caption ?? (f.kind === 'PHOTO' ? 'Фото' : 'Снимок')}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * «Показать пациенту»: крупно на весь экран, только факты — даты, что сделано, кем, «было до нас», оплаты (суммы — по
 * правам того, кто показывает). Без заметок врача, каналов и снимков. Отсюда же — ссылка /t#… в WhatsApp или QR.
 */
function PatientShow({ patientId, number, phone, onClose }: { patientId: number; number: number; phone?: string | null; onClose: () => void }) {
  const view = useQuery({
    queryKey: ['tooth-history-patient', patientId, number],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth/{number}/history/patient', { params: { path: { patientId, number } } })),
    retry: false,
  })
  const [mode, setMode] = useState<'view' | 'whatsapp' | 'qr'>('view')
  const [status, setStatus] = useState('')
  const link = useMutation<Link, ApiError, 'whatsapp' | 'qr'>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/teeth/{number}/history/link', { params: { path: { patientId, number } } })),
    onSuccess: (_, how) => setMode(how),
  })
  const revoke = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/teeth/{number}/history/link', { params: { path: { patientId, number } } })),
    onSuccess: () => {
      setStatus('Ссылки отозваны — больше не откроются')
      setMode('view')
    },
  })
  const closeBtn = useRef<HTMLButtonElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
    }
  }, [])
  const data = link.data
  return createPortal(
    <div className="tooth-show" role="dialog" aria-modal="true" aria-label={`История зуба ${number} — для пациента`}>
      <div className="tooth-show-bar">
        <button ref={closeBtn} type="button" className="btn" onClick={onClose}>✕ Закрыть</button>
      </div>
      {view.error && <p className="error" role="alert">{view.error.message}</p>}
      {view.data && mode === 'view' && <PatientHistory view={view.data} />}
      {mode === 'whatsapp' && data && phone && (
        <div className="tooth-show-send">
          <p className="file-send-text">{data.text}</p>
          <a className="btn primary" href={whatsappUrl(phone, data.text)} target="_blank" rel="noreferrer"
            onClick={(e) => inTelegram(whatsappUrl(phone, data.text))(e)}>Открыть WhatsApp</a>
          <button type="button" className="btn" onClick={() => setMode('qr')}>Показать QR</button>
          <button type="button" className="btn ghost" onClick={() => setMode('view')}>← К истории</button>
        </div>
      )}
      {mode === 'qr' && data && (
        <div className="tooth-show-send">
          <LinkQr url={data.url} />
          <p className="hint small">Ссылка действует до {dmy(data.expiresAt)}.</p>
          <button type="button" className="btn ghost" onClick={() => setMode('view')}>← К истории</button>
        </div>
      )}
      {mode === 'view' && view.data && (
        <div className="tooth-show-actions">
          {phone && <button type="button" className="btn primary" disabled={link.isPending} onClick={() => link.mutate('whatsapp')}>Ссылкой в WhatsApp</button>}
          <button type="button" className={phone ? 'btn' : 'btn primary'} disabled={link.isPending} onClick={() => link.mutate('qr')}>Показать QR</button>
          <button type="button" className="link danger-link" disabled={revoke.isPending}
            onClick={() => void ask('Отозвать все ссылки на историю этого зуба? Пациент больше не сможет их открыть.').then((ok) => ok && revoke.mutate())}>
            Отозвать ссылки
          </button>
        </div>
      )}
      {mode === 'view' && <p className="hint small tooth-show-hint">По ссылке — то же, что на экране: без имени пациента и заметок врача. Действует 30 дней; «Распечатать» на странице сохраняет PDF.</p>}
      {status && <p className="tone-ok small" role="status">{status}</p>}
      {(link.error ?? revoke.error) && <p className="error small" role="alert">{(link.error ?? revoke.error)!.message}</p>}
    </div>,
    document.body,
  )
}

function LinkQr({ url }: { url: string }) {
  const qr = useQr(url)
  return (
    <div className="file-send-qr">
      <div className="file-send-qr-plate">
        {qr && qr !== 'error' ? <QrSvg qr={qr} label="QR-код истории зуба: наведите камеру телефона" />
          : <span className="hint">{qr === 'error' ? 'QR не загрузился — отправьте ссылкой' : '…'}</span>}
      </div>
      <p>Попросите пациента навести камеру телефона на код — откроется история зуба.</p>
    </div>
  )
}
