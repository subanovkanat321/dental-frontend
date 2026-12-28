import { useId, useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { phoneFromInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { DateInput } from '../../layout/DateInput'
import { Select } from '../../layout/Select'
import { daysText } from '../../lib/labSite'
import { addDays, somText, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { LabIcon } from './LabIcon'
import { ownText, type OwnOrder } from './labOwnTexts'
import { priceRow, unitPrices, type UnitPrice } from './labPrice'
import { LabShade } from './LabShade'
import { chainText } from './labStages'
import { stageText } from './labStageTexts'
import { LabTeeth } from './LabTeeth'
import { shownTeeth } from './labTeethCodes'
import { LabCard } from './LabUi'
import { perUnits, unitsOf } from './labUnits'
import type { SiteProblem } from '../web'

type Own = Schemas['LabClientViewsOwn']
export type OrderDraft = Schemas['LabClientViewsOrderDraft']

/** Сколько работ прайса — кнопками сразу; остальные — по «Ещё N». */
const CHIPS = 6
/** Чего касаться пальцем, пока нет своего прайса. */
const WORKS = { ru: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа'], ky: ['Коронка', 'Көпүрө', 'Винир', 'Вкладка', 'Протез', 'Капа'] }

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
  const st = stageText(lang)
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
  const row = priceRow(own, f.work)
  const per = row?.per ?? 'UNIT'
  const units = perUnits(per, f.teeth)
  const total = (p: UnitPrice) => Math.round(p.each * units)
  const prices = unitPrices(own, client === '' ? null : Number(client), f.work)
  // Взяли вторую из двух цен — для этой клиники и этой работы; сменили их — снова первая
  const [second, setSecond] = useState('')
  const about = `${client}/${f.work}`
  const chosen = (second === about ? prices[1] : undefined) ?? prices[0]
  const price = typed ?? (chosen ? String(total(chosen)) : '')
  const days = row?.days
  const due = picked ?? (days ? addDays(today, days) : '')
  const som = price.trim() === '' ? undefined : Number(price)
  const isNew = !was && client === ''
  const askLab = !was && !own.labName
  // Чего не хватает — говорим под полем, когда нажали «Сохранить»: серая кнопка без объяснения ни о чём не говорит
  const missing: Partial<Record<keyof typeof f, string>> = {
    ...(isNew && !f.clientName.trim() ? { clientName: tr('needName') } : {}), ...(isNew && !f.clientPhone.trim() ? { clientPhone: tr('needPhone') } : {}),
    ...(!f.work.trim() ? { work: tr('needWork') } : {}), ...(askLab && !f.labName.trim() ? { labName: tr('needName') } : {}),
  }
  const badSum = som !== undefined && !(Number.isInteger(som) && som >= 0)
  const [tried, setTried] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const error = (field: string) => (tried ? missing[field as keyof typeof f] : undefined) ?? problem?.errors?.find((e) => e.field === field)?.message
  const errorLine = (field: string) => error(field) && <span className="error" role="alert">{error(field)}</span>
  const text = (key: keyof typeof f, label: string, max: number, hint?: string, more: Record<string, unknown> = {}) => (
    <label className="field"><span>{label}</span>
      <input value={f[key]} maxLength={max} placeholder={hint} aria-invalid={error(key) ? true : undefined} onChange={(e) => set({ [key]: e.target.value })} {...more} />
      {errorLine(key)}
    </label>
  )
  const known = ['clientName', 'clientPhone', 'labName', 'work', 'teeth', 'shade', 'mark', 'dueOn', 'priceSom']
  // Прайс — кнопками: сначала первые работы, начали печатать — подходящие
  const listed = own.prices.length > 0 ? own.prices.map((p) => p.name) : WORKS[lang]
  const typing = f.work.trim().toLowerCase()
  const fitting = listed.filter((w) => w.toLowerCase().includes(typing))
  const works = allWorks ? fitting : fitting.slice(0, CHIPS)
  const save = () => {
    if (busy) return
    if (Object.keys(missing).length > 0 || badSum) {
      setTried(true)
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus())
      return
    }
    onSave({
      ...(was ? {} : isNew ? { clientName: f.clientName.trim(), clientPhone: phoneFromInput(f.clientPhone) } : { clientId: Number(client) }),
      ...(askLab ? { labName: f.labName.trim() } : {}),
      work: f.work.trim(), teeth: f.teeth.trim() || undefined, shade: f.shade.trim() || undefined, mark: f.mark.trim() || undefined, dueOn: due || undefined, priceSom: som,
    })
  }
  return (
    <form ref={form} className="lab-draft" noValidate onSubmit={(e) => { e.preventDefault(); save() }}>
      {/* Слева — чьё и что, справа — когда и сколько; на телефоне — в том же порядке друг под другом */}
      <div className="lab-draft-col">
        {!was && (
          <LabCard title={tr('forWhom')}>
            {own.clients.length > 0 && (
              <div className="field"><span>{tr('client')}</span>
                <Select aria-label={tr('client')} locale={lang} value={client} onChange={(e) => setClient(e.target.value)}>
                  {own.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="">{tr('newClient')}</option>
                </Select>
              </div>
            )}
            {isNew && text('clientName', tr('name'), 80, undefined, { autoComplete: 'off' })}
            {isNew && (
              <div className="field"><span>{tr('phone')}</span>
                <PhoneInput label={tr('phone')} locale={lang} value={f.clientPhone} invalid={Boolean(error('clientPhone'))} onChange={(clientPhone) => set({ clientPhone })} />
                {errorLine('clientPhone')}
                <span className="hint small">{tr('phoneHint')}</span>
              </div>
            )}
          </LabCard>
        )}
        <LabCard title={tr('workCard')}>
          {text('work', tr('work'), 80, undefined, { list: id })}
          <datalist id={id}>{[...new Set([...own.prices.map((p) => p.name), ...own.orders.map((o) => o.work)])].map((w) => <option key={w} value={w} />)}</datalist>
          {!was && !listed.includes(f.work.trim()) && works.length > 0 && (
            <div className="lab-flags">
              {works.map((w) => <button key={w} type="button" className="btn small lab-chip" onClick={() => set({ work: w })}>{w}</button>)}
              {fitting.length > works.length && <button type="button" className="btn small lab-chip is-more" onClick={() => setAllWorks(true)}>{tr('moreWorks', { n: fitting.length - works.length })}</button>}
            </div>
          )}
          {!was && row && row.stages.length > 0 && <p className="lab-chainline"><LabIcon name="layers" size={17} /><span>{st('chain', { list: chainText(row.stages) })}</span></p>}
          <label className="field"><span className="lab-label">{tr('teeth')}{shownTeeth(f.teeth).length > 0 && <b>{tr('units', { n: unitsOf({ teeth: f.teeth }) })}</b>}</span>
            <input value={f.teeth} maxLength={160} placeholder={tr('teethHint')} aria-invalid={error('teeth') ? true : undefined} onChange={(e) => set({ teeth: e.target.value })} />
            {errorLine('teeth')}
          </label>
          <LabTeeth lang={lang} value={f.teeth} onChange={(teeth) => set({ teeth })} />
          <LabShade label={tr('shadeScale')} value={f.shade} onChange={(shade) => set({ shade })}>{text('shade', tr('shade'), 20, 'A2', { autoCapitalize: 'characters', autoComplete: 'off' })}</LabShade>
        </LabCard>
      </div>
      <div className="lab-draft-col is-side">
        <LabCard title={tr('whenHow')}>
          <div className="field"><span>{tr('dueLabel')}</span>
            <div className="lab-days">
              {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
                <button key={key} type="button" className="btn" aria-pressed={due === addDays(today, n)} onClick={() => setPicked(addDays(today, n))}>{tr(key)}</button>
              ))}
            </div>
            <DateInput weekday locale={lang} aria-label={tr('dueLabel')} placeholder={tr('dueOther')} min={was?.dueOn && was.dueOn < today ? was.dueOn : today} value={due} onChange={(e) => setPicked(e.target.value)} />
            {picked == null && days != null && <span className="hint small">{tr('dueByPrice', { days: daysText(days, lang) })}</span>}
            {errorLine('dueOn')}
          </div>
          <div className="lab-sum">
            <label className="field"><span>{tr('price')}</span>
              <input type="number" inputMode="numeric" min={0} value={price} placeholder={tr('optional')} aria-invalid={(tried && badSum) || error('priceSom') ? true : undefined} onChange={(e) => setTyped(e.target.value)} />
              {typed == null && chosen && <span className="hint small">{tr(chosen.from === 'price' ? 'byPrice' : 'byClient')}{per !== 'UNIT' && ` ${st(per)}`}{units > 1 && ` · ${tr('unitPrice', { n: units, som: somText(Math.round(chosen.each)) })}`}</span>}
              {tried && badSum && <span className="error" role="alert">{tr('badSum')}</span>}
              {errorLine('priceSom')}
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
        </LabCard>
        {problem && !problem.errors?.some((e) => known.includes(e.field)) && <p className="error" role="alert">{problem.detail ?? tr('failed')}</p>}
        <div className="lab-savebar is-form">
          <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
          <button type="submit" className="btn primary" disabled={busy}>{tr('save')}</button>
        </div>
      </div>
    </form>
  )
}
