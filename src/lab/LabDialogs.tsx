import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, unwrap } from '../api/client'

import { addDays, somText, todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import { useOrderStatus, usePay, type LabOrder } from './api'
import { Sheet } from './LabOrderDialog'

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

/**
 * «Оплатить технику» и «Записать расход» по сумме от лаборатории: галочка «Записать в расходы» (статья «Зуботехническая
 * лаборатория», на врача). Сумма от лаборатории (fromLab) или цены нет — поле суммы: подставлено, можно поправить; сумма
 * уходит вместе с оплатой и становится ценой работы (один запрос, сервер — LabOrders.pay). Цена есть — просто сумма.
 * Второй раз не записать: оплаченную работу сервер не оплачивает (409), пункт пропадает.
 */
export function PayDialog({ order, onClose, fromLab = false }: { order: LabOrder; onClose: () => void; fromLab?: boolean }) {
  // Расход на технику по этому пациенту уже записан вручную («Расход (техник, лаборатория)» в приёме) — второй раз не
  // записываем, иначе он посчитается дважды: галочка снята, а над ней предупреждение
  const existing = useQuery({
    queryKey: ['expenses', 'patient', order.patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/expenses', { params: { path: { patientId: order.patientId } } })),
    retry: false,
  })
  const alreadyNoted = (existing.data ?? []).filter((x) => /техник|лаборатор/i.test(x.category ?? ''))
  const [expense, setExpense] = useState(true)
  const [touched, setTouched] = useState(false)
  const record = touched ? expense : expense && alreadyNoted.length === 0
  const noPrice = !((order.priceSom ?? 0) > 0)
  const ask = fromLab || noPrice
  const [price, setPrice] = useState(fromLab && order.labPriceSom != null ? String(order.labPriceSom) : '')
  const pay = usePay()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (ask && !(Number(price) > 0)) return
    pay.mutate({ id: order.id, paid: true, expense: record, priceSom: ask ? Number(price) : undefined }, { onSuccess: onClose })
  }
  const error = pay.error?.fieldErrors.priceSom ?? pay.error?.message
  return (
    <Sheet title={fromLab ? 'Записать расход' : 'Оплатить технику'} onClose={onClose} onSubmit={submit} className="lab-pay">
      {ask ? (
        <>
          <p>«{order.labName}» — {order.work}, {order.patientName}</p>
          <label className="field"><span>{fromLab ? 'Сумма за работу, сом' : 'Цена технику, сом'}</span>
            <input inputMode="numeric" value={price} required autoFocus placeholder="Сколько заплатили технику"
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} /></label>
          <p className="hint small">{fromLab
            ? `Сумму указала лаборатория${order.priceSom ? `; в заказе было ${somText(order.priceSom)}` : ''}. Проверьте — она сохранится ценой работы.`
            : 'Цену при заказе не вписали — она сохранится в заказе.'}</p>
        </>
      ) : (
        <p>«{order.labName}» — {order.work}, {order.patientName}: <strong className="num">{somText(order.priceSom ?? 0)}</strong></p>
      )}
      <label className="check">
        <input type="checkbox" checked={record} onChange={(e) => { setTouched(true); setExpense(e.target.checked) }} />
        Записать в «Расходы» — статья «Зуботехническая лаборатория», врач {order.doctorName}
      </label>
      {alreadyNoted.length > 0 && (
        <p className="warning small" role="status">
          У пациента уже записан расход на технику: {alreadyNoted.map((x) => `${x.category} ${somText(x.amountSom)}`).join(', ')}. Галочка снята — чтобы не посчитать
          дважды. Если это другая работа, поставьте её.
        </p>
      )}
      <p className="hint small">Расход врача: виден в «Расходах», «Моих расходах» и в «Чистыми за месяц». Уже записали расход сами — снимите галочку.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn primary" disabled={pay.isPending || (ask && !(Number(price) > 0))}>{fromLab ? 'Записать' : 'Оплачено'}</button>
      </div>
    </Sheet>
  )
}
