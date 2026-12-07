import { useEffect, useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { ask } from '../../lib/confirm'
import { isAssistant } from '../../lib/roles'
import { openLink } from '../../lib/telegram'
import { whatsappUrl } from '../../lib/texts'
import { CITY_BUTTON } from '../../citydir/api'
import { CityDirectory } from '../../citydir/CityDirectory'
import { EmptyState } from '../../layout/EmptyState'
import { Fold } from '../../layout/Fold'
import { HeadTools } from '../../layout/PageHead'
import { Loading } from '../../layout/Loading'
import { CalmRow, RowMenu, type MenuItem } from '../../patients/CalmList'
import { plural } from '../../lib/plural'
import { formatPhone, somText, timeOf } from '../../lib/time'
import { AddToOrderSheet } from './AddToOrderSheet'
import { OrderLinkSheet } from './OrderLinkSheet'
import { SupplierSelect } from './SupplierSelect'
import { QtyHints, QtyStepper } from './QtyStepper'
import { ReceiveSheet } from './ReceiveSheet'
import { SuppliersDialog } from './SuppliersDialog'
import {
  dayText, itemsText, qtyHints, supplierLine, useCancelOrder, usePurchases, useSendOrder, useSuppliers, useSupplyOrder,
  type DraftGroup, type DraftItem, type Order,
} from './api'
import '../../lab/lab.css'
import './purchase.css'

type Me = Schemas['BookingViewsMe']

/**
 * «Склад → Заказ»: список к закупке собирается сам — что ниже порога и что добавили вручную, количество — до запаса
 * на месяц по расходу за 30 дней (можно поправить). Спокойным списком по поставщикам: у каждого — «Отправить в
 * WhatsApp» с готовым текстом (своим нажатием, массовой отправки нет). Отправленные — «Ждём», с «Пришло».
 * Цены и суммы — не ассистенту (сервер их и не пришлёт).
 */
export function PurchaseTab({ me, supplies }: { me: Me; supplies: Schemas['SupplyView'][] }) {
  const list = usePurchases()
  const suppliers = useSuppliers()
  const [directory, setDirectory] = useState<false | 'list' | 'new'>(false)
  const [city, setCity] = useState(false)
  const [receiving, setReceiving] = useState<Order | null>(null)
  const [linking, setLinking] = useState<Order | null>(null)
  const [adding, setAdding] = useState(false)
  const cancel = useCancelOrder()
  const data = list.data
  const waiting = (data?.orders ?? []).filter((o) => o.status === 'SENT')
  const received = (data?.orders ?? []).filter((o) => o.status === 'RECEIVED')
  const inList = new Set((data?.groups ?? []).flatMap((g) => g.items.map((i) => i.supplyId)))
  const inOrders = new Set(waiting.flatMap((o) => o.items.map((i) => i.supplyId)))
  const addable = supplies.filter((s) => !inList.has(s.id) && !inOrders.has(s.id))
  const groups = data?.groups ?? []
  const named = new Set(groups.filter((g) => g.supplierId != null).map((g) => g.supplierId)).size
  const positions = groups.reduce((n, g) => n + g.items.filter((i) => i.toOrder > 0).length, 0)
  const summary = positions === 0 ? (data ? 'К заказу пока ничего' : '')
    : [named > 0 ? `${named} ${plural(named, 'поставщик', 'поставщика', 'поставщиков')}` : null,
      `${positions} ${plural(positions, 'позиция', 'позиции', 'позиций')}`].filter(Boolean).join(' · ')

  return (
    <div className="calm-stack purchase">
      <HeadTools>
        <button type="button" className="btn" onClick={() => setDirectory('list')}>Поставщики</button>
        <button type="button" className="btn" onClick={() => setCity(true)}>{CITY_BUTTON}</button>
      </HeadTools>

      {/* Сводка над карточками: сколько поставщиков и позиций, и «＋ В заказ» */}
      <div className="purchase-summary">
        <span>{summary}</span>
        <button type="button" className="btn primary" onClick={() => setAdding(true)} disabled={addable.length === 0}>＋ В заказ</button>
      </div>

      {adding && <AddToOrderSheet supplies={addable} suppliers={suppliers.data ?? []} orders={data?.orders ?? []} onClose={() => setAdding(false)} />}
      {list.isPending && <Loading />}
      {list.error && <p className="error">{list.error.message}</p>}
      {data && data.groups.length === 0 && waiting.length === 0 && (
        <EmptyState fill title="Заказывать нечего">
          Материал опустится до минимума — он сам появится здесь, с количеством на месяц. Нужно что-то ещё — «＋ В заказ».
        </EmptyState>
      )}
      {suppliers.data?.length === 0 && (
        <p className="city-hint">
          {(data?.groups.length ?? 0) > 0 ? 'Добавьте поставщиков — тогда заказ уйдёт в WhatsApp готовым текстом. ' : 'Поставщиков в списке пока нет. '}
          <button type="button" className="city-link" onClick={() => setCity(true)}>Возьмите из справочника Бишкека</button>
        </p>
      )}

      {data?.groups.map((g) => (
        <GroupBlock key={`${g.supplierId ?? 'none'}-${g.doctorId ?? 'clinic'}`} group={g} me={me} suppliers={suppliers.data ?? []}
          onNewSupplier={() => setDirectory('new')} />
      ))}

      {waiting.length > 0 && (
        <section className="calm-day" aria-label="Отправлено — ждём">
          <h3>Отправлено — ждём <span className="hint">{waiting.length}</span></h3>
          <ul className="calm-list">
            {waiting.map((o) => {
              const items: MenuItem[] = [{ label: 'Ссылка для поставщика', onSelect: () => setLinking(o) }, {
                label: 'Отменить заказ', tone: 'bad', onSelect: async () => {
                  if (await ask(`Отменить заказ у «${o.supplierName}»? Материалы вернутся в список к заказу, а по ссылке поставщик увидит «Заказ отменён клиникой».`, { ok: 'Отменить заказ' })) cancel.mutate(o.id)
                },
              }]
              const delivered = o.supplierStatus === 'DELIVERED'
              const marks = supplierLine(o)
              return (
                <CalmRow key={o.id} open={() => setReceiving(o)}
                  name={<>{`«${o.supplierName}»`}{o.number > 0 && <span className="hint"> · № {o.number}</span>}</>}
                  sub={[o.doctorName ? `склад: ${o.doctorName}` : null, itemsText(o.items)].filter(Boolean).join(' · ')}
                  meta={marks
                    ? <span className={delivered ? 'purchase-supplier is-delivered' : 'purchase-supplier'}>
                      {marks}{o.supplierAt && <span className="hint"> · {dayText(o.supplierAt)}, {timeOf(o.supplierAt)}</span>}
                    </span>
                    : <span>Отправлен {dayText(o.sentAt)}</span>}
                  action={delivered
                    ? <button type="button" className="btn small primary" aria-label={`Принять на склад: ${o.supplierName}`} onClick={() => setReceiving(o)}>Принять на склад</button>
                    : <button type="button" className="btn small" aria-label={`Пришло: ${o.supplierName}`} onClick={() => setReceiving(o)}>Пришло</button>}
                  menu={<RowMenu label={`Ещё: заказ у ${o.supplierName}`} items={items} />}
                />
              )
            })}
          </ul>
          {cancel.error && <p className="error" role="alert">{cancel.error.message}</p>}
        </section>
      )}

      {received.length > 0 && (
        <Fold title="Пришло недавно" meta={received.length} label="Пришедшие заказы">
          <ul className="calm-list">
            {received.map((o) => (
              <CalmRow key={o.id} open={null} name={`«${o.supplierName}»`}
                sub={itemsText(o.items.filter((i) => (i.received ?? 0) > 0).map((i) => ({ ...i, quantity: i.received ?? 0 })))}
                meta={o.closedAt ? <span>Пришло {dayText(o.closedAt)}</span> : undefined} />
            ))}
          </ul>
        </Fold>
      )}

      {directory && <SuppliersDialog me={me} onClose={() => setDirectory(false)} startNew={directory === 'new'}
        onCity={() => { setDirectory(false); setCity(true) }} />}
      {city && <CityDirectory context="SUPPLIER" onClose={() => setCity(false)} onManual={() => { setCity(false); setDirectory('new') }} />}
      {receiving && <ReceiveSheet order={receiving} money={!isAssistant(me)} onClose={() => setReceiving(null)} />}
      {linking && <OrderLinkSheet order={linking} onClose={() => setLinking(null)} />}
    </div>
  )
}

/** Сколько держать «Вернуть» после «убрать из заказа» (как у задач). */
const UNDO_MS = 6000
/** Пауза после последнего «＋»/«−» перед сохранением на сервер: серия нажатий — один запрос. */
const SAVE_DELAY_MS = 700

/** «3 позиции · 14 шт + 2 уп» и примерная сумма по прошлым ценам (только подсказка; не ассистенту). */
function orderTotal(lines: { unit: string; quantity: number; lastPriceSom?: number }[], money: boolean): { text: string; sum: number | null } {
  const units = new Map<string, number>()
  for (const l of lines) units.set(l.unit, (units.get(l.unit) ?? 0) + l.quantity)
  const text = `${lines.length} ${plural(lines.length, 'позиция', 'позиции', 'позиций')} · ${[...units].map(([u, n]) => `${n} ${u}`).join(' + ')}`
  const priced = lines.filter((l) => l.lastPriceSom != null)
  return { text, sum: money && priced.length > 0 ? priced.reduce((s, l) => s + l.quantity * (l.lastPriceSom ?? 0), 0) : null }
}

/** Поставщик (и склад): что заказать, количество степпером, итог, «Отправить в WhatsApp». */
function GroupBlock({ group: g, me, suppliers, onNewSupplier }: {
  group: DraftGroup
  me: Me
  suppliers: Schemas['PurchaseViewsSupplierView'][]
  onNewSupplier: () => void
}) {
  const send = useSendOrder()
  const order = useSupplyOrder()
  const money = !isAssistant(me)
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  // Свои числа до ответа сервера: «＋»/«−» меняют сразу, на сервер — через паузу (SAVE_DELAY_MS)
  const [edits, setEdits] = useState<Record<number, number>>({})
  const timers = useRef(new Map<number, { timer: ReturnType<typeof setTimeout>; run: () => void }>())
  const [removed, setRemoved] = useState<{ item: DraftItem; prev: number } | null>(null)
  const [moving, setMoving] = useState(false)
  const [open, setOpen] = useState(true)
  const [preview, setPreview] = useState(false)

  const qtyOf = (i: DraftItem) => edits[i.supplyId] ?? i.toOrder
  const save = (i: DraftItem, quantity: number | null, wanted = i.wanted, onError?: () => void) =>
    order.mutate({ supplyId: i.supplyId, supplierId: g.supplierId, wanted, quantity }, { onError })
  const drop = (id: number) => {
    const t = timers.current.get(id)
    if (t) clearTimeout(t.timer)
    timers.current.delete(id)
  }
  const forget = (id: number) => {
    drop(id)
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => Number(k) !== id)))
  }
  const setQty = (i: DraftItem, n: number) => {
    setEdits((e) => ({ ...e, [i.supplyId]: n }))
    drop(i.supplyId)
    const run = () => {
      timers.current.delete(i.supplyId)
      // null — «как предложено»: сервер и дальше пересчитывает по расходу
      if (n !== i.toOrder) save(i, n === i.suggested ? null : n, i.wanted, () => forget(i.supplyId))
    }
    timers.current.set(i.supplyId, { timer: setTimeout(run, SAVE_DELAY_MS), run })
  }
  const remove = (i: DraftItem) => {
    const prev = qtyOf(i)
    forget(i.supplyId)
    // Ниже порога — «не в этот раз» (0); добавленное вручную — убрать из списка
    if (i.low) save(i, 0)
    else save(i, null, false)
    setRemoved({ item: i, prev })
  }
  const restore = () => {
    if (!removed) return
    const { item, prev } = removed
    save(item, prev === item.suggested ? null : prev, item.wanted)
    setRemoved(null)
  }

  // Сервер догнал — своё число больше не нужно (иначе оно закрыло бы будущие пересчёты)
  useEffect(() => {
    setEdits((e) => {
      const left = Object.fromEntries(Object.entries(e).filter(([id, n]) =>
        timers.current.has(Number(id)) || g.items.find((i) => i.supplyId === Number(id))?.toOrder !== n))
      return Object.keys(left).length === Object.keys(e).length ? e : left
    })
  }, [g.items])
  // Ушли со страницы, не дождавшись паузы — сохранить сразу
  useEffect(() => {
    const map = timers.current
    return () => map.forEach((t) => { clearTimeout(t.timer); t.run() })
  }, [])
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [removed])

  const lines = g.items.map((i) => ({ item: i, quantity: qtyOf(i) })).filter((l) => l.quantity > 0)
  const total = orderTotal(lines.map((l) => ({ unit: l.item.unit, quantity: l.quantity, lastPriceSom: l.item.lastPriceSom })), money)
  const title = g.supplierName ? `«${g.supplierName}»` : 'Поставщик не выбран'
  const label = g.supplierName ? `Заказ у ${g.supplierName}` : 'Без поставщика'
  const submit = () => {
    if (g.supplierId == null || lines.length === 0) return
    // Отправляем то, что на экране; несохранённые числа уходят в самом заказе
    const pending = [...timers.current.values()]
    pending.forEach((t) => clearTimeout(t.timer))
    timers.current.clear()
    send.mutate({ supplierId: g.supplierId, items: lines.map((l) => ({ supplyId: l.item.supplyId, quantity: l.quantity })), note: note.trim() || undefined }, {
      // Письмо — в WhatsApp поставщика (сервер отдаёт его WhatsApp или телефон); номера нет — заказ просто отмечен
      onSuccess: (r) => { if (g.supplierWhatsapp) openLink(whatsappUrl(g.supplierWhatsapp, r.text)) },
      onError: () => pending.forEach((t) => t.run()),
    })
  }
  // «Без поставщика»: один выбор переносит все позиции группы
  const moveAll = async (supplierId: number) => {
    setMoving(true)
    try {
      for (const i of g.items) await order.mutateAsync({ supplyId: i.supplyId, supplierId, wanted: i.wanted, quantity: i.orderQuantity })
    } catch { /* ошибка — под группой */ } finally { setMoving(false) }
  }
  const count = `${lines.length} поз.`
  return (
    <section className="purchase-card" aria-label={label}>
      <header className="purchase-card-head">
        <button type="button" className="purchase-card-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="purchase-card-title">{title}</span>
          {(g.doctorName || (g.supplierPhone && g.supplierId != null)) && (
            <span className="purchase-card-meta">
              {[g.doctorName ? `склад: ${g.doctorName}` : null, g.supplierPhone ? formatPhone(g.supplierPhone) : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </button>
        <span className="purchase-card-count" aria-label={`К заказу: ${count}${total.sum != null ? `, примерно ${somText(total.sum)}` : ''}`}>
          <span className="num">{count}</span>
          {total.sum != null && <span className="hint num">≈ {somText(total.sum)}</span>}
        </span>
        {g.supplierId == null && (
          <div className="purchase-card-pick">
            <SupplierSelect label="Поставщик для всех позиций группы" placeholder="Выбрать поставщика" suppliers={suppliers} value={null}
              disabled={moving} onPick={(id) => void moveAll(id)} onNew={onNewSupplier} />
          </div>
        )}
      </header>
      {open && (
        <>
          {g.supplierNote && <p className="purchase-card-note">{g.supplierNote}</p>}
          <ul className="purchase-items">
            {g.items.map((i) => (
              <ItemRow key={i.supplyId} item={i} group={g} money={money} suppliers={suppliers} saving={order} value={qtyOf(i)} onNewSupplier={onNewSupplier}
                onQty={(n) => setQty(i, n)} onRemove={() => remove(i)}
                onSuggested={() => { forget(i.supplyId); save(i, null) }} onBack={() => save(i, null)} />
            ))}
          </ul>
          {removed && (
            <div className="undo purchase-card-undo" role="status">
              <span>Убрано из заказа: {removed.item.name}</span>
              <button type="button" className="link" onClick={restore}>Вернуть</button>
            </div>
          )}
          {order.error && <p className="error purchase-card-pad" role="alert">{order.error.message}</p>}
          {g.supplierId != null && (
            <footer className="purchase-card-foot">
              {lines.length > 0 && (
                <p className="purchase-total">
                  {total.text}
                  {total.sum != null && <> · <span className="num">≈ {somText(total.sum)}</span> <span className="hint">по прошлым ценам</span></>}
                </p>
              )}
              {lines.length > 0 && (noteOpen || note) && (
                <label className="field purchase-note">
                  <span>Комментарий поставщику</span>
                  <input type="text" maxLength={500} value={note} placeholder="Например: привезти после 14:00" onChange={(e) => setNote(e.target.value)}
                    ref={(el) => { if (el && noteOpen && !note) el.focus({ preventScroll: true }) }} />
                </label>
              )}
              <div className="purchase-card-links">
                {lines.length > 0 && !noteOpen && !note && (
                  <button type="button" className="link" onClick={() => setNoteOpen(true)}>＋ Комментарий</button>
                )}
                {g.message && (
                  <button type="button" className="link" aria-expanded={preview} aria-label={`Текст заказа: ${g.supplierName}`}
                    onClick={() => setPreview(!preview)}>Текст заказа {preview ? '▴' : '▾'}</button>
                )}
              </div>
              {preview && g.message && (
                <div className="purchase-preview">
                  <pre className="purchase-text">{draftText(g.message, g.items, qtyOf, note)}{'\n\n'}<span className="hint">Заказ № … — посмотреть и отметить: ссылка появится при отправке</span></pre>
                  <p className="hint small">По ссылке поставщик без регистрации отметит «Принял», «В пути», «Доставлено», цены и «нет в наличии» — вы увидите это здесь.</p>
                </div>
              )}
              {g.supplierWhatsapp
                ? <button type="button" className="btn purchase-send-btn is-wa"
                  disabled={send.isPending || order.isPending || lines.length === 0} onClick={submit}>
                  Отправить в WhatsApp{lines.length > 0 ? ` (${lines.length})` : ''}
                </button>
                : <button type="button" className="btn purchase-send-btn"
                  disabled={send.isPending || order.isPending || lines.length === 0} onClick={submit}>
                  Отметить: заказали{lines.length > 0 ? ` (${lines.length})` : ''}
                </button>}
              {lines.length === 0 && <p className="hint small">Нечего отправлять: все позиции убраны</p>}
              {lines.length > 0 && !g.supplierWhatsapp && <p className="hint small">Нет номера поставщика — добавьте в «Поставщики», чтобы слать в WhatsApp</p>}
              {send.error && <p className="error" role="alert">{send.error.message}</p>}
            </footer>
          )}
        </>
      )}
    </section>
  )
}

/** Текст заказа сервера с числами, поправленными на экране (ещё не сохранёнными), и комментарием. */
function draftText(message: string, items: DraftItem[], qtyOf: (i: DraftItem) => number, note: string): string {
  let text = message
  for (const i of items) {
    const q = qtyOf(i)
    if (q !== i.toOrder) text = text.replace(`\n• ${i.name} — ${i.toOrder} ${i.unit}`, q > 0 ? `\n• ${i.name} — ${q} ${i.unit}` : '')
  }
  return note.trim() ? text.replace(/\n(Доставка: |Спасибо!)/, `\nКомментарий: ${note.trim()}\n$1`) : text
}

/** Позиция: название целиком, коротко «осталось · мин.», справа — степпер; под ней — чипы «на месяц» / «до минимума». */
function ItemRow({ item: i, group: g, money, suppliers, saving, value, onQty, onRemove, onSuggested, onBack, onNewSupplier }: {
  item: DraftItem
  group: DraftGroup
  money: boolean
  suppliers: Schemas['PurchaseViewsSupplierView'][]
  saving: ReturnType<typeof useSupplyOrder>
  value: number
  onQty: (n: number) => void
  onRemove: () => void
  onSuggested: () => void
  onBack: () => void
  onNewSupplier: () => void
}) {
  const sub = [
    i.quantity === 0 ? 'закончился' : `осталось ${i.quantity} ${i.unit}`,
    `мин. ${i.minQuantity}`,
    i.wanted && !i.low ? 'вручную' : null,
  ].filter(Boolean).join(' · ')
  // Расход и прошлая цена — второй тихой строкой, только если есть
  const more = [
    i.usedMonth > 0 ? `за месяц ушло ${i.usedMonth}` : null,
    i.lastPriceSom != null && money ? `прошлая цена ${somText(i.lastPriceSom)}/${i.unit}` : null,
  ].filter(Boolean).join(' · ')
  const menu: MenuItem[] = []
  if (i.orderQuantity != null) menu.push({ label: `Как предложено: ${i.suggested}`, onSelect: onSuggested })
  if (value > 0) menu.push({ label: 'Не заказывать в этот раз', onSelect: onRemove })
  const skipped = value === 0
  return (
    <li className={`purchase-item${skipped ? ' is-skipped' : ''}`}>
      <div className="purchase-item-main">
        <strong className={skipped ? 'purchase-item-name purchase-skip' : 'purchase-item-name'}>{i.name}</strong>
        <span className="purchase-item-sub">{sub}</span>
        {more && <span className="purchase-item-more">{more}</span>}
      </div>
      <div className="purchase-item-qty">
        {g.supplierId == null ? (
          <SupplierSelect label={`Поставщик: ${i.name}`} suppliers={suppliers} value={null} onNew={onNewSupplier}
            onPick={(id) => saving.mutate({ supplyId: i.supplyId, supplierId: id, wanted: i.wanted, quantity: i.orderQuantity })} />
        ) : skipped ? (
          <button type="button" className="btn small" onClick={onBack}>Вернуть в заказ</button>
        ) : (
          <>
            <QtyStepper name={i.name} unit={i.unit} value={value} onChange={onQty} onRemove={onRemove} />
            <QtyHints hints={qtyHints(i)} value={value} onPick={onQty} />
          </>
        )}
      </div>
      {menu.length > 0 && <span className="purchase-item-menu"><RowMenu label={`Ещё: ${i.name}`} items={menu} /></span>}
    </li>
  )
}
