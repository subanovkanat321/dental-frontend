import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'

/**
 * «План завершён — поздравить пациента»: когда все этапы сделаны, одна кнопка отправляет пациенту в бот
 * короткое поздравление (текст — с сервера, он же уходит сам через 1–4 дня). Нажали — бот сам уже не напишет;
 * второй раз не отправить (сервер 409). Только пациентам с ботом; не автоматом — решает сотрудник.
 */
export function PlanCongrats({ patientId }: { patientId: number }) {
  const [sent, setSent] = useState(false)
  const send = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/plan/congratulate', { params: { path: { patientId } } })),
    onSuccess: () => setSent(true),
  })
  if (sent) return <p className="hint" role="status">🎉 Поздравление отправлено пациенту в бот.</p>
  return (
    <div className="plan-congrats">
      <p className="hint small">Все этапы плана сделаны. Можно поздравить пациента: он получит в боте тёплое сообщение и напоминание про осмотр раз в полгода.</p>
      <button type="button" className="btn primary" disabled={send.isPending} onClick={() => send.mutate()}>🎉 План завершён — поздравить пациента</button>
      {send.error && <p className="error" role="alert">{send.error.message}</p>}
    </div>
  )
}
