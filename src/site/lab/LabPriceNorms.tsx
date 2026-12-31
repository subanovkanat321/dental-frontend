import { useEffect, useState } from 'react'

import { Select } from '../../layout/Select'
import { getJson } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import type { NormDraft } from './labStages'
import { digits } from './labStockDraft'
import { stockText, type Stock, type StockItem } from './labStockTexts'
import { LabCard } from './LabUi'
import type { Per } from './labUnits'

const MAX = 10

/** «Списывать со склада» у работы прайса: 1 диск на 20 зубов. Готов заказ — материал спишется сам (V602 бэкенда). */
export function LabPriceNorms({ norms, per, error, onChange }: { norms: NormDraft[]; per: Per; error?: string; onChange: (norms: NormDraft[]) => void }) {
  const { lang } = useLab()
  const t = stockText(lang)
  const [items, setItems] = useState<StockItem[] | null>(null)
  useEffect(() => { void getJson<Stock>('/web/l/stock').then((r) => { if (r.data) setItems(r.data.items) }) }, [])
  if (!items || items.length === 0) return null
  const left = items.filter((i) => !norms.some((n) => n.itemId === i.id))
  const change = (at: number, part: Partial<NormDraft>) => onChange(norms.map((n, i) => i === at ? { ...n, ...part } : n))
  return (
    <LabCard title={t('norms')} hint={t('normsHint')}>
      {norms.length > 0 && <ul className="lab-norms">{norms.map((n, at) => {
        const item = items.find((i) => i.id === n.itemId)
        const name = item?.name ?? ''
        return (
          <li key={n.itemId}>
            <div className="field"><Select aria-label={t('normItem')} locale={lang} value={String(n.itemId)} onChange={(e) => change(at, { itemId: Number(e.target.value) })}>
              {items.filter((i) => i.id === n.itemId || left.includes(i)).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select></div>
            <div className="lab-norm-count">
              <label className="field"><input inputMode="numeric" autoComplete="off" aria-label={t('normQty', { name })} value={n.qty} onChange={(e) => change(at, { qty: digits(e.target.value).slice(0, 3) })} /></label>
              <span>{item?.unit} {t('normOn')}</span>
              <label className="field"><input inputMode="numeric" autoComplete="off" aria-label={t('normWorks', { name })} value={n.works} onChange={(e) => change(at, { works: digits(e.target.value).slice(0, 4) })} /></label>
              <span>{t(`norm${per}`)}</span>
              <button type="button" className="lab-iconbtn" aria-label={`${t('dropLine')}: ${name}`} onClick={() => onChange(norms.filter((_, i) => i !== at))}><LabIcon name="close" /></button>
            </div>
          </li>
        )
      })}</ul>}
      {error && <p className="error" role="alert">{error}</p>}
      {left.length > 0 && norms.length < MAX && <button type="button" className="btn lab-start-btn" onClick={() => onChange([...norms, { itemId: left[0]!.id, qty: '1', works: '1' }])}><LabIcon name="plus" size={18} />{t('normAdd')}</button>}
    </LabCard>
  )
}
