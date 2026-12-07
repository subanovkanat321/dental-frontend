import { useMemo, useState } from 'react'

import type { Schemas } from '../../api/client'
import { DirectoryEntryForm, type DirectoryWords } from '../../clinic/DirectoryEntryForm'
import { Sheet } from '../../layout/Sheet'
import { openLink } from '../../lib/telegram'
import { whatsappUrl } from '../../lib/texts'
import { qtyHints, useSaveSupplier, useSendOrder, useSupplyOrder, type Order, type Supplier } from './api'
import { QtyHints, QtyStepper } from './QtyStepper'
import { SupplierSelect } from './SupplierSelect'

type Supply = Schemas['SupplyView']
type Choice = { quantity: number; supplierId: number | null }
/** Заказ одному поставщику после «Заказать сразу»: отправлен — с номером. */
type SendGroup = { supplier: Supplier; items: { supplyId: number; name: string; unit: string; quantity: number }[]; sent?: boolean }

const WORDS: DirectoryWords = {
  one: 'Поставщик', newOne: 'Новый поставщик', add: 'Добавить поставщика',
  namePlaceholder: 'Например: Дент-Маркет', notePlaceholder: 'Доставка в тот же день',
}

/**
 * Сколько предложить материалу, которого нет в списке к заказу: расхода за месяц склад не присылает, поэтому — как
 * сервер без расхода (PurchaseText.suggested): до двух минимумов (хотя бы минимум + 1) минус остаток, не меньше 1.
 */
function suggestFor(s: Supply): number {
  return Math.max(1, Math.max(s.minQuantity * 2, s.minQuantity + 1) - s.quantity)
}

/**
 * Поставщик по умолчанию: последний, у кого заказывали (по отправленным заказам), иначе первый в списке. У материала
 * свой «где берём» — он важнее (ставится в pick).
 */
function defaultSupplier(suppliers: Supplier[], orders: Order[]): number | null {
  const last = [...orders].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).find((o) => suppliers.some((s) => s.id === o.supplierId))
  return last?.supplierId ?? suppliers[0]?.id ?? null
}

/**
 * «＋ В заказ» (владелец 2026-12-07: «окно закрывается, для следующего — заново»): отметить несколько материалов
 * галочками (с поиском), у каждого — количество степпером и поставщик (по умолчанию — «где берём» материала, иначе
 * последний поставщик клиники; поставщиков нет — «Новый поставщик» прямо здесь). Внизу, закреплены: «Добавить в
 * заказ (N)» и «Заказать сразу» — добавить и отправить: один поставщик — сразу WhatsApp, несколько — по кнопке у каждого
 * (браузер не откроет несколько окон WhatsApp за одно нажатие). Запросы — существующие, по одному на материал.
 */
export function AddToOrderSheet({ supplies, suppliers: known, orders, onClose }: {
  supplies: Supply[]
  suppliers: Supplier[]
  orders: Order[]
  onClose: () => void
}) {
  const order = useSupplyOrder()
  const send = useSendOrder()
  const saveSupplier = useSaveSupplier()
  const [created, setCreated] = useState<Supplier[]>([])
  const suppliers = useMemo(() => [...known, ...created.filter((c) => !known.some((k) => k.id === c.id))], [known, created])
  const fallback = defaultSupplier(suppliers, orders)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Map<number, Choice>>(new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [groups, setGroups] = useState<SendGroup[] | null>(null)
  // «＋ Новый поставщик»: форма в этом же окне; сохранили — он у этого материала (или у всех отмеченных)
  const [adding, setAdding] = useState<number | 'all' | null>(null)

  const q = query.trim().toLowerCase()
  const shown = supplies.filter((s) => picked.has(s.id) || !q || (s.name ?? '').toLowerCase().includes(q))
  const supplierOf = (_s: Supply, p: Choice) => p.supplierId ?? fallback
  const toggle = (s: Supply) => setPicked((m) => {
    const next = new Map(m)
    if (next.has(s.id)) next.delete(s.id)
    else next.set(s.id, { quantity: suggestFor(s), supplierId: s.supplierId != null && suppliers.some((x) => x.id === s.supplierId) ? s.supplierId : null })
    return next
  })
  const change = (id: number, patch: Partial<Choice>) => setPicked((m) => new Map(m).set(id, { ...m.get(id)!, ...patch }))
  const setAll = (supplierId: number) => setPicked((m) => new Map([...m].map(([id, p]) => [id, { ...p, supplierId }])))
  const chosen = supplies.filter((s) => picked.has(s.id))
  const ready = chosen.length > 0 && chosen.every((s) => supplierOf(s, picked.get(s.id)!) != null)
  const common = new Set(chosen.map((s) => supplierOf(s, picked.get(s.id)!)))

  /** Добавить отмеченное в список к заказу; true — всё сохранилось. */
  const add = async (): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      for (const s of chosen) {
        const p = picked.get(s.id)!
        await order.mutateAsync({ supplyId: s.id, supplierId: supplierOf(s, p), wanted: true, quantity: p.quantity })
      }
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось добавить')
      return false
    } finally {
      setBusy(false)
    }
  }
  const addOnly = async () => { if (await add()) onClose() }
  const orderNow = async () => {
    const bySupplier = new Map<number, SendGroup>()
    for (const s of chosen) {
      const p = picked.get(s.id)!
      const supplier = suppliers.find((x) => x.id === supplierOf(s, p))!
      const g = bySupplier.get(supplier.id) ?? { supplier, items: [] }
      g.items.push({ supplyId: s.id, name: s.name ?? '', unit: s.unit ?? '', quantity: p.quantity })
      bySupplier.set(supplier.id, g)
    }
    if (!(await add())) return
    const list = [...bySupplier.values()]
    if (list.length === 1) sendGroup(list[0]!, true)
    else setGroups(list)
  }
  const sendGroup = (g: SendGroup, close = false) => {
    setError(null)
    send.mutate({ supplierId: g.supplier.id, items: g.items.map((i) => ({ supplyId: i.supplyId, quantity: i.quantity })) }, {
      onSuccess: (r) => {
        const wa = g.supplier.whatsapp ?? g.supplier.phone
        if (wa) openLink(whatsappUrl(wa, r.text))
        if (close) onClose()
        else setGroups((gs) => gs?.map((x) => (x.supplier.id === g.supplier.id ? { ...x, sent: true } : x)) ?? null)
      },
      onError: (e) => {
        setError(e.message)
        // Добавленное осталось в списке к заказу — отправить можно оттуда
        if (close) setGroups([g])
      },
    })
  }

  if (groups) {
    return (
      <Sheet label="Заказать у поставщиков" title="Заказать у поставщиков" onClose={onClose} wide>
        <div className="purchase-pick">
          <p className="hint">Материалы добавлены. У каждого поставщика — свой заказ: нажмите, чтобы отправить.</p>
          <ul className="purchase-pick-groups">
            {groups.map((g) => (
              <li key={g.supplier.id}>
                <div className="purchase-pick-group-text">
                  <strong>«{g.supplier.name}»</strong>
                  <span className="hint">{g.items.map((i) => `${i.name} — ${i.quantity} ${i.unit}`).join(', ')}</span>
                </div>
                {g.sent ? <span className="purchase-pick-sent">Отправлено</span> : (
                  <button type="button" className="btn" data-tone={g.supplier.whatsapp || g.supplier.phone ? 'wa' : undefined} disabled={send.isPending}
                    onClick={() => sendGroup(g)}>
                    {g.supplier.whatsapp || g.supplier.phone ? `Отправить: ${g.supplier.name}` : `Отметить: заказали у ${g.supplier.name}`}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="purchase-pick-foot">
            <button type="button" className="btn primary" onClick={onClose}>Готово</button>
          </div>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet label="Добавить в заказ" title="Добавить в заказ" onClose={onClose} wide>
      <div className="purchase-pick">
        {(suppliers.length === 0 || adding != null) && (
          <div className="purchase-pick-new">
            {suppliers.length === 0 && <p className="hint">Поставщиков пока нет — добавьте, у кого берёте: заказ уйдёт ему в WhatsApp.</p>}
            <DirectoryEntryForm<Supplier> words={WORDS} save={saveSupplier} primary={false}
              onCancel={suppliers.length > 0 ? () => setAdding(null) : undefined}
              onSaved={(s) => {
                setCreated((c) => [...c, s])
                if (typeof adding === 'number') change(adding, { supplierId: s.id })
                else setAll(s.id)
                setAdding(null)
              }} />
          </div>
        )}
        <input type="search" className="purchase-pick-search" placeholder="Найти материал" aria-label="Найти материал" value={query}
          onChange={(e) => setQuery(e.target.value)} />
        {chosen.length > 1 && suppliers.length > 0 && (
          <label className="purchase-pick-all">
            <span className="hint">Поставщик для всех отмеченных</span>
            <SupplierSelect label="Поставщик для всех отмеченных" placeholder="Разные" suppliers={suppliers}
              value={common.size === 1 ? ([...common][0] ?? null) : null} onPick={setAll} onNew={() => setAdding('all')} />
          </label>
        )}
        <ul className="purchase-pick-list" aria-label="Материалы">
          {shown.length === 0 && <li className="hint">Ничего не нашлось</li>}
          {shown.map((s) => {
            const p = picked.get(s.id)
            const name = s.name ?? ''
            return (
              <li key={s.id} className={p ? 'is-picked' : undefined}>
                <label className="purchase-pick-check">
                  <input type="checkbox" checked={!!p} onChange={() => toggle(s)} />
                  <span>
                    <span className="purchase-pick-name">{name}</span>
                    <span className="hint">осталось {s.quantity} {s.unit} · мин. {s.minQuantity}{s.supplierName ? ` · ${s.supplierName}` : ''}</span>
                  </span>
                </label>
                {p && (
                  <div className="purchase-pick-opts">
                    <div className="purchase-qty-row">
                      <QtyStepper name={name} unit={s.unit ?? ''} value={p.quantity} onChange={(n) => change(s.id, { quantity: n })}
                        onRemove={() => toggle(s)} />
                      <QtyHints hints={qtyHints({ ...s, suggested: suggestFor(s) })} value={p.quantity} onPick={(n) => change(s.id, { quantity: n })} />
                    </div>
                    {suppliers.length > 0 && (
                      <SupplierSelect label={`Поставщик: ${name}`} suppliers={suppliers} value={supplierOf(s, p)}
                        onPick={(id) => change(s.id, { supplierId: id })} onNew={() => setAdding(s.id)} />
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="purchase-pick-foot">
          <button type="button" className="btn" disabled={!ready || busy || send.isPending} onClick={() => void addOnly()}>
            Добавить в заказ{chosen.length > 0 ? ` (${chosen.length})` : ''}
          </button>
          <button type="button" className="btn primary" disabled={!ready || busy || send.isPending} onClick={() => void orderNow()}>Заказать сразу</button>
        </div>
      </div>
    </Sheet>
  )
}
