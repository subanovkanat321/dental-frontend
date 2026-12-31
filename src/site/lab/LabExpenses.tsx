import { useState } from 'react'

import { DateInput } from '../../layout/DateInput'
import { SomInput } from '../../layout/SomInput'
import { ask } from '../../lib/confirm'
import { addDays, somText, todayIn } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { CATEGORIES, moneyText, type Expense } from './labMoneyTexts'
import { LabCard } from './LabUi'

const SHOWN = 5

/** «Расходы»: записать за два касания — сумма и на что; последние — списком, ошиблись — удалить. */
export function LabExpenses({ expenses }: { expenses: Expense[] }) {
  const { lang, busy, act } = useLab()
  const t = moneyText(lang)
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)
  const shown = all ? expenses : expenses.slice(0, SHOWN)
  const drop = (x: Expense) => void ask(t('dropAsk', { som: somText(x.som) }), { ok: t('dropOk'), cancel: t('cancel'), danger: true })
    .then((yes) => { if (yes) void act(() => sendSite('DELETE', `/web/l/expenses/${x.id}`)) })
  return (
    <LabCard title={t('expenses')} action={!adding && <button type="button" className="btn small" onClick={() => setAdding(true)}><LabIcon name="plus" size={16} />{t('addExpense')}</button>}>
      {adding && <ExpenseForm onDone={() => setAdding(false)} />}
      {expenses.length === 0 ? !adding && <p className="hint">{t('noExpenses')}</p> : (
        <ul className="lab-lines">
          {shown.map((x) => (
            <li key={x.id}>
              <span className="lab-line"><span>{t(x.category)}<small className="hint">{[linkDayText(lang, x.spentOn), x.note].filter(Boolean).join(' · ')}</small></span><strong className="num">{somText(x.som)}</strong></span>
              <button type="button" className="lab-iconbtn" disabled={busy} aria-label={`${t('drop')}: ${t(x.category)}, ${somText(x.som)}`} title={t('drop')} onClick={() => drop(x)}><LabIcon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {!all && expenses.length > SHOWN && <button type="button" className="lab-more" onClick={() => setAll(true)}>{t('more', { n: expenses.length - SHOWN })}</button>}
    </LabCard>
  )
}

function ExpenseForm({ onDone }: { onDone: () => void }) {
  const { lang, busy, act } = useLab()
  const t = moneyText(lang)
  const today = todayIn()
  const [som, setSom] = useState('')
  const [category, setCategory] = useState<Expense['category']>('MATERIALS')
  const [on, setOn] = useState(today)
  const [note, setNote] = useState('')
  return (
    <form className="lab-task-form" noValidate onSubmit={(e) => { e.preventDefault(); void act(() => sendSite('POST', '/web/l/expenses', { som: Number(som), category, spentOn: on || undefined, note: note.trim() || undefined })).then((ok) => { if (ok) onDone() }) }}>
      <div className="field"><span>{t('what')}</span>
        <div className="lab-flags" role="group" aria-label={t('what')}>
          {CATEGORIES.map((c) => <button key={c} type="button" className="btn small lab-chip" aria-pressed={c === category} onClick={() => setCategory(c)}>{t(c)}</button>)}
        </div>
      </div>
      <div className="lab-fields">
        <label className="field"><span>{t('sum')}</span><SomInput autoFocus value={som} onChange={setSom} /></label>
        <div className="field"><span>{t('on')}</span><DateInput weekday locale={lang} aria-label={t('on')} min={addDays(today, -365)} max={today} value={on} onChange={(e) => setOn(e.target.value)} /></div>
        <label className="field"><span>{t('about')}</span><input value={note} maxLength={100} placeholder={t('aboutPh')} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !Number(som)}>{t('save')}</button>
        <button type="button" className="btn" onClick={onDone}>{t('cancel')}</button>
      </div>
    </form>
  )
}
