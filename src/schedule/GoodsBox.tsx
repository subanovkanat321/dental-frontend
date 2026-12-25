import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { somText } from '../lib/time'
import { Select } from '../layout/Select'
import './goods.css'

type Appointment = Schemas['AppointmentView']
type Sale = Schemas['GoodsServiceSaleView']
type Method = 'CASH' | 'TRANSFER' | 'CARD'

const METHODS: [Method, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод'], ['CARD', 'Карта']]
const METHOD_NAME: Record<string, string> = { CASH: 'наличные', TRANSFER: 'перевод', CARD: 'карта' }

/**
 * «＋ Товар» в оплате состоявшегося приёма (V380, шаг 9Б): щётка, ирригатор — товар «Склада» с ценой продажи. Цену и
 * сумму считает сервер, склад списывается «продажей». Деньги — отдельно от оплаты приёма: в выручку и процент врача не
 * входят, в «Кассе дня» — строкой «Товары». Показываем тому, кто принимает оплату (сервер проверяет сам).
 */
export function GoodsBox({ appointment: a, addLink = true, adding: given, onAdding, readOnly = false }: {
  appointment: Appointment
  /** Только смотреть проданное: врач при «Оплату принимает только регистратура» — продаёт и отменяет регистратура */
  readOnly?: boolean
  /** Своя ссылка «＋ Товар»; в карточке приёма её нет — «⋯ → Продать товар» (2026-12-11) */
  addLink?: boolean
  /** Форма продажи открыта снаружи (из «⋯») */
  adding?: boolean
  onAdding?: (adding: boolean) => void
}) {
  const client = useQueryClient()
  const [own, setOwn] = useState(false)
  const adding = given ?? own
  const setAdding = onAdding ?? setOwn
  const sales = useQuery({
    queryKey: ['goods-sales', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/goods', { params: { path: { id: a.id } } })),
  })
  const put = (list: Sale[]) => {
    client.setQueryData(['goods-sales', a.id], list)
    void client.invalidateQueries({ queryKey: ['goods-options', a.id] })
    void client.invalidateQueries({ queryKey: ['cash-day'] })
    void client.invalidateQueries({ queryKey: ['supplies'] })
  }
  const cancel = useMutation<Sale[], ApiError, Sale>({
    mutationFn: (s) => unwrap(api.DELETE('/api/goods-sales/{saleId}', { params: { path: { saleId: s.id } } })),
    onSuccess: put,
  })
  const list = sales.data ?? []
  const total = list.reduce((sum, s) => sum + s.amountSom, 0)
  // Без ссылки и без продаж — пустого блока нет
  if (!addLink && !adding && list.length === 0) return null
  return (
    <div className="goods-box" aria-label="Товары">
      {list.length > 0 && (
        <ul aria-label="Проданные товары">
          {list.map((s) => (
            <li key={s.id}>
              <span>🛍 {s.name} × {s.qty} — <b className="num">{somText(s.amountSom)}</b>
                <span className="hint"> · {METHOD_NAME[s.method ?? ''] ?? ''}{s.by ? ` · ${s.by}` : ''}</span></span>
              {s.cancellable && !readOnly && (
                <button type="button" className="btn ghost small" aria-label={`Отменить продажу: ${s.name}`} disabled={cancel.isPending}
                  onClick={() => void ask(`Отменить продажу «${s.name}» × ${s.qty}? Товар вернётся на склад.`, { ok: 'Отменить продажу' })
                    .then((ok) => ok && cancel.mutate(s))}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > 1 && <p className="hint small">Товары всего: {somText(total)}</p>}
      {cancel.error && <p className="error" role="alert">{cancel.error.message}</p>}
      {readOnly ? null : adding ? <SellForm a={a} onDone={(l) => { put(l); setAdding(false) }} onCancel={() => setAdding(false)} />
        : addLink && <button type="button" className="link" onClick={() => setAdding(true)}>＋ Товар</button>}
    </div>
  )
}

function SellForm({ a, onDone, onCancel }: { a: Appointment; onDone: (list: Sale[]) => void; onCancel: () => void }) {
  const options = useQuery({
    queryKey: ['goods-options', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/goods/options', { params: { path: { id: a.id } } })),
  })
  const [chosenId, setSupplyId] = useState<number | null>(null)
  const [qty, setQty] = useState('1')
  const [method, setMethod] = useState<Method>(a.paymentMethod === 'TRANSFER' || a.paymentMethod === 'CARD' ? a.paymentMethod : 'CASH')
  const goods = options.data ?? []
  // Один товар в наличии — он и выбран: на стойке не надо открывать список ради одной строки
  const inStock = goods.filter((g) => g.quantity > 0)
  const supplyId = chosenId ?? (inStock.length === 1 ? inStock[0]!.id : null)
  const picked = goods.find((g) => g.id === supplyId)
  const n = Number(qty || 0)
  const sell = useMutation<Sale[], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/goods', { params: { path: { id: a.id } }, body: { supplyId: supplyId!, qty: n, method } })),
    onSuccess: onDone,
  })
  if (options.isSuccess && goods.length === 0) {
    return (
      <p className="hint small" role="note">Товаров для продажи нет. «Склад» → вкладка «Товары» → «＋ Новый товар» (щётка, ирригатор) с ценой
        продажи. <button type="button" className="link" onClick={onCancel}>Понятно</button></p>
    )
  }
  return (
    <form className="pay-form" aria-label="Продать товар" onSubmit={(e) => { e.preventDefault(); sell.mutate() }}>
      <Select aria-label="Товар" value={supplyId ?? ''} onChange={(e) => setSupplyId(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Выберите товар…</option>
        {goods.map((g) => (
          <option key={g.id} value={g.id} disabled={g.quantity <= 0}>{g.name} — {somText(g.priceSom)}{g.quantity <= 0 ? ' · нет на складе' : ` · есть ${g.quantity} ${g.unit}`}</option>
        ))}
      </Select>
      <label className="field"><span>Сколько</span>
        <input className="goods-qty" type="number" min={1} max={picked?.quantity ?? 1000} inputMode="numeric" aria-label="Сколько, шт"
          value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="segments wrap" role="group" aria-label="Как заплатили за товар">
        {METHODS.map(([code, name]) => (
          <button key={code} type="button" aria-pressed={method === code} onClick={() => setMethod(code)}>{name}</button>
        ))}
      </div>
      {picked && n > 0 && <p className="salary-preview" aria-label="Сумма товара">{picked.name} × {n} = <b className="num">{somText(picked.priceSom * n)}</b>
        <span className="hint small"> — отдельно от оплаты приёма, в процент врача не входит</span></p>}
      {sell.error && <p className="error" role="alert">{Object.values(sell.error.fieldErrors)[0] ?? sell.error.message}</p>}
      <button type="submit" className="btn primary" disabled={sell.isPending || !picked || n < 1}>{picked && n > 0 ? `Продать — ${somText(picked.priceSom * n)}` : 'Продать'}</button>
      <button type="button" className="link" onClick={onCancel}>Отмена</button>
    </form>
  )
}
