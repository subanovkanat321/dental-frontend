import { useState } from 'react'

import { DateInput } from '../../layout/DateInput'
import { SomInput } from '../../layout/SomInput'
import { addDays, somText, todayIn } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { useMoney } from './labContext'
import { LabIcon } from './LabIcon'
import { orderText } from './labOrderTexts'
import { LabCard } from './LabUi'
import type { useLabOrder } from './useLabOrder'

/** Свой срок и сумма лаборатории: видны строками, правят по кнопке; наряд закрыт — только чтение. Слова — в переписке. */
export function LabOrderForm({ order, lang }: { order: ReturnType<typeof useLabOrder>; lang: LinkLang }) {
  const tr = orderText(lang)
  const { page, due, setDue, price, setPrice, busy, saved, error, save } = order
  const [editing, setEditing] = useState(false)
  const today = todayIn()
  const money = useMoney()
  if (!page) return null
  const open = page.state === 'OPEN'
  const empty = !page.labDueOn && page.priceSom == null
  if (!open && empty) return null
  if (!editing) {
    return (
      <LabCard title={tr('answer')} className="lab-orderform">
        {empty ? <p className="hint">{tr('answerHint')}</p> : (
          <dl className="lab-facts is-grid">
            {page.labDueOn && <div><dt>{tr('labDue')}</dt><dd>{linkDayText(lang, page.labDueOn)}</dd></div>}
            {page.priceSom != null && <div><dt>{tr('sum')}</dt><dd className="num">{somText(page.priceSom)}</dd></div>}
          </dl>
        )}
        {open && <button type="button" className="btn lab-start-btn" onClick={() => setEditing(true)}><LabIcon name="edit" size={18} />{tr(empty ? 'fill' : 'change')}</button>}
        {saved && <p className="lab-ok" role="status">{tr('saved')}</p>}
      </LabCard>
    )
  }
  const cancel = () => {
    setDue(page.labDueOn ?? '')
    setPrice(page.priceSom == null ? '' : String(page.priceSom))
    setEditing(false)
  }
  return (
    <LabCard title={tr('answer')} className="lab-orderform">
      <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (!busy) void save().then((ok) => { if (ok) setEditing(false) }) }}>
        <div className="field"><span>{tr('labDue')}</span>
          <div className="lab-days is-two">
            <button type="button" className="btn" aria-pressed={due === addDays(today, 1)} onClick={() => setDue(addDays(today, 1))}>{tr('tomorrow')}</button>
            <button type="button" className="btn" aria-pressed={due === addDays(today, 3)} onClick={() => setDue(addDays(today, 3))}>{tr('in3')}</button>
          </div>
          <DateInput weekday locale={lang} aria-label={tr('otherDay')} placeholder={tr('otherDay')} min={today} value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        {money && (
          <label className="field">
            <span>{tr('price')}</span>
            <SomInput value={price} placeholder={tr('optional')} onChange={setPrice} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="lab-task-actions">
          <button type="submit" className="btn primary" disabled={busy}>{tr('save')}</button>
          <button type="button" className="btn" onClick={cancel}>{tr('cancel')}</button>
        </div>
      </form>
    </LabCard>
  )
}
