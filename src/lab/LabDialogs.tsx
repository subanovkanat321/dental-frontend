import { useState, type FormEvent, type ReactNode } from 'react'

import { usePatientExpenses } from '../cash/expenses'
import { addDays, somText, todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import { useDeleteOrder, useLabOrders, useOrderStatus, usePay, type LabOrder } from './api'
import { matchOf, withoutWork } from './fromExpense'
import { Sheet } from './LabOrderDialog'
import { dayText } from './text'

/** «Переделка»: причина и новый срок — работа снова у техника. */
export function ReworkDialog({ order, onClose }: { order: LabOrder; onClose: () => void }) {
  const today = todayIn()
  const [reason, setReason] = useState('')
  const [dueOn, setDueOn] = useState(addDays(today, 5))
  const status = useOrderStatus()
  const err = (k: string) => status.error?.fieldErrors[k]
  const submit = (e: FormEvent) => {
    e.preventDefault()
    status.mutate({ id: order.id, status: 'REWORK', reason, dueOn }, { onSuccess: onClose })
  }
  return (
    <Sheet title={`Переделка: ${order.work}`} onClose={onClose} onSubmit={submit} className="lab-rework">
      <label className="field"><span>Причина</span>
        <input value={reason} required maxLength={300} autoFocus placeholder="Не села по прикусу, не тот цвет" onChange={(e) => setReason(e.target.value)} /></label>
      <p className="hint small">Причину увидит лаборатория — имя пациента не пишите.</p>
      {err('reason') && <p className="error">{err('reason')}</p>}
      <label className="field"><span>Новый срок готовности</span>
        <DateInput aria-label="Новый срок готовности" value={dueOn} min={today} onChange={(e) => setDueOn(e.target.value)} /></label>
      {err('dueOn') && <p className="error">{err('dueOn')}</p>}
      {status.error && !Object.keys(status.error.fieldErrors).length && <p className="error" role="alert">{status.error.message}</p>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn primary" disabled={!reason.trim() || status.isPending}>Отправить на переделку</button>
      </div>
    </Sheet>
  )
}

/** Куда идут деньги: id — расход, который уже записан; новый расход; никуда — только отметка «оплачено». */
type Way = number | 'new' | 'none'

/**
 * «Оплатить технику» и «Записать расход» по сумме от лаборатории: расход «Зуботехническая лаборатория» на врача. Сумма от
 * лаборатории (fromLab) или цены нет — поле суммы: подставлено, можно поправить; сумма уходит вместе с оплатой и становится ценой
 * работы (один запрос, сервер — LabOrders.pay). У пациента уже есть расход на техника без работы (V574) — предложить связать с ним:
 * второго не будет, цена станет его суммой. Второй раз не записать: оплаченную работу сервер не оплачивает (409), пункт пропадает.
 */
export function PayDialog({ order, onClose, fromLab = false }: { order: LabOrder; onClose: () => void; fromLab?: boolean }) {
  const spent = usePatientExpenses(order.patientId)
  const works = useLabOrders({ patientId: order.patientId })
  const loose = withoutWork(spent.data, works.data).sort((a, b) => (b.spentOn ?? '').localeCompare(a.spentOn ?? ''))
  // Сумма та же (или у работы её не было, а зуб тот) — это тот самый расход: он выбран сразу
  const same = loose.find((x) => matchOf(x, [order]))
  const [picked, setWay] = useState<Way | null>(null)
  const way = picked ?? same?.id ?? 'new'
  const existing = loose.find((x) => x.id === way)
  const noPrice = !((order.priceSom ?? 0) > 0)
  const ask = !existing && (fromLab || noPrice)
  const [price, setPrice] = useState(fromLab && order.labPriceSom != null ? String(order.labPriceSom) : '')
  const pay = usePay()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (ask && !(Number(price) > 0)) return
    pay.mutate(existing ? { id: order.id, paid: true, expenseId: existing.id }
      : { id: order.id, paid: true, expense: way === 'new', priceSom: ask ? Number(price) : undefined }, { onSuccess: onClose })
  }
  const error = Object.values(pay.error?.fieldErrors ?? {})[0] ?? pay.error?.message
  const about = `${order.labName ? `«${order.labName}» — ` : ''}${order.work}, ${order.patientName}`
  const category = <>статья «Зуботехническая лаборатория», врач {order.doctorName}</>
  const option = (value: Way, text: ReactNode) => (
    <label key={value} className="check"><input type="radio" name="lab-way" checked={way === value} onChange={() => setWay(value)} /><span>{text}</span></label>
  )
  return (
    <Sheet title={fromLab ? 'Записать расход' : 'Оплатить технику'} onClose={onClose} onSubmit={submit} className="lab-pay">
      {ask ? (
        <>
          <p>{about}</p>
          <label className="field"><span>{fromLab ? 'Сумма за работу, сом' : 'Цена, сом'}</span>
            <input inputMode="numeric" value={price} required autoFocus placeholder="Сколько заплатили технику"
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} /></label>
          <p className="hint small">{fromLab
            ? `Сумму указала лаборатория${order.priceSom ? `; в заказе было ${somText(order.priceSom)}` : ''}. Проверьте — она сохранится ценой работы.`
            : 'Цену при заказе не вписали — она сохранится в заказе.'}</p>
        </>
      ) : (
        <p>{about}: <strong className="num">{somText(existing?.amountSom ?? order.priceSom ?? 0)}</strong></p>
      )}
      {loose.length > 0 ? (
        <fieldset className="lab-ways">
          <legend>Расход</legend>
          {loose.slice(0, 4).map((x) => option(x.id, <>Уже записан: <b className="num">{somText(x.amountSom)}</b>
            <span className="hint">{x.spentOn ? `, ${dayText(x.spentOn)}` : ''}{x.comment ? ` · «${x.comment}»` : ''}</span></>))}
          {option('new', <>Записать новый — {category}</>)}
          {option('none', 'Не записывать в «Расходы»')}
        </fieldset>
      ) : (
        <label className="check">
          <input type="checkbox" checked={way === 'new'} onChange={(e) => setWay(e.target.checked ? 'new' : 'none')} />
          Записать в «Расходы» — {category}
        </label>
      )}
      <p className="hint small">{existing ? 'Второго расхода не будет: этот станет расходом за работу, а его сумма — её ценой.'
        : 'Расход врача: виден в «Расходах», «Моих расходах» и в «Чистыми за месяц».'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn primary" disabled={pay.isPending || (ask && !(Number(price) > 0))}>{fromLab && !existing ? 'Записать' : 'Оплачено'}</button>
      </div>
    </Sheet>
  )
}

/** Расход оплаченного заказа: оставить или удалить вместе с ним. */
function ExpenseChoice({ title, children, error, busy, onKeep, onDrop, onClose }: {
  title: string
  children: ReactNode
  error?: string
  busy: boolean
  onKeep: () => void
  onDrop: () => void
  onClose: () => void
}) {
  return (
    <Sheet title={title} onClose={onClose} onSubmit={(e) => { e.preventDefault(); onKeep() }} className="lab-pay">
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="submit" className="btn" disabled={busy}>Расход оставить</button>
        <button type="button" className="btn danger" disabled={busy} onClick={onDrop}>Удалить и расход</button>
      </div>
    </Sheet>
  )
}

/** «Отменить оплату» у работы с расходом: удалить и его или оставить в «Расходах» — из него потом можно снова сделать заказ. */
export function UnpayDialog({ order: o, onClose }: { order: LabOrder; onClose: () => void }) {
  const pay = usePay()
  const cancel = (keepExpense: boolean) => pay.mutate({ id: o.id, paid: false, keepExpense }, { onSuccess: onClose })
  return (
    <ExpenseChoice title="Отменить оплату" error={pay.error?.message} busy={pay.isPending} onKeep={() => cancel(true)} onDrop={() => cancel(false)} onClose={onClose}>
      <p>{o.work}, {o.patientName} — снова не оплачена. Что сделать с расходом{o.priceSom ? <> <b className="num">{somText(o.priceSom)}</b></> : ''}?</p>
      <p className="hint small">Удалите, если технику не платили. Оставьте, если заплатили, но за другую работу.</p>
    </ExpenseChoice>
  )
}

/** «Удалить» у оплаченного заказа: его расход в кассе — вместе с ним или остаётся. */
export function DeleteDialog({ order: o, onClose }: { order: LabOrder; onClose: () => void }) {
  const remove = useDeleteOrder()
  const drop = (keepExpense: boolean) => remove.mutate({ id: o.id, keepExpense }, { onSuccess: onClose })
  return (
    <ExpenseChoice title="Удалить заказ" error={remove.error?.message} busy={remove.isPending} onKeep={() => drop(true)} onDrop={() => drop(false)} onClose={onClose}>
      <p>{o.work}, {o.patientName}. В кассе записан расход{o.priceSom ? <> <b className="num">{somText(o.priceSom)}</b></> : ''} за этот заказ.</p>
      <p className="hint small">Удалите и его, если технику не платили. Оставьте, если деньги уже отдали.</p>
    </ExpenseChoice>
  )
}
