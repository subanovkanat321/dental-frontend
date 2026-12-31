import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Schemas } from '../api/client'
import { useSwipeDown } from '../layout/useSwipeDown'
import { useBack } from '../lib/back'
import { matches } from '../lib/useMedia'
import { useReviewAsks, useSendReview } from './reviewLinks'
import { plural } from '../lib/plural'
import { dayTitle, dateOf, timeOf } from '../lib/time'
import './askReview.css'
import { SheetHead } from '../layout/SheetHead'

type Candidate = Schemas['ReviewLinksCandidate']

/**
 * «⭐ Попросить отзыв · N пациентов без Telegram ›» — заметная плашка над «Пациенты → Оценки» (с 2026-12-02; раньше — под
 * расписанием; 2026-12-11 владелец: «сделай заметнее» — из тихой ссылки в плашку с числом).
 */
export function ReviewAsksChip({ count, onOpen }: { count: number; onOpen: () => void }) {
  if (!count) return null
  return (
    <button type="button" className="ask-review-line" onClick={onOpen}
      aria-label={`Попросить отзыв у ${count} ${plural(count, 'пациента', 'пациентов', 'пациентов')} без Telegram`}>
      <span className="ask-review-ico" aria-hidden="true">⭐</span>
      <span className="ask-review-text"><b>Попросить отзыв</b>
        <span className="hint small">{count} {plural(count, 'пациент', 'пациента', 'пациентов')} без Telegram — бот {count === 1 ? 'его' : 'их'} не
          спросит, отправите в WhatsApp</span></span>
      <span className="ask-review-go" aria-hidden="true">{count} ›</span>
    </button>
  )
}

/**
 * Список «Попросите оценку»: по кнопке у каждого — WhatsApp с текстом и ссылкой. Массовой отправки нет: каждое
 * сообщение уходит своим нажатием, как остальные WhatsApp-кнопки.
 */
export function ReviewAsksDialog({ doctorName, doctorId, onClose }: { doctorName: (id: number) => string; doctorId?: number | null; onClose: () => void }) {
  const asks = useReviewAsks(true)
  const send = useSendReview()
  // Отправленные — остаются в списке с «✓», пока окно открыто (сервер их уже не вернёт)
  const [sent, setSent] = useState<Candidate[]>([])
  useBack(onClose)
  const box = useRef<HTMLDivElement>(null)
  const phone = matches('(max-width: 640px)')
  useSwipeDown(box, phone ? onClose : null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => back?.focus?.()
  }, [])
  const rows = [...(asks.data ?? []).filter((a) => doctorId == null || a.doctorId === doctorId), ...sent.filter((s) => !asks.data?.some((a) => a.appointmentId === s.appointmentId))]
    .sort((x, y) => x.startAt.localeCompare(y.startAt))
  const done = new Set(sent.map((s) => s.appointmentId))

  return createPortal(
    <div className="ui-select-backdrop confirm-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ask-review-title" className={phone ? 'confirm sheet ask-review-dialog' : 'confirm ask-review-dialog'}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}>
        <SheetHead id="ask-review-title" title="⭐ Попросите оценку" onClose={onClose} />
        <p className="hint">Пациенты без Telegram — бот их не спросит. Откроется WhatsApp с текстом и ссылкой: пациент оценит приём
          одним нажатием и увидит ссылку на отзыв в 2ГИС / Google.</p>
        {asks.isPending && <p className="hint">Загружаем…</p>}
        {asks.error && <p className="error" role="alert">{asks.error.message}</p>}
        {asks.data && rows.length === 0 && <p className="tone-ok" role="status">Всех попросили ✓</p>}
        <ul className="ask-review-list">
          {rows.map((c) => (
            <li key={c.appointmentId}>
              <span className="ask-review-who">
                <strong>{c.patient.fullName}</strong>
                <span className="hint small">{dayTitle(dateOf(c.startAt))}, {timeOf(c.startAt)} · {doctorName(c.doctorId)}</span>
              </span>
              {done.has(c.appointmentId) ? <span className="tone-ok small">✓ WhatsApp открыт</span> : (
                <button type="button" className="btn small" disabled={send.isPending}
                  aria-label={`WhatsApp: попросить оценку — ${c.patient.fullName}`}
                  onClick={() => send.mutate(c.appointmentId, { onSuccess: () => setSent((s) => [...s, c]) })}>WhatsApp</button>
              )}
            </li>
          ))}
        </ul>
        {send.error && <p className="error" role="alert">{send.error.message}</p>}
      </div>
    </div>,
    document.body,
  )
}
