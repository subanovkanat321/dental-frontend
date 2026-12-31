import { useCallback, useEffect, useState } from 'react'

import { SomInput } from '../../layout/SomInput'
import { ask } from '../../lib/confirm'
import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { getJson, patchJson, sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import { LabSearch } from './LabList'
import { matches } from './labListTexts'
import { ownOrderHref, tishOrderHref } from './labRoute'
import { LabStockSale } from './LabStockSale'
import { digits, type StockDraft, type StockKind as Kind } from './labStockDraft'
import { byNeed, isLow, stockText, type Stock, type StockItem, type StockMove } from './labStockTexts'
import { LabCard, LabEmpty, LabFold, LabPage } from './LabUi'

const KINDS: { kind: Kind; icon: LabIconName }[] = [{ kind: 'IN', icon: 'plus' }, { kind: 'OUT', icon: 'up' }, { kind: 'COUNT', icon: 'refresh' }]
const MOVES_SHOWN = 8
/** Поиск нужен, когда список уже не помещается на экран. */
const SEARCH_FROM = 8

/** «Склад»: сколько чего осталось и что пора заказать; пришло, взяли, пересчитали — нажатием на позицию, продажа — заказом клинике. */
export function LabStock({ selling, draft }: { selling: boolean; draft?: StockDraft }) {
  const { lang, tr, data, act, go } = useLab()
  const t = stockText(lang)
  const [stock, setStock] = useState<Stock | null>(null)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState<number | 'new' | null>(draft?.item ?? null)
  const [query, setQuery] = useState('')
  const load = useCallback(() => getJson<Stock>('/web/l/stock').then((r) => {
    setError(!r.data)
    if (r.data) setStock(r.data)
  }), [])
  // Обновили страницу после «пришло 10» — форма не должна открыться второй раз с тем же числом
  useEffect(() => { if (draft) window.history.replaceState(window.history.state, '', '#/stock') }, [draft])
  // Остаток меняется и без этого экрана: продажу удалили, коллега записал приход
  useEffect(() => { void load() }, [load, data])
  if (!stock) return <LabPage title={t('title')}>{error ? <p className="error" role="alert">{tr('noData')}</p> : <p className="hint">{tr('loading')}</p>}</LabPage>
  if (selling && stock.items.length > 0) return <LabStockSale items={stock.items} />
  const add = <button type="button" className={stock.items.length > 0 ? 'btn' : 'btn primary'} onClick={() => setOpen('new')}><LabIcon name="plus" size={18} />{t('add')}</button>
  const shown = byNeed(stock.items).filter((i) => !query.trim() || matches(query, i.name))
  return (
    <LabPage title={t('title')} actions={stock.items.length > 0 && <>{open !== 'new' && add}<button type="button" className="btn primary" onClick={() => go('#/stock?sell=1')}><LabIcon name="receipt" size={18} />{t('sellBtn')}</button></>}>
      {open === 'new' && <LabCard title={t('addTitle')}><ItemForm onDone={() => setOpen(null)} /></LabCard>}
      {stock.items.length === 0 ? open !== 'new' && <LabEmpty icon="box" title={t('empty')} hint={t('emptyHint')}>{add}</LabEmpty> : (
        <>
          <LabCard title={t('items')} count={stock.items.length}>
            {stock.items.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} label={t('find')} />}
            {shown.length === 0 && <p className="hint">{t('nothing')}</p>}
            <ul className="lab-stock">
              {shown.map((i) => <Item key={i.id} item={i} open={open === i.id} draft={draft?.item === i.id ? draft : undefined} onOpen={(on) => setOpen(on ? i.id : null)} />)}
            </ul>
          </LabCard>
          <Moves moves={stock.moves} onUndo={(m) => act(() => sendSite('DELETE', `/web/l/stock/moves/${m.id}`))} />
        </>
      )}
    </LabPage>
  )
}

function Item({ item: i, open, draft, onOpen }: { item: StockItem; open: boolean; draft?: StockDraft; onOpen: (open: boolean) => void }) {
  const { lang, busy, act, can } = useLab()
  const t = stockText(lang)
  const [form, setForm] = useState<Kind | 'edit' | null>(draft?.kind ?? null)
  // Сказанное Альтрону число — один раз: после сохранения следующий приход начинается с пустого поля
  const [said, setSaid] = useState(draft?.qty ?? '')
  const done = () => { setForm(null); setSaid(''); onOpen(false) }
  const remove = async () => {
    if (await ask(t('removeAsk', { name: i.name }), { ok: t('removeOk'), cancel: t('cancel'), danger: true }) && await act(() => sendSite('DELETE', `/web/l/stock/${i.id}`))) done()
  }
  return (
    <li className={open ? 'is-open' : undefined}>
      <button type="button" className="lab-stock-row" aria-expanded={open} onClick={() => { setForm(null); setSaid(''); onOpen(!open) }}>
        <span><strong>{i.name}</strong>{can.money && i.sellSom != null && <small className="hint">{t('price', { som: somText(i.sellSom) })}</small>}
          {i.enough != null && i.qty > 0 && <small className="hint">{t('enough', { n: i.enough })}</small>}{i.lot && <small className="hint">{t('lot', { lot: i.lot })}</small>}</span>
        <span className="lab-stock-qty">{isLow(i) && <small className="is-late">{t(i.qty > 0 ? 'low' : 'none')}</small>}<b className="num">{i.qty} {i.unit}</b></span>
      </button>
      {open && (form === 'edit' ? <ItemForm was={i} onDone={done} /> : form ? <MoveForm item={i} kind={form} said={said} onDone={done} onCancel={() => setForm(null)} /> : (
        <div className="lab-flags">
          {KINDS.map((k) => <button key={k.kind} type="button" className="btn small lab-chip" onClick={() => setForm(k.kind)}><LabIcon name={k.icon} size={16} />{t(k.kind)}</button>)}
          <button type="button" className="btn small lab-chip" onClick={() => setForm('edit')}><LabIcon name="edit" size={16} />{t('edit')}</button>
          <button type="button" className="btn small lab-chip" disabled={busy} onClick={() => void remove()}><LabIcon name="trash" size={16} />{t('remove')}</button>
        </div>
      ))}
    </li>
  )
}

function MoveForm({ item, kind, said, onDone, onCancel }: { item: StockItem; kind: Kind; said: string; onDone: () => void; onCancel: () => void }) {
  const { lang, busy, act, can } = useLab()
  const t = stockText(lang)
  const [qty, setQty] = useState(said)
  const [som, setSom] = useState('')
  const [note, setNote] = useState('')
  const [lot, setLot] = useState('')
  const save = async () => {
    if (await act(() => sendSite('POST', `/web/l/stock/${item.id}/moves`, { kind, qty: Number(qty), som: Number(som) || undefined, note: note.trim() || undefined, lot: lot.trim() || undefined }))) onDone()
  }
  return (
    <form className="lab-task-form" noValidate onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="lab-fields">
        <label className="field"><span>{t(kind === 'COUNT' ? 'real' : 'qty')}, {item.unit}</span><input autoFocus inputMode="numeric" autoComplete="off" value={qty} onChange={(e) => setQty(digits(e.target.value))} /></label>
        {kind === 'IN' && can.money && <label className="field"><span>{t('paid')}</span><SomInput value={som} onChange={setSom} /><small className="hint">{t('paidHint')}</small></label>}
        {kind === 'IN' && <label className="field"><span>{t('lotLabel')}</span><input value={lot} maxLength={40} autoComplete="off" placeholder={t('lotPh')} onChange={(e) => setLot(e.target.value)} /></label>}
        <label className="field"><span>{t('note')}</span><input value={note} maxLength={100} placeholder={t('notePh')} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || qty === '' || (kind !== 'COUNT' && !Number(qty))}>{t(kind)}</button>
        <button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button>
      </div>
    </form>
  )
}

function ItemForm({ was, onDone }: { was?: StockItem; onDone: () => void }) {
  const { lang, busy, act, can } = useLab()
  const t = stockText(lang)
  const [name, setName] = useState(was?.name ?? '')
  const [unit, setUnit] = useState(was?.unit ?? t('unitPh'))
  const [qty, setQty] = useState('')
  const [min, setMin] = useState(was?.minQty == null ? '' : String(was.minQty))
  const [sell, setSell] = useState(was?.sellSom == null ? '' : String(was.sellSom))
  const save = async () => {
    const draft = { name: name.trim(), unit: unit.trim() || undefined, minQty: min === '' ? undefined : Number(min), sellSom: sell === '' ? undefined : Number(sell) }
    if (await act(() => was ? patchJson(`/web/l/stock/${was.id}`, draft) : sendSite('POST', '/web/l/stock', { ...draft, qty: Number(qty) }))) onDone()
  }
  return (
    <form className="lab-task-form" noValidate onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="lab-fields">
        <label className="field"><span>{t('name')}</span><input autoFocus value={name} maxLength={80} placeholder={t('namePh')} onChange={(e) => setName(e.target.value)} /></label>
        <div className="lab-stock-pair">
          {!was && <label className="field"><span>{t('have')}</span><input inputMode="numeric" autoComplete="off" value={qty} placeholder="0" onChange={(e) => setQty(digits(e.target.value))} /></label>}
          <label className="field"><span>{t('unit')}</span><input value={unit} maxLength={10} placeholder={t('unitPh')} onChange={(e) => setUnit(e.target.value)} /></label>
        </div>
        <label className="field"><span>{t('min')}</span><input inputMode="numeric" autoComplete="off" value={min} placeholder={t('minPh')} onChange={(e) => setMin(digits(e.target.value))} /></label>
        {can.money && <label className="field"><span>{t('sell')}</span><SomInput value={sell} onChange={setSell} /><small className="hint">{t('sellHint')}</small></label>}
      </div>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{t('save')}</button>
        <button type="button" className="btn" onClick={onDone}>{t('cancel')}</button>
      </div>
    </form>
  )
}

/** Движения: кто что забрал и когда; ошиблись — отменить. Продажу отменяют в её заказе. Свёрнуты: в заголовке — последнее. */
function Moves({ moves, onUndo }: { moves: StockMove[]; onUndo: (m: StockMove) => Promise<boolean> }) {
  const { lang, busy, can } = useLab()
  const t = stockText(lang)
  const [all, setAll] = useState(false)
  const undo = async (m: StockMove) => {
    const text = [t('undoAsk', { what: `${t(m.kind === 'COUNT' ? 'counted' : m.kind)}: ${m.itemName}` }), m.kind === 'IN' && m.som != null && t('undoSpent', { som: somText(m.som) })].filter(Boolean).join(' ')
    if (await ask(text, { ok: t('undo'), cancel: t('no'), danger: true })) await onUndo(m)
  }
  const last = moves[0]
  return (
    <LabFold id="stock-moves" title={t('moves')} brief={last ? `${linkDayText(lang, dateOf(last.at))} · ${last.itemName} ${last.qty > 0 ? '+' : '−'}${Math.abs(last.qty)}` : t('noMoves')}>
      {moves.length === 0 ? <p className="hint">{t('noMoves')}</p> : (
        <ul className="lab-lines">
          {(all ? moves : moves.slice(0, MOVES_SHOWN)).map((m) => {
            const byNorm = m.kind === 'OUT' && m.orderNumber != null
            const about = [linkDayText(lang, dateOf(m.at)), t(m.kind === 'COUNT' ? 'counted' : byNorm ? 'byNorm' : m.kind), byNorm && t('order', { n: m.orderNumber! }), m.clientName, m.som != null && somText(m.som), m.lot && t('lot', { lot: m.lot }), m.note].filter(Boolean).join(' · ')
            const href = m.orderId != null ? ownOrderHref(m.orderId) : m.labId != null ? tishOrderHref(m.labId, m.orderNumber!) : null
            const inside = <><span>{m.itemName}<small className="hint">{about}</small></span><strong className="num">{m.qty > 0 ? '+' : '−'}{Math.abs(m.qty)} {m.unit}</strong></>
            return (
              <li key={m.id}>
                {href ? <a href={href} title={t('toOrder')}>{inside}<LabIcon name="next" size={18} /></a> : <span className="lab-line">{inside}</span>}
                {m.kind !== 'SALE' && (m.som == null || can.money) && <button type="button" className="lab-iconbtn" disabled={busy} aria-label={`${t('undo')}: ${m.itemName}`} title={t('undo')} onClick={() => void undo(m)}><LabIcon name="close" /></button>}
              </li>
            )
          })}
        </ul>
      )}
      {!all && moves.length > MOVES_SHOWN && <button type="button" className="lab-more" onClick={() => setAll(true)}>{t('more', { n: moves.length - MOVES_SHOWN })}</button>}
    </LabFold>
  )
}
