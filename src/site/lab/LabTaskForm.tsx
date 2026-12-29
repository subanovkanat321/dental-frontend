import { useId, useState } from 'react'

import type { Schemas } from '../../api/client'
import { DateInput } from '../../layout/DateInput'
import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { somText, todayIn } from '../../lib/time'
import { useMoney } from './labContext'
import { stageText } from './labStageTexts'
import { teamText } from './labTeamTexts'
import type { LinkLang } from '../linkPage'

export type TaskDraft = Schemas['LabTeamViewsTaskDraft']
type Rate = Schemas['LabTeamViewsRate']

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()

/** Прошлая ставка: этого техника за эту операцию, иначе — любого за неё же. */
function lastRate(rates: Rate[], techId: number | undefined, operation: string): string {
  const fit = rates.filter((r) => same(r.operation, operation))
  const rate = fit.find((r) => r.techId === techId) ?? fit[0]
  return rate ? String(rate.rateSom) : ''
}

/**
 * Отдать работу технику или поправить задание (was). Ставка подставляется прошлая — отдельного справочника цен нет; пока её не
 * трогали руками, она меняется вместе с техником и операцией. delivery — курьеру (V583): что отвезти или забрать, без количества.
 */
export function LabTaskForm({ lang, techs, rates, units: teeth, was, busy, delivery = was?.kind === 'DELIVERY', onSave, onCancel }: {
  lang: LinkLang; techs: Pick<Schemas['LabTeamViewsChoice'], 'id' | 'name'>[]; rates: Rate[]; units: number; was?: Schemas['LabTeamViewsTask']; busy: boolean; delivery?: boolean
  onSave: (draft: TaskDraft) => void; onCancel: () => void
}) {
  const tr = teamText(lang)
  const list = useId()
  const money = useMoney()
  const [techId, setTechId] = useState(was ? was.techId : techs[0]?.id)
  const [operation, setOperation] = useState(was?.operation ?? (delivery ? tr('carry') : ''))
  const [units, setUnits] = useState(String(was?.units ?? (delivery ? 1 : teeth)))
  const [typed, setTyped] = useState<string | null>(was && !was.proposed ? String(was.rateSom ?? '') : null)
  const [urgent, setUrgent] = useState(was?.urgent ?? false)
  // При правке показан действующий срок (свой или наряда): отправляем, только если его сменили, — иначе он отвязался бы от наряда
  const [due, setDue] = useState(was?.dueOn ?? '')
  const rate = typed ?? lastRate(rates, techId, operation)
  const n = Number(units)
  const som = rate === '' ? null : Number(rate)
  // Этап, который возьмёт любой техник: исполнителя можно и не назначать
  const free = was != null && was.techId == null
  const valid = (techId != null || free) && Number.isInteger(n) && n >= 1 && n <= 99
  const today = todayIn()
  const operations = [...new Set(rates.map((r) => r.operation).filter((o): o is string => Boolean(o)))]
  return (
    <form className="lab-task-form" onSubmit={(e) => {
      e.preventDefault()
      if (valid) onSave({ techId, operation: operation.trim() || undefined, units: n, rateSom: som ?? undefined, dueOn: due && due !== was?.dueOn ? due : undefined, urgent })
    }}>
      {was?.status !== 'DONE' && !was?.proposed && techs.length > 0 && (
        <div className="field"><span>{tr(delivery ? 'COURIER' : 'tech')}</span>
          <Select aria-label={tr(delivery ? 'COURIER' : 'tech')} locale={lang} value={techId ?? ''} onChange={(e) => setTechId(e.target.value === '' ? undefined : Number(e.target.value))}>
            {free && <option value="">{stageText(lang)('anyone')}</option>}
            {techs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </div>
      )}
      {delivery && <div className="lab-flags">{(['carry', 'fetch', 'fetchCast'] as const).map((k) => <button key={k} type="button" className="btn small lab-chip" aria-pressed={operation === tr(k)} onClick={() => setOperation(tr(k))}>{tr(k)}</button>)}</div>}
      <label className="field"><span>{tr('operation')}</span>
        <input list={list} maxLength={60} value={operation} placeholder={tr('operationHint')} onChange={(e) => setOperation(e.target.value)} />
        <datalist id={list}>{operations.map((o) => <option key={o} value={o} />)}</datalist>
      </label>
      {(money || !delivery) && <div className={money && !delivery ? 'lab-task-pair' : undefined}>
        {!delivery && <label className="field"><span>{tr('units')}</span>
          <input type="number" inputMode="numeric" min={1} max={99} value={units} onChange={(e) => setUnits(e.target.value)} />
        </label>}
        {money && <label className="field"><span>{tr(delivery ? 'trip' : 'rate')}</span>
          <SomInput value={rate} max={7} onChange={setTyped} />
        </label>}
      </div>}
      {was?.status !== 'DONE' && (
        <div className="field"><span>{tr('due')}</span>
          <DateInput weekday locale={lang} aria-label={tr('due')} placeholder={tr('dueHint')} min={was?.dueOn && was.dueOn < today ? was.dueOn : today} value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      )}
      {was?.status !== 'DONE' && (
        <label className="lab-urgent"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> <span>{tr(delivery ? 'urgent' : 'urgentHint')}</span></label>
      )}
      {money && !delivery && valid && som != null && <p>{tr('total', { som: somText(som * n) })}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !valid}>{!was ? tr(delivery ? 'send' : 'give') : was.proposed ? tr('confirm') : tr('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
