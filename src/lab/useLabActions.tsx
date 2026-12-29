import { useCallback, useState } from 'react'

import type { Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { useDeleteOrder, useOrderStatus, usePay, type LabOrder } from './api'
import { DeleteDialog, PayDialog, ReworkDialog, UnpayDialog } from './LabDialogs'
import { LabOrderDialog } from './LabOrderDialog'
import type { LabActions } from './LabRow'
import { FittingPrompt, SendDialog } from './LabSend'
import { BillPrompt } from './LabBill'
import { hasFutureFitting } from './text'

type Me = Schemas['BookingViewsMe']

/**
 * Действия со строкой заказа и их окна (изменить, переделка, оплата) — одни для раздела «Лаборатория» и карточки
 * пациента. Возвращает обработчики для LabRow, окна (`dialogs`) и ошибку последнего действия.
 * «Пришла» без будущей примерки — окно «Работа пришла — записать на примерку?» (FittingPrompt; onBook — новая запись).
 * «Установлено» — «Добавить в оплату: Коронка, 12 000 сом?» (BillPrompt), если серверу есть что предложить.
 */
export function useLabActions(me: Me, onOpenPatient?: (patientId: number) => void, onBook?: (patientId: number, doctorId: number) => void) {
  const status = useOrderStatus()
  const pay = usePay()
  const remove = useDeleteOrder()
  const [editing, setEditing] = useState<LabOrder | null>(null)
  const [rework, setRework] = useState<LabOrder | null>(null)
  const [paying, setPaying] = useState<{ order: LabOrder; fromLab: boolean } | null>(null)
  const [unpaying, setUnpaying] = useState<LabOrder | null>(null)
  const [deleting, setDeleting] = useState<LabOrder | null>(null)
  const [sending, setSending] = useState<{ order: LabOrder; mode: 'wa' | 'link' } | null>(null)
  const [arrived, setArrived] = useState<LabOrder | null>(null)
  const [fitted, setFitted] = useState<LabOrder | null>(null)
  const closeBill = useCallback(() => setFitted(null), [])

  const actions: LabActions = {
    onEdit: setEditing,
    onStatus: (o, s) => status.mutate({ id: o.id, status: s }, {
      // Из ожидания в «Готово»: примерки впереди нет — предложить записать или привязать будущий приём
      onSuccess: (saved) => {
        if (s === 'READY' && o.status !== 'FITTED' && !hasFutureFitting(saved)) setArrived(saved)
        // Установили — предложить услугу в оплату приёма (сервер решит, есть ли что и куда)
        if (s === 'FITTED') setFitted(saved)
      },
    }),
    onSend: (o) => setSending({ order: o, mode: 'wa' }),
    onLink: (o) => setSending({ order: o, mode: 'link' }),
    onRework: setRework,
    onPay: (o) => setPaying({ order: o, fromLab: false }),
    onRecord: (o) => setPaying({ order: o, fromLab: true }),
    onUnpay: async (o) => {
      if (o.expenseId != null) setUnpaying(o)
      else if (await ask('Отменить оплату технику?', { ok: 'Отменить оплату', danger: true })) pay.mutate({ id: o.id, paid: false })
    },
    onOpenPatient,
    onDelete: async (o) => {
      if (o.expenseId != null) setDeleting(o)
      else if (await ask(`Удалить заказ «${o.work}» — ${o.patientName}?`, { ok: 'Удалить', danger: true })) remove.mutate({ id: o.id })
    },
  }
  const error = status.error ?? pay.error ?? remove.error
  const dialogs = (
    <>
      {editing && <LabOrderDialog key={editing.id} me={me} order={editing} onClose={() => setEditing(null)} />}
      {rework && <ReworkDialog order={rework} onClose={() => setRework(null)} />}
      {paying && <PayDialog order={paying.order} fromLab={paying.fromLab} onClose={() => setPaying(null)} />}
      {unpaying && <UnpayDialog order={unpaying} onClose={() => setUnpaying(null)} />}
      {deleting && <DeleteDialog order={deleting} onClose={() => setDeleting(null)} />}
      {sending && <SendDialog order={sending.order} mode={sending.mode} me={me} onClose={() => setSending(null)} />}
      {arrived && <FittingPrompt order={arrived} onBook={onBook} onClose={() => setArrived(null)} />}
      {fitted && <BillPrompt key={fitted.id} order={fitted} onClose={closeBill} />}
    </>
  )
  return { actions, dialogs, error, busyId: status.isPending ? status.variables?.id : undefined }
}
