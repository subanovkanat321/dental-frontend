import { useState } from 'react'

import { ownText } from './labOwnTexts'
import type { LinkLang } from '../linkPage'

/** Сколько клиника заплатила: сразу вся сумма долга, часть — вписать. max — больше клиника не должна. */
export function LabOwnPay({ lang, som, max, hint, busy, onPay, onCancel }: {
  lang: LinkLang; som: number; max: number; hint?: string; busy: boolean; onPay: (som: number) => void; onCancel: () => void
}) {
  const tr = ownText(lang)
  const [sum, setSum] = useState(som > 0 ? String(som) : '')
  const n = Number(sum)
  const valid = sum.trim() !== '' && Number.isInteger(n) && n > 0 && n <= max
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (valid && !busy) onPay(n) }}>
      <label className="field"><span>{tr('paySum')}</span>
        <input type="number" inputMode="numeric" min={1} max={max} value={sum} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setSum(e.target.value)} />
      </label>
      {hint && <p className="hint small">{hint}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('payDone')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
