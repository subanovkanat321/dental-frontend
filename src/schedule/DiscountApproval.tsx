import { useState } from 'react'

import type { Schemas } from '../api/client'
import { givenByClinic } from '../lib/discount'
import { somText } from '../lib/time'
import { draftSom, type DiscountDraft } from './discountDraft'
import { useDiscountRequest, useDiscountRequestActions } from './discountRequest'

type Policy = Schemas['DiscountPoliciesPolicy']

/**
 * «Согласование скидки» в оплате: скидка не по правам («Кто может давать скидку») — «Попросить согласие у руководителя»;
 * ждёт — «Ждём согласия», разрешили — «Вписать скидку» (проходит один раз), отказали — подсказка. У руководителя —
 * заявка с «Разрешить / Отказать» (то же — кнопками в боте). Сумму и права проверяет сервер.
 */
export function DiscountApproval({ appointmentId, price, policy, discount, onUse }: {
  appointmentId: number
  price: number | null
  policy?: Policy
  discount: DiscountDraft | null
  onUse: (som: number) => void
}) {
  const latest = useDiscountRequest(appointmentId)
  const { ask, decide } = useDiscountRequestActions(appointmentId)
  const [open, setOpen] = useState(false)
  const [som, setSom] = useState('')
  const [comment, setComment] = useState('')
  const r = latest.data
  const error = ask.error?.message || decide.error?.message

  // Руководитель: просят согласие
  if (r?.canDecide) {
    return (
      <div className="pay-tag-note" role="group" aria-label="Просят согласовать скидку">
        <span>💸 Просят согласовать скидку: <strong className="num">{somText(r.discountSom)}</strong> из {somText(r.priceSom)}
          {r.comment ? ` · «${r.comment}»` : ''}</span>
        <button type="button" className="btn small" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: true })}>Разрешить</button>
        <button type="button" className="btn small" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: false })}>Отказать</button>
        {error && <span className="error small" role="alert">{error}</span>}
      </div>
    )
  }
  if (!policy) return null
  const wanted = draftSom(price, discount)
  const over = discount != null && wanted * 100 > (price ?? 0) * (policy.myMaxPercent ?? 100)
  const needAsk = !policy.canGive || over
  if (r?.mine && r.status === 'PENDING') {
    return <p className="pay-tag-note hint small" role="status">⏳ Ждём согласия руководителя на скидку {somText(r.discountSom)}.</p>
  }
  if (r?.mine && r.status === 'APPROVED') {
    return (
      <div className="pay-tag-note" role="status">
        <span>✅ Руководитель разрешил скидку {somText(r.discountSom)} — один раз.</span>
        {!discount && <button type="button" className="btn small" onClick={() => onUse(r.discountSom)}>Вписать скидку</button>}
      </div>
    )
  }
  // Бонусы и сертификат клиники вычитают без согласия руководителя
  if (!needAsk || givenByClinic(discount?.reason)) return null
  const rejected = r?.mine && r.status === 'REJECTED'
  if (!open) {
    return (
      <div className="pay-tag-note">
        {rejected && <span className="hint small">❌ Руководитель не разрешил скидку {somText(r!.discountSom)}. </span>}
        <button type="button" className="link" onClick={() => { setOpen(true); setSom(wanted > 0 ? String(wanted) : '') }}>
          Попросить согласие у руководителя на скидку
        </button>
      </div>
    )
  }
  const amount = Number(som)
  const send = () => {
    if (price == null || price < 1 || !(amount > 0) || !Number.isInteger(amount)) return
    ask.mutate({ priceSom: price, discountSom: amount, comment: comment.trim() || undefined }, { onSuccess: () => setOpen(false) })
  }
  return (
    <div className="pay-discount" role="group" aria-label="Просьба о скидке">
      <input type="number" min={1} inputMode="numeric" aria-label="Скидка, сом" placeholder="Скидка, сом" value={som}
        onChange={(e) => setSom(e.target.value)} />
      <input value={comment} maxLength={200} autoComplete="off" aria-label="Комментарий руководителю"
        placeholder="За что скидка (руководитель увидит)" onChange={(e) => setComment(e.target.value)} />
      {price == null || price < 1 ? <p className="hint small">Сначала впишите стоимость приёма</p> : null}
      {error && <p className="error small" role="alert">{error}</p>}
      <button type="button" className="btn small" disabled={ask.isPending || price == null || price < 1 || !(amount > 0)} onClick={send}>Отправить</button>
      <button type="button" className="link" onClick={() => setOpen(false)}>Отмена</button>
    </div>
  )
}
