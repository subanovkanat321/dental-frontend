import { useState, type FormEvent } from 'react'

import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { Sheet } from '../layout/Sheet'
import { dateOf, shortDate, todayIn } from '../lib/time'
import { useWarrantyActions, type Warranty } from './api'
import { dayText, workTitle } from './text'

/** Приём пациента, с которым можно связать обращение: «12 янв 2027 · Осмотр». */
export type VisitChoice = { id: number; startAt: string; label?: string }

/**
 * «Обратился по гарантии»: когда (по умолчанию сегодня), пара слов — что случилось и что сделали, и, если есть, приём, на
 * котором это разобрали. Записать можно только на день, когда гарантия действовала, — это же проверяет сервер.
 */
export function ClaimSheet({ patientId, warranty: w, visits = [], presetVisitId, onClose }: {
  patientId: number
  warranty: Warranty
  visits?: VisitChoice[]
  /** Обращение записывают из карточки приёма — он и выбран */
  presetVisitId?: number
  onClose: () => void
}) {
  const today = todayIn()
  const last = w.endsOn < today ? w.endsOn : today
  const [on, setOn] = useState(last)
  const [note, setNote] = useState('')
  const [visit, setVisit] = useState(presetVisitId != null ? String(presetVisitId) : '')
  const { claim } = useWarrantyActions(patientId)
  // Приёмы со дня работы до сегодня, кроме самого приёма работы; свежие первыми
  const choices = visits
    .filter((v) => v.id !== w.appointmentId && dateOf(v.startAt) >= w.startsOn && dateOf(v.startAt) <= today)
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))
    .slice(0, 12)
  const err = (key: string) => claim.error?.fieldErrors[key]
  const submit = (e: FormEvent) => {
    e.preventDefault()
    claim.mutate({ id: w.id, body: { claimedOn: on, note: note.trim(), appointmentId: visit ? Number(visit) : undefined } }, { onSuccess: onClose })
  }
  return (
    <Sheet label="Обращение по гарантии" title="Обращение по гарантии" onClose={onClose} dirty={note.trim() !== ''}>
      <form className="warranty-form" onSubmit={submit}>
        <p className="warranty-form-work"><b>{workTitle(w)}</b> <span className="hint">· гарантия до {dayText(w.endsOn)}</span></p>
        <label className="field"><span>Когда обратился</span>
          <DateInput aria-label="Когда обратился" value={on} min={w.startsOn} max={last} onChange={(e) => e.target.value && setOn(e.target.value)} /></label>
        {err('claimedOn') && <p className="error">{err('claimedOn')}</p>}
        <label className="field"><span>Что случилось и что сделали</span>
          <textarea rows={3} maxLength={500} value={note} placeholder="Например: выпала пломба — поставили заново бесплатно"
            onChange={(e) => setNote(e.target.value)} /></label>
        {err('note') && <p className="error">{err('note')}</p>}
        {choices.length > 0 && (
          <label className="field"><span>Приём, на котором разобрали</span>
            <Select aria-label="Приём, на котором разобрали" value={visit} onChange={(e) => setVisit(e.target.value)}>
              <option value="">Не указывать</option>
              {choices.map((v) => <option key={v.id} value={v.id}>{shortDate(v.startAt)}{v.label ? ` · ${v.label}` : ''}</option>)}
            </Select></label>
        )}
        {err('appointmentId') && <p className="error">{err('appointmentId')}</p>}
        {claim.error && !Object.keys(claim.error.fieldErrors).length && <p className="error" role="alert">{claim.error.message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn primary" disabled={claim.isPending}>Записать обращение</button>
        </div>
      </form>
    </Sheet>
  )
}

/** Частые причины — одним нажатием; свою можно вписать. */
const REASONS = ['Нарушены рекомендации врача', 'Лечение в другой клинике', 'Травма', 'Не приходил на профосмотры']

/**
 * «Аннулировать гарантию»: причина обязательна — она остаётся в карточке вместе с именем того, кто аннулировал.
 * Право (руководитель или врач этой работы) проверяет сервер; кнопку показываем по его же ответу (canVoid).
 */
export function VoidSheet({ patientId, warranty: w, onClose }: { patientId: number; warranty: Warranty; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const { annul } = useWarrantyActions(patientId)
  const text = reason.trim()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text) annul.mutate({ id: w.id, reason: text }, { onSuccess: onClose })
  }
  return (
    <Sheet label="Аннулировать гарантию" title="Аннулировать гарантию" onClose={onClose} dirty={reason.trim() !== ''}>
      <form className="warranty-form" onSubmit={submit}>
        <p className="warranty-form-work"><b>{workTitle(w)}</b> <span className="hint">· гарантия до {dayText(w.endsOn)}</span></p>
        <div className="chips-pick" role="group" aria-label="Частые причины">
          {REASONS.map((r) => <button key={r} type="button" className="chip" aria-pressed={text === r} onClick={() => { annul.reset(); setReason(r) }}>{r}</button>)}
        </div>
        <label className="field"><span>Причина</span>
          <textarea rows={2} maxLength={300} value={reason} placeholder="Почему гарантия больше не действует"
            onChange={(e) => { annul.reset(); setReason(e.target.value) }} /></label>
        {annul.error && <p className="error" role="alert">{annul.error.fieldErrors.reason ?? annul.error.message}</p>}
        <p className="hint small">Гарантия останется в карточке как аннулированная — с причиной и вашим именем. В своём кабинете пациент её больше не увидит. Вернуть её можно здесь же.</p>
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn danger-fill" disabled={!text || annul.isPending}>Аннулировать</button>
        </div>
      </form>
    </Sheet>
  )
}
