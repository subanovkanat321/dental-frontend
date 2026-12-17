import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { useSwipeDown } from '../layout/useSwipeDown'
import { CANCEL_CHOICES, NEXT_STEP_TEXT, NEXT_STEPS, NO_SHOW_CHOICES, REASON_TEXT, type CancelReason, type NextStep } from './cancelReasons'

/**
 * «Отменён» и «Неявка» в пилюле статуса — вместо простого вопроса: та же форма окна (компьютер — по центру,
 * телефон — лист снизу, свайп вниз — «Не отменять»), но с причинами (V235). Причину можно не выбирать — тогда
 * как раньше, просто отмена; «Другое» открывает поле «пара слов». Ниже — «Что дальше» (2026-12-07): «Ничего»
 * (по умолчанию), «Перезвонить через 7 дней» (задача) или «В лист ожидания».
 * Отмена подтверждённой записи, что ещё впереди, — галочка «Сообщить пациенту» (2026-12-17): включена, кроме причины
 * «Дубль»; сервер пишет пациенту в бот и push без причины.
 */
export function ReasonSheet({ kind, question, ok, notify = false, onPick, onClose }: {
  kind: 'CANCELLED' | 'NO_SHOW'
  question: string
  /** надпись кнопки: «Отменить запись», «Отметить неявку», «Отклонить заявку» */
  ok: string
  /** показать галочку «Сообщить пациенту» (отмена записи, а не заявки и не неявка; приём впереди) */
  notify?: boolean
  onPick: (reason: CancelReason | null, note: string | null, next: NextStep, notifyPatient: boolean) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState<CancelReason | null>(null)
  const [note, setNote] = useState('')
  const [next, setNext] = useState<NextStep>('NONE')
  const [tell, setTell] = useState(true)
  const nextId = useId()
  const box = useRef<HTMLDivElement>(null)
  const okRef = useRef<HTMLButtonElement>(null)
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches
  useBack(onClose)
  useSwipeDown(box, phone ? onClose : null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    okRef.current?.focus()
    return () => back?.focus?.()
  }, [])
  const choices = kind === 'CANCELLED' ? CANCEL_CHOICES : NO_SHOW_CHOICES
  const label = kind === 'CANCELLED' ? 'Причина отмены' : 'Причина неявки'
  return createPortal(
    <div className="ui-select-backdrop confirm-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} className={phone ? 'confirm sheet reason-sheet' : 'confirm reason-sheet'}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}>
        <p>{question}</p>
        <div className="reason-list" role="radiogroup" aria-label={label}>
          {choices.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={reason === c} className="reason-chip"
              onClick={() => {
                const picked = reason === c ? null : c
                setReason(picked)
                // Дубль — пациенту писать не о чем: его настоящая запись осталась
                setTell(picked !== 'DUPLICATE')
              }}>{REASON_TEXT[c]}</button>
          ))}
        </div>
        {reason === 'OTHER' && (
          <label className="field">
            <span>Пара слов (необязательно)</span>
            <input value={note} maxLength={200} autoFocus aria-label="Причина — пара слов" placeholder="например, уехал в другой город"
              onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        <p className="reason-next-label" id={nextId}>Что дальше</p>
        <div className="reason-list" role="radiogroup" aria-labelledby={nextId}>
          {NEXT_STEPS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={next === n} className="reason-chip"
              onClick={() => setNext(n)}>{NEXT_STEP_TEXT[n]}</button>
          ))}
        </div>
        {notify && (
          <label className="check reason-notify">
            <input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} />
            <span>📩 Сообщить пациенту об отмене <small className="hint">— в Telegram-бот и уведомлением на телефон, без причины</small></span>
          </label>
        )}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>{kind === 'CANCELLED' ? 'Не отменять' : 'Отмена'}</button>
          <button ref={okRef} type="button" className="btn danger"
            onClick={() => onPick(reason, reason === 'OTHER' && note.trim() ? note.trim() : null, next, notify && tell)}>{ok}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
