import { useId, useState } from 'react'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import type { LinkLang } from './linkPage'
import { ownText, type OwnOrder } from './labOwnTexts'
import type { SiteProblem } from './web'

type Own = Schemas['LabClientViewsOwn']
export type OrderDraft = Schemas['LabClientViewsOrderDraft']

const WORKS = { ru: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа'], ky: ['Коронка', 'Көпүрө', 'Винир', 'Вкладка', 'Протез', 'Капа'] }

/** Новый заказ клиники вне Tish или правка (was). Клиника — последняя, с которой работали; сумма — прошлая за такую же работу ей же. */
export function LabOwnForm({ lang, own, was, busy, problem, onSave, onCancel }: {
  lang: LinkLang; own: Own; was?: OwnOrder; busy: boolean; problem?: SiteProblem | null
  onSave: (draft: OrderDraft) => void; onCancel: () => void
}) {
  const tr = ownText(lang)
  const id = useId()
  const latest = own.orders.reduce<OwnOrder | null>((a, o) => !a || o.id > a.id ? o : a, null)
  const [client, setClient] = useState(String(latest?.clientId ?? own.clients[0]?.id ?? ''))
  const [f, setF] = useState({ clientName: '', clientPhone: '', labName: '', work: was?.work ?? '', teeth: was?.teeth ?? '', shade: was?.shade ?? '', mark: was?.mark ?? '', due: was?.dueOn ?? '' })
  const [typed, setTyped] = useState<string | null>(was ? String(was.priceSom ?? '') : null)
  const set = (part: Partial<typeof f>) => setF((x) => ({ ...x, ...part }))
  const before = own.orders.filter((o) => o.priceSom != null && String(o.clientId) === client && o.work.toLowerCase() === f.work.trim().toLowerCase())
  const price = typed ?? String(before.reduce<OwnOrder | null>((a, o) => !a || o.id > a.id ? o : a, null)?.priceSom ?? '')
  const som = price.trim() === '' ? undefined : Number(price)
  const isNew = !was && client === ''
  const askLab = !was && !own.labName
  const valid = f.work.trim() !== '' && (som === undefined || (Number.isInteger(som) && som >= 0)) && (!isNew || (f.clientName.trim() !== '' && f.clientPhone.trim() !== '')) && (!askLab || f.labName.trim() !== '')
  const error = (field: string) => problem?.errors?.find((e) => e.field === field)?.message
  const text = (key: Exclude<keyof typeof f, 'due'>, label: string, max: number, hint?: string, more: Record<string, unknown> = {}) => (
    <label className="field"><span>{label}</span>
      <input value={f[key]} maxLength={max} placeholder={hint} aria-invalid={error(key) ? true : undefined} onChange={(e) => set({ [key]: e.target.value })} {...more} />
      {error(key) && <span className="error" role="alert">{error(key)}</span>}
    </label>
  )
  const known = ['clientName', 'clientPhone', 'labName', 'work', 'teeth', 'shade', 'mark', 'dueOn', 'priceSom']
  const today = todayIn()
  return (
    <form className="supplier-card lab-task-form" onSubmit={(e) => {
      e.preventDefault()
      if (!valid || busy) return
      onSave({
        ...(was ? {} : isNew ? { clientName: f.clientName.trim(), clientPhone: f.clientPhone.trim() } : { clientId: Number(client) }),
        ...(askLab ? { labName: f.labName.trim() } : {}),
        work: f.work.trim(), teeth: f.teeth.trim() || undefined, shade: f.shade.trim() || undefined, mark: f.mark.trim() || undefined, dueOn: f.due || undefined, priceSom: som,
      })
    }}>
      <h2>{was ? tr('order', { n: was.number }) : tr('add')}</h2>
      {!was && own.clients.length > 0 && (
        <label className="field"><span>{tr('client')}</span>
          <select value={client} onChange={(e) => setClient(e.target.value)}>
            {own.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="">{tr('newClient')}</option>
          </select>
        </label>
      )}
      {isNew && text('clientName', tr('name'), 80, undefined, { autoComplete: 'off' })}
      {isNew && text('clientPhone', tr('phone'), 20, '0700 123 456', { type: 'tel', inputMode: 'tel', autoComplete: 'off' })}
      {isNew && <p className="hint small">{tr('phoneHint')}</p>}
      {text('work', tr('work'), 80, undefined, { list: id })}
      <datalist id={id}>{[...new Set(own.orders.map((o) => o.work))].map((w) => <option key={w} value={w} />)}</datalist>
      {!was && f.work === '' && (
        <div className="lab-flags">{WORKS[lang].map((w) => <button key={w} type="button" className="btn small lab-chip" onClick={() => set({ work: w })}>{w}</button>)}</div>
      )}
      <div className="lab-task-pair is-text">
        {text('teeth', tr('teeth'), 60, '36, 37')}
        {text('shade', tr('shade'), 20, 'A2')}
      </div>
      {text('mark', tr('mark'), 20, tr('markHint'))}
      <div className="field"><span>{tr('dueLabel')}</span>
        <div className="supplier-days">
          {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
            <button key={key} type="button" className="btn" aria-pressed={f.due === addDays(today, n)} onClick={() => set({ due: addDays(today, n) })}>{tr(key)}</button>
          ))}
        </div>
        <input type="date" aria-label={tr('dueLabel')} min={was?.dueOn && was.dueOn < today ? was.dueOn : today} value={f.due} onChange={(e) => set({ due: e.target.value })} />
        {error('dueOn') && <span className="error" role="alert">{error('dueOn')}</span>}
      </div>
      <label className="field"><span>{tr('price')}</span>
        <input type="number" inputMode="numeric" min={0} value={price} placeholder={tr('optional')} onChange={(e) => setTyped(e.target.value)} />
        {error('priceSom') && <span className="error" role="alert">{error('priceSom')}</span>}
      </label>
      {askLab && text('labName', tr('labName'), 80)}
      {askLab && <p className="hint small">{tr('labNameHint')}</p>}
      {problem && !problem.errors?.some((e) => known.includes(e.field)) && <p className="error" role="alert">{problem.detail ?? tr('failed')}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
