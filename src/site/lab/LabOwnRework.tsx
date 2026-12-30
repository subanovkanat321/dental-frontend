import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { DateInput } from '../../layout/DateInput'
import { SomInput } from '../../layout/SomInput'
import { addDays, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { ownText } from './labOwnTexts'
import { LabReworkCause, type Cause } from './LabReworkCause'
import { reworkText } from './labReworkTexts'

export type ReworkDraft = Schemas['LabClientViewsRework']

const som = (value: string) => value ? Number(value) : undefined

/** Клиника вернула работу: новый срок обязателен, причина — по желанию; доплату спрашиваем, только если ошиблась клиника. */
export function LabOwnRework({ lang, busy, money, onSave, onCancel }: {
  lang: LinkLang; busy: boolean; money: boolean; onSave: (draft: ReworkDraft) => void; onCancel: () => void
}) {
  const tr = ownText(lang)
  const t = reworkText(lang)
  const today = todayIn()
  const [due, setDue] = useState(addDays(today, 1))
  const [cause, setCause] = useState<Cause>({ material: '' })
  const [charge, setCharge] = useState('')
  const asks = money && cause.fault === 'CLINIC'
  return (
    <form className="lab-task-form" onSubmit={(e) => {
      e.preventDefault()
      if (due) onSave({ dueOn: due, reason: cause.reason, fault: cause.fault, materialSom: som(cause.material), chargedSom: asks ? som(charge) : undefined })
    }}>
      <div className="field"><span>{t('when')}</span>
        <div className="lab-days">
          {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
            <button key={key} type="button" className="btn" aria-pressed={due === addDays(today, n)} onClick={() => setDue(addDays(today, n))}>{tr(key)}</button>
          ))}
        </div>
        <DateInput weekday locale={lang} aria-label={tr('dueLabel')} placeholder={tr('dueOther')} min={today} value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <LabReworkCause lang={lang} value={cause} money={money} onChange={setCause} />
      {asks && <label className="field"><span>{t('charge')}</span><SomInput value={charge} onChange={setCharge} /><small className="hint">{t('chargeHint')}</small></label>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !due}>{tr('reworkSave')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
