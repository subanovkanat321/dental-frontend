import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { phoneFromInput, phoneToInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { somText } from '../../lib/time'
import { sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { ownOrderHref } from './labRoute'
import { stockText, type StockItem } from './labStockTexts'
import { LabCard, LabPage } from './LabUi'

type Line = { itemId: string; qty: string; som: string }
const NEW = 'new'

/** «Продать клинике»: детали, количество, цена. Продажа — обычный заказ клиники, сразу отданный: долг, оплата и её страница работают сами. */
export function LabStockSale({ items }: { items: StockItem[] }) {
  const { lang, data: { own }, busy, act, go, toast, can } = useLab()
  const t = stockText(lang)
  const [client, setClient] = useState(own.clients.length === 0 ? NEW : own.clients.length === 1 ? String(own.clients[0]!.id) : '')
  const [who, setWho] = useState({ name: '', phone: phoneToInput(undefined), lab: '' })
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: '1', som: '' }])
  const set = (at: number, part: Partial<Line>) => setLines(lines.map((l, i) => i === at ? { ...l, ...part } : l))
  const itemOf = (l: Line) => items.find((i) => String(i.id) === l.itemId)
  const total = lines.reduce((sum, l) => sum + Number(l.qty) * Number(l.som), 0)
  const ready = lines.every((l) => itemOf(l) && Number(l.qty) > 0) && (client === NEW ? who.name.trim() && phoneFromInput(who.phone) : client) && (own.labName || who.lab.trim())
  const save = async () => {
    const body = {
      ...(client === NEW ? { clientName: who.name.trim(), clientPhone: phoneFromInput(who.phone) || undefined } : { clientId: Number(client) }),
      ...(own.labName ? {} : { labName: who.lab.trim() }),
      lines: lines.map((l) => ({ itemId: Number(l.itemId), qty: Number(l.qty), unitSom: can.money && l.som !== '' ? Number(l.som) : undefined })),
    } satisfies Schemas['LabStockViewsSale']
    let order: Schemas['LabClientViewsOrder'] | null = null
    const ok = await act(async () => {
      const r = await sendSite<Schemas['LabClientViewsOrder']>('POST', '/web/l/stock/sales', body)
      order = r.data
      return r
    })
    if (!ok || !order) return
    go(ownOrderHref((order as Schemas['LabClientViewsOrder']).id), true)
    if (can.money) toast({ text: t('sold') })
  }
  return (
    <LabPage title={t('sellTitle')} back={{ href: '#/stock', label: t('title') }}>
      <form className="lab-task-form lab-sale" noValidate onSubmit={(e) => { e.preventDefault(); void save() }}>
        <LabCard title={t('client')}>
          <div className="lab-fields">
            {own.clients.length > 0 && (
              <div className="field">
                <Select aria-label={t('client')} locale={lang} value={client} onChange={(e) => setClient(e.target.value)}>
                  <option value="">—</option>
                  {own.clients.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
                  <option value={NEW}>{t('newClient')}</option>
                </Select>
              </div>
            )}
            {client === NEW && (
              <>
                <label className="field"><span>{t('clientName')}</span><input value={who.name} maxLength={80} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
                <div className="field"><span>{t('phone')}</span><PhoneInput label={t('phone')} locale={lang} value={who.phone} onChange={(phone) => setWho({ ...who, phone })} /></div>
              </>
            )}
            {!own.labName && <label className="field"><span>{t('labName')}</span><input value={who.lab} maxLength={80} onChange={(e) => setWho({ ...who, lab: e.target.value })} /></label>}
          </div>
        </LabCard>
        <LabCard title={t('what')}>
          <ul className="lab-sale-lines">
            {lines.map((l, at) => {
              const item = itemOf(l)
              const free = items.filter((i) => i.id === item?.id || !lines.some((o) => o.itemId === String(i.id)))
              return (
                <li key={at}>
                  <div className="lab-fields">
                    <div className="field"><span>{t('name')}</span>
                      <Select aria-label={`${t('name')} ${at + 1}`} locale={lang} value={l.itemId} onChange={(e) => set(at, { itemId: e.target.value, som: String(items.find((i) => String(i.id) === e.target.value)?.sellSom ?? '') })}>
                        <option value="">—</option>
                        {free.map((i) => <option key={i.id} value={String(i.id)} disabled={i.qty < 1}>{`${i.name} · ${t('left', { n: i.qty })}`}</option>)}
                      </Select>
                    </div>
                    <div className={can.money ? 'lab-stock-pair' : undefined}>
                      <label className="field"><span>{t('qty')}</span><input inputMode="numeric" autoComplete="off" value={l.qty} aria-invalid={item && Number(l.qty) > item.qty ? true : undefined} onChange={(e) => set(at, { qty: e.target.value.replace(/\D/g, '').slice(0, 2) })} />{item && Number(l.qty) > item.qty && <span className="error" role="alert">{t('left', { n: item.qty })}</span>}</label>
                      {can.money && <label className="field"><span>{t('each')}</span><SomInput value={l.som} onChange={(som) => set(at, { som })} /></label>}
                    </div>
                  </div>
                  {lines.length > 1 && <button type="button" className="btn small" onClick={() => setLines(lines.filter((_, i) => i !== at))}><LabIcon name="trash" size={16} />{t('dropLine')}</button>}
                </li>
              )
            })}
          </ul>
          {lines.length < Math.min(items.length, 20) && <button type="button" className="btn lab-start-btn" onClick={() => setLines([...lines, { itemId: '', qty: '1', som: '' }])}><LabIcon name="plus" size={18} />{t('line')}</button>}
          {can.money && total > 0 && <dl className="lab-facts"><div className="is-total"><dt>{t('total')}</dt><dd className="num">{somText(total)}</dd></div></dl>}
          <button type="submit" className="btn primary lab-start-btn" disabled={busy || !ready}>{t('sellBtn')}</button>
        </LabCard>
      </form>
    </LabPage>
  )
}
