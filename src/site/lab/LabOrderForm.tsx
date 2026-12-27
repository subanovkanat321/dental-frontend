import { useState } from 'react'

import { DateInput } from '../../layout/DateInput'
import { addDays, somText, todayIn } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { LabIcon } from './LabIcon'
import { orderText } from './labOrderTexts'
import { LabCard } from './LabUi'
import type { useLabOrder } from './useLabOrder'

/** Свой срок, сумма и комментарий лаборатории: видны строками, правят по кнопке; наряд закрыт — только чтение. */
export function LabOrderForm({ order, lang }: { order: ReturnType<typeof useLabOrder>; lang: LinkLang }) {
  const tr = orderText(lang)
  const { page, due, setDue, price, setPrice, comment, setComment, busy, valid, saved, error, save } = order
  const [editing, setEditing] = useState(false)
  const today = todayIn()
  if (!page) return null
  const open = page.state === 'OPEN'
  const empty = !page.labDueOn && page.priceSom == null && !page.comment
  if (!open && empty) return null
  if (!editing) {
    return (
      <LabCard title={tr('answer')} className="lab-orderform">
        {empty ? <p className="hint">{tr('answerHint')}</p> : (
          <>
            <dl className="lab-facts">
              {page.labDueOn && <div><dt>{tr('labDue')}</dt><dd>{linkDayText(lang, page.labDueOn)}</dd></div>}
              {page.priceSom != null && <div><dt>{tr('sum')}</dt><dd className="num">{somText(page.priceSom)}</dd></div>}
            </dl>
            {page.comment && <p className="lab-comment">{page.comment}</p>}
          </>
        )}
        {open && <button type="button" className="btn lab-start-btn" onClick={() => setEditing(true)}><LabIcon name="edit" size={18} />{tr(empty ? 'fill' : 'change')}</button>}
        {saved && <p className="lab-ok" role="status">{tr('saved')}</p>}
      </LabCard>
    )
  }
  const cancel = () => {
    setDue(page.labDueOn ?? '')
    setPrice(page.priceSom == null ? '' : String(page.priceSom))
    setComment(page.comment ?? '')
    setEditing(false)
  }
  return (
    <LabCard title={tr('answer')} className="lab-orderform">
      <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (!busy && valid) void save().then((ok) => { if (ok) setEditing(false) }) }}>
        <div className="field"><span>{tr('labDue')}</span>
          <div className="lab-days is-two">
            <button type="button" className="btn" aria-pressed={due === addDays(today, 1)} onClick={() => setDue(addDays(today, 1))}>{tr('tomorrow')}</button>
            <button type="button" className="btn" aria-pressed={due === addDays(today, 3)} onClick={() => setDue(addDays(today, 3))}>{tr('in3')}</button>
          </div>
          <DateInput weekday locale={lang} aria-label={tr('otherDay')} placeholder={tr('otherDay')} min={today} value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        <label className="field">
          <span>{tr('price')}</span>
          <input type="number" min={0} step={1} inputMode="numeric" value={price} placeholder={tr('optional')} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="field">
          <span>{tr('comment')}</span>
          <textarea rows={3} maxLength={500} value={comment} placeholder={tr('commentHint')} onChange={(e) => setComment(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="lab-task-actions">
          <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('save')}</button>
          <button type="button" className="btn" onClick={cancel}>{tr('cancel')}</button>
        </div>
      </form>
    </LabCard>
  )
}
