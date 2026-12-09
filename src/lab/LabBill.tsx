import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { somText } from '../lib/time'
import type { LabOrder } from './api'
import { Sheet } from './LabOrderDialog'
import { fittingText } from './text'

type Offer = Schemas['LabBillingOffer']
type Line = Schemas['LabBillingLine']

/** Строка словами: «Коронка цирконий × 2 — 40 000 сом» (цены не видно — без суммы). */
function lineText(line: Line, serviceId: number): string {
  const o = line.options.find((x) => x.serviceTypeId === serviceId) ?? line.options[0]!
  const qty = line.qty > 1 ? ` × ${line.qty}` : ''
  return `${o.name}${qty}${o.priceSom != null ? ` — ${somText(o.priceSom * line.qty)}` : ''}`
}

/**
 * Лаборатория «Установлено» → «Добавить в оплату?» (2026-12-09). Сервер подбирает приём (примерка или приём пациента
 * сегодня) и услуги прайса под работы наряда (`GET /api/lab-orders/{id}/bill`); нечего предлагать — окно не появляется.
 * Несколько подходящих услуг — выбор в строке. «Добавить в оплату» — строки в приём одним запросом, дальше оплата как
 * обычно (карточка приёма или «Касса»).
 */
export function BillPrompt({ order, onClose }: { order: LabOrder; onClose: () => void }) {
  const client = useQueryClient()
  const offer = useQuery({
    queryKey: ['lab-bill', order.id],
    queryFn: () => unwrap(api.GET('/api/lab-orders/{id}/bill', { params: { path: { id: order.id } } })),
    staleTime: 0,
  })
  const data: Offer | undefined = offer.data
  const empty = offer.isError || (data != null && (data.appointmentId == null || data.lines.length === 0))
  useEffect(() => { if (empty) onClose() }, [empty, onClose])
  // Выбранная услуга каждой строки (по индексу работы); по умолчанию — первая, её сервер считает лучшей
  const [picked, setPicked] = useState<Record<number, number>>({})
  const choice = (i: number, line: Line) => picked[i] ?? line.options[0]!.serviceTypeId
  const add = useMutation<Schemas['LabBillingBilled'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/lab-orders/{id}/bill', {
      params: { path: { id: order.id } },
      body: {
        appointmentId: data!.appointmentId!,
        lines: data!.lines.map((l, i) => ({ serviceTypeId: choice(i, l), qty: l.qty, teeth: l.teeth })),
      },
    })),
    onSuccess: (r) => {
      void client.invalidateQueries({ queryKey: ['appointment', r.appointmentId] })
      void client.invalidateQueries({ queryKey: ['appointments'] })
      onClose()
    },
  })
  if (!data || empty) return null
  const lines = data.lines
  const prices = lines.map((l, i) => l.options.find((o) => o.serviceTypeId === choice(i, l))?.priceSom)
  const total = prices.every((p) => p != null) ? prices.reduce<number>((s, p, i) => s + p! * lines[i]!.qty, 0) : null
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate()
  }
  return (
    <Sheet title="Работа установлена" onClose={onClose} onSubmit={submit} className="lab-bill">
      <p className="lab-fitting-ask">
        Добавить в оплату{lines.length === 1 ? `: ${lineText(lines[0]!, choice(0, lines[0]!))}` : ''}?
      </p>
      <p className="hint small">{order.patientName} · приём {fittingText(data.appointmentAt!)}{data.doctorName ? ` · ${data.doctorName}` : ''}</p>
      <ul className="lab-bill-lines">
        {lines.map((l, i) => (
          <li key={i}>
            <span className="hint small">{l.work}</span>
            {l.options.length > 1 ? (
              <Select aria-label={`Услуга: ${l.work}`} value={choice(i, l)}
                onChange={(e) => setPicked({ ...picked, [i]: Number(e.target.value) })}>
                {l.options.map((o) => (
                  <option key={o.serviceTypeId} value={o.serviceTypeId}>{o.name}{o.priceSom != null ? ` — ${somText(o.priceSom)}` : ''}</option>
                ))}
              </Select>
            ) : lines.length > 1 && <span>{lineText(l, choice(i, l))}</span>}
          </li>
        ))}
      </ul>
      {total != null && lines.length > 1 && <p className="strong">Итого: {somText(total)}</p>}
      {add.error && <p className="error" role="alert">{Object.values(add.error.fieldErrors)[0] ?? add.error.message}</p>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Не сейчас</button>
        <button type="submit" className="btn primary" disabled={add.isPending}>
          {total != null ? `Добавить в оплату · ${somText(total)}` : 'Добавить в оплату'}</button>
      </div>
    </Sheet>
  )
}
