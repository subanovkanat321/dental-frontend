import { useState } from 'react'

import { somText } from '../../lib/time'
import { Sheet } from '../../lab/LabOrderDialog'
import { timeOf } from '../../lib/time'
import { dayText, SUPPLIER_STATUS, useReceive, type Order } from './api'

/**
 * «Пришло» и «Принять на склад» (поставщик отметил «Доставлено» по ссылке, V337 бэкенда): позиции «нет в наличии» — 0,
 * цена — та, что указал поставщик (иначе прошлая); всё можно поправить перед подтверждением. Сверху — что отметил
 * поставщик: статус, срок, комментарий и когда. Второй раз не принять — сервер ответит 409.
 * «Пришло»: по позициям — сколько пришло на самом деле (по умолчанию — сколько заказали; 0 — не пришло) и цена за
 * единицу (подсказка — прошлая цена). Каждая пришедшая позиция станет обычной поставкой склада: остаток вырастет,
 * сумма — в «Расходах на склад», цена запомнится. Не пришедшее и всё ещё на минимуме вернётся в список к заказу.
 */
export function ReceiveSheet({ order: o, money, onClose }: { order: Order; money: boolean; onClose: () => void }) {
  const receive = useReceive()
  const [rows, setRows] = useState(() => o.items.map((i) => ({
    itemId: i.id, received: String(i.outOfStock ? 0 : i.quantity),
    price: i.supplierPriceSom != null ? String(i.supplierPriceSom) : i.lastPriceSom != null ? String(i.lastPriceSom) : '',
  })))
  const set = (k: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)))
  const parsed = rows.map((r) => ({ itemId: r.itemId, received: Number(r.received || 0), price: r.price.trim() === '' ? null : Number(r.price) }))
  const valid = parsed.every((r) => Number.isInteger(r.received) && r.received >= 0 && (r.price == null || (Number.isFinite(r.price) && r.price >= 0)))
    && parsed.some((r) => r.received > 0)
  const total = parsed.reduce((sum, r) => sum + (r.price != null ? Math.round(r.price * r.received) : 0), 0)
  const submit = () => receive.mutate({
    id: o.id,
    items: parsed.map((r) => ({
      itemId: r.itemId, received: r.received,
      costSom: money && r.price != null && r.received > 0 ? Math.round(r.price * r.received) : undefined,
    })),
  }, { onSuccess: onClose })
  return (
    <Sheet title={o.supplierStatus === 'DELIVERED' ? `Принять на склад: «${o.supplierName}»` : `Пришло: «${o.supplierName}»`} onClose={onClose} className="purchase-receive"
      onSubmit={(e) => { e.preventDefault(); if (valid) submit() }}>
      <p className="hint">Заказ{o.number > 0 ? ` № ${o.number}` : ''} от {dayText(o.sentAt)}. Поправьте, если пришло не всё: 0 — не пришло.</p>
      {(o.supplierStatus || o.supplierComment) && (
        <div className="purchase-marks" aria-label="Отметки поставщика">
          <p>
            <strong>Поставщик: {o.supplierStatus ? SUPPLIER_STATUS[o.supplierStatus] ?? o.supplierStatus : 'отметил'}</strong>
            {o.supplierEta && <span> · срок {dayText(o.supplierEta)}</span>}
            {o.supplierAt && <span className="hint"> · {dayText(o.supplierAt)}, {timeOf(o.supplierAt)}</span>}
          </p>
          {o.supplierComment && <p className="purchase-marks-comment">«{o.supplierComment}»</p>}
        </div>
      )}
      <ul className="purchase-receive-list">
        {o.items.map((i, k) => (
          <li key={i.id}>
            <span className="purchase-receive-name"><strong>{i.name}</strong><span className="hint"> · заказали {i.quantity} {i.unit}</span>
              {i.outOfStock && <span className="purchase-out"> · нет в наличии</span>}
              {money && i.supplierPriceSom != null && !i.outOfStock && <span className="hint"> · цена поставщика {somText(i.supplierPriceSom)}/{i.unit}</span>}</span>
            <span className="row">
              <label className="field"><span>Пришло, {i.unit}</span>
                <input type="number" min={0} inputMode="numeric" aria-label={`Пришло: ${i.name}`} value={rows[k]!.received}
                  onChange={(e) => set(k, { received: e.target.value })} />
              </label>
              {money && (
                <label className="field"><span>Цена за {i.unit}, сом</span>
                  <input type="number" min={0} inputMode="numeric" aria-label={`Цена: ${i.name}`} value={rows[k]!.price}
                    placeholder="необязательно" onChange={(e) => set(k, { price: e.target.value })} />
                </label>
              )}
            </span>
          </li>
        ))}
      </ul>
      {money && total > 0 && <p>Итого: <strong className="num">{somText(total)}</strong> <span className="hint">— пойдёт в «Расходы на склад»</span></p>}
      {receive.error && <p className="error" role="alert">{Object.values(receive.error.fieldErrors)[0] ?? receive.error.message}</p>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn primary" disabled={!valid || receive.isPending}>Принять на склад</button>
      </div>
    </Sheet>
  )
}
