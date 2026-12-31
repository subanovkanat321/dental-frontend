import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { monthText, teamText } from './labTeamTexts'

type Draft = Schemas['LabTeamViewsPayoutDraft']
type Kind = NonNullable<Draft['kind']>
type Page = Schemas['LabTeamViewsTechPage']

/** Оклад платят в начале следующего месяца: до 15-го подставляем прошлый месяц, дальше — текущий. */
const usual = (months: string[], today: string) => {
  const now = today.slice(0, 7)
  const past = months.filter((m) => m < now).at(-1)
  return Number(today.slice(8)) <= 15 && past ? past : months.at(-1) ?? ''
}

/** Оклад за месяц, аванс или премия (V584 бэкенда). Открытый аванс из оклада удержит сервер — здесь видно, сколько будет на руки. */
export function LabPayout({ lang, page, today, busy, error, onSave, onCancel }: {
  lang: LinkLang; page: Page; today: string; busy: boolean; error: string | null; onSave: (draft: Draft) => void; onCancel: () => void
}) {
  const tr = teamText(lang)
  const months = page.salaryMonths
  const kinds: Kind[] = months.length > 0 ? ['SALARY', 'ADVANCE', 'BONUS'] : ['ADVANCE', 'BONUS']
  const [kind, setKind] = useState<Kind>(page.tech.salarySom && months.length > 0 ? 'SALARY' : 'ADVANCE')
  const [month, setMonth] = useState(usual(months, today))
  const [typed, setTyped] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const salary = kind === 'SALARY'
  const som = typed ?? (salary && page.tech.salarySom ? String(page.tech.salarySom) : '')
  const held = salary ? Math.min(Number(som), page.advanceSom) : 0
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); onSave({ kind, som: Number(som), month: salary ? month : undefined, note: note.trim() || undefined, advanceSom: salary ? held : undefined }) }}>
      <div className="lab-flags">{kinds.map((k) => <button key={k} type="button" className="btn small lab-chip" aria-pressed={k === kind} onClick={() => setKind(k)}>{tr(k)}</button>)}</div>
      <div className="lab-fields">
        {salary && months.length > 1 && (
          <div className="field"><span>{tr('month')}</span>
            <Select aria-label={tr('month')} locale={lang} value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthText(lang, m)}</option>)}
            </Select>
          </div>
        )}
        <label className="field"><span>{salary && months.length === 1 ? `${tr('sum')} · ${monthText(lang, month)}` : tr('sum')}</span><SomInput value={som} onChange={setTyped} /></label>
        <label className="field"><span>{tr('note')}</span><input value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      {held > 0 && <p>{tr('held', { advance: somText(held), som: somText(Number(som) - held) })}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || Number(som) < 1}>{tr('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
