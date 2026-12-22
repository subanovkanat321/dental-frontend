import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../api/client'

/**
 * «Предложить перенос» у приёма с неявкой: пациенту уходит вежливое сообщение в бот с кнопкой «Записаться снова» (без
 * упрёка и суммы). Один раз на приём — сервер повторно не даст; пациенту без бота писать некуда, кнопку не показываем.
 */
export function RebookOffer({ appointmentId }: { appointmentId: number }) {
  const [sent, setSent] = useState(false)
  const offer = useMutation<unknown, ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/offer-rebook', { params: { path: { id: appointmentId } } })),
    onSuccess: () => setSent(true),
  })
  if (sent) return <p className="hint small" role="status">Пациенту отправлено предложение записаться на другое время.</p>
  return (
    <div className="rebook-offer">
      <button type="button" className="btn small" disabled={offer.isPending} onClick={() => offer.mutate()}>Предложить перенос</button>
      <span className="hint small"> — пациент получит сообщение с кнопкой «Записаться снова»</span>
      {offer.error && <p className="error small" role="alert">{offer.error.message}</p>}
    </div>
  )
}
