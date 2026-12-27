import { useId, useState } from 'react'

import type { Schemas } from '../../api/client'
import { addDays, somText, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { daysText } from '../../lib/labSite'
import { ownText, type OwnOrder } from './labOwnTexts'
import { priceRow, unitPrices, type UnitPrice } from './labPrice'
import { LabTeeth } from './LabTeeth'
import { unitsOf } from './labUnits'
import type { SiteProblem } from '../web'

type Own = Schemas['LabClientViewsOwn']
export type OrderDraft = Schemas['LabClientViewsOrderDraft']

/** Сколько работ прайса — кнопками сразу; остальные — по «Ещё N». */
const CHIPS = 6
/** Чего касаться пальцем, пока нет своего прайса. */
const WORKS = { ru: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа'], ky: ['Коронка', 'Көпүрө', 'Винир', 'Вкладка', 'Протез', 'Капа'] }

/** Шкала VITA и отбеленные — подсказкой в поле «Цвет»: печатать «A3.5» не надо. */
const SHADES = ['A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4', 'BL1', 'BL2', 'BL3', 'BL4']

/**
 * Новый заказ клиники вне Tish или правка (was); like — «Повторить заказ»: клиника, работа и цвет оттуда. Клиника — последняя, с
 * которой работали. Сумма и срок подставляются сами: цена единицы из прайса или прошлая этой клинике (unitPrices), на число зубов;
 * срок — обычный для работы. Вписали своё — его не трогаем.
 */
export function LabOwnForm({ lang, own, was, like, client: given, busy, problem, onSave, onCancel }: {
  lang: LinkLang; own: Own; was?: OwnOrder; like?: OwnOrder; client?: number; busy: boolean; problem?: SiteProblem | null
  onSave: (draft: OrderDraft) => void; onCancel: () => void
}) {
  const tr = ownText(lang)
  const id = useId()
  const latest = own.orders.reduce<OwnOrder | null>((a, o) => !a || o.id > a.id ? o : a, null)
  const [client, setClient] = useState(String(like?.clientId ?? given ?? latest?.clientId ?? own.clients[0]?.id ?? ''))
  const [f, setF] = useState({ clientName: '', clientPhone: '', labName: '', work: (was ?? like)?.work ?? '', teeth: was?.teeth ?? '', shade: (was ?? like)?.shade ?? '', mark: was?.mark ?? '' })
  const [picked, setPicked] = useState<string | null>(was ? was.dueOn ?? '' : null)
  const [typed, setTyped] = useState<string | null>(was ? String(was.priceSom ?? '') : null)
  const [allWorks, setAllWorks] = useState(false)
  const set = (part: Partial<typeof f>) => setF((x) => ({ ...x, ...part }))
  const today = todayIn()
  // Прошлый мост был из трёх единиц, этот из двух — подставляем цену за две, а не прошлую сумму
  const units = unitsOf({ teeth: f.teeth })
  const total = (p: UnitPrice) => Math.round(p.each * units)
  const prices = unitPrices(own, client === '' ? null : Number(client), f.work)
  // Взяли вторую из двух цен — для этой клиники и этой работы; сменили их — снова первая
  const [second, setSecond] = useState('')
  const about = `${client}/${f.work}`
  const chosen = (second === about ? prices[1] : undefined) ?? prices[0]
  const price = typed ?? (chosen ? String(total(chosen)) : '')
  const days = priceRow(own, f.work)?.days
  const due = picked ?? (days ? addDays(today, days) : '')
  const som = price.trim() === '' ? undefined : Number(price)
  const isNew = !was && client === ''
  const askLab = !was && !own.labName
  const valid = f.work.trim() !== '' && (som === undefined || (Number.isInteger(som) && som >= 0)) && (!isNew || (f.clientName.trim() !== '' && f.clientPhone.trim() !== '')) && (!askLab || f.labName.trim() !== '')
  const error = (field: string) => problem?.errors?.find((e) => e.field === field)?.message
  const text = (key: keyof typeof f, label: string, max: number, hint?: string, more: Record<string, unknown> = {}) => (
    <label className="field"><span>{label}</span>
      <input value={f[key]} maxLength={max} placeholder={hint} aria-invalid={error(key) ? true : undefined} onChange={(e) => set({ [key]: e.target.value })} {...more} />
      {error(key) && <span className="error" role="alert">{error(key)}</span>}
    </label>
  )
  const known = ['clientName', 'clientPhone', 'labName', 'work', 'teeth', 'shade', 'mark', 'dueOn', 'priceSom']
  // Прайс — кнопками: сначала первые работы, начали печатать — подходящие
  const listed = own.prices.length > 0 ? own.prices.map((p) => p.name) : WORKS[lang]
  const typing = f.work.trim().toLowerCase()
  const fitting = listed.filter((w) => w.toLowerCase().includes(typing))
  const works = allWorks ? fitting : fitting.slice(0, CHIPS)
  return (
    <form className="lab-card lab-draft" onSubmit={(e) => {
      e.preventDefault()
      if (!valid || busy) return
      onSave({
        ...(was ? {} : isNew ? { clientName: f.clientName.trim(), clientPhone: f.clientPhone.trim() } : { clientId: Number(client) }),
        ...(askLab ? { labName: f.labName.trim() } : {}),
        work: f.work.trim(), teeth: f.teeth.trim() || undefined, shade: f.shade.trim() || undefined, mark: f.mark.trim() || undefined, dueOn: due || undefined, priceSom: som,
      })
    }}>
      {/* Слева — чьё и что, справа — когда и сколько; на телефоне — в том же порядке друг под другом */}
      <div className="lab-draft-col">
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
        <datalist id={id}>{[...new Set([...own.prices.map((p) => p.name), ...own.orders.map((o) => o.work)])].map((w) => <option key={w} value={w} />)}</datalist>
        {!was && !listed.includes(f.work.trim()) && works.length > 0 && (
          <div className="lab-flags">
            {works.map((w) => <button key={w} type="button" className="btn small lab-chip" onClick={() => set({ work: w })}>{w}</button>)}
            {fitting.length > works.length && <button type="button" className="btn small lab-chip is-more" onClick={() => setAllWorks(true)}>{tr('moreWorks', { n: fitting.length - works.length })}</button>}
          </div>
        )}
        <div className="lab-task-pair is-text">
          {text('teeth', tr('teeth'), 60, '36, 37')}
          {text('shade', tr('shade'), 20, 'A2', { list: `${id}-shade`, autoCapitalize: 'characters' })}
        </div>
        <datalist id={`${id}-shade`}>{SHADES.map((s) => <option key={s} value={s} />)}</datalist>
        <LabTeeth lang={lang} value={f.teeth} onChange={(teeth) => set({ teeth })} />
      </div>
      <div className="lab-draft-col">
        <div className="field"><span>{tr('dueLabel')}</span>
          <div className="lab-days">
            {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
              <button key={key} type="button" className="btn" aria-pressed={due === addDays(today, n)} onClick={() => setPicked(addDays(today, n))}>{tr(key)}</button>
            ))}
          </div>
          <input type="date" aria-label={tr('dueLabel')} min={was?.dueOn && was.dueOn < today ? was.dueOn : today} value={due} onChange={(e) => setPicked(e.target.value)} />
          {picked == null && days != null && <span className="hint small">{tr('dueByPrice', { days: daysText(days, lang) })}</span>}
          {error('dueOn') && <span className="error" role="alert">{error('dueOn')}</span>}
        </div>
        <div className="lab-sum">
          <label className="field"><span>{tr('price')}</span>
            <input type="number" inputMode="numeric" min={0} value={price} placeholder={tr('optional')} onChange={(e) => setTyped(e.target.value)} />
            {typed == null && chosen && <span className="hint small">{tr(chosen.from === 'price' ? 'byPrice' : 'byClient')}{units > 1 && ` · ${tr('unitPrice', { n: units, som: somText(Math.round(chosen.each)) })}`}</span>}
            {error('priceSom') && <span className="error" role="alert">{error('priceSom')}</span>}
          </label>
          {/* Другая известная цена — одним нажатием: прайс, когда подставили прошлую, и наоборот */}
          {prices.some((p) => total(p) !== som) && (
            <div className="lab-flags">
              {prices.filter((p) => total(p) !== som).map((p) => (
                <button key={p.from} type="button" className="btn small lab-chip" onClick={() => { setTyped(null); setSecond(p === prices[0] ? '' : about) }}>{tr(p.from === 'price' ? 'usePrice' : 'useClient', { som: somText(total(p)) })}</button>
              ))}
            </div>
          )}
        </div>
        {text('mark', tr('mark'), 20, tr('markHint'))}
        {askLab && text('labName', tr('labName'), 80)}
        {askLab && <p className="hint small">{tr('labNameHint')}</p>}
      </div>
      {problem && !problem.errors?.some((e) => known.includes(e.field)) && <p className="error" role="alert">{problem.detail ?? tr('failed')}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
