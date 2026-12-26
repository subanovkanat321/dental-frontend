import { useState } from 'react'

import { addDays, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { ownText } from './labOwnTexts'

/** Клиника вернула работу: нужен только новый срок. */
export function LabOwnRework({ lang, busy, onSave, onCancel }: { lang: LinkLang; busy: boolean; onSave: (dueOn: string) => void; onCancel: () => void }) {
  const tr = ownText(lang)
  const today = todayIn()
  const [due, setDue] = useState(addDays(today, 1))
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (due) onSave(due) }}>
      <p className="hint">{tr('reworkHint')}</p>
      <div className="supplier-days">
        {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
          <button key={key} type="button" className="btn" aria-pressed={due === addDays(today, n)} onClick={() => setDue(addDays(today, n))}>{tr(key)}</button>
        ))}
      </div>
      <label className="field"><span>{tr('dueLabel')}</span><input type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !due}>{tr('reworkSave')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
