import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import { refreshAppointmentData } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']

/**
 * «Пациент сообщил об оплате» (V444 бэкенда): пациент нажал «Я оплатил(а)» на странице оплаты по ссылке. Сам Tish оплату
 * не ставит — сотрудник сверяет деньги в приложении банка: «✅ Подтвердить» открывает обычную форму оплаты способом
 * «Перевод» (как «✅ Оплатил — отметить» в окне QR), «Не пришло» снимает метку. Отметили оплату — метка уходит сама.
 */
export function PayReportNote({ a, onConfirm }: { a: Appointment; onConfirm?: () => void }) {
  const client = useQueryClient()
  const dismiss = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/appointments/{id}/pay-report', { params: { path: { id: a.id } } })),
    onSuccess: () => refreshAppointmentData(client, ['appointment']),
  })
  if (a.payReportSom == null) return null
  return (
    <div className="pay-report-note" role="status">
      <p><span aria-hidden="true">🔔</span> Пациент сообщил об оплате <b className="num">{somText(a.payReportSom)}</b> — проверьте
        в приложении банка</p>
      <div className="pay-report-actions">
        {onConfirm && <button type="button" className="btn primary" onClick={onConfirm}>✅ Подтвердить</button>}
        <button type="button" className="btn ghost" disabled={dismiss.isPending} onClick={() => dismiss.mutate()}>Не пришло</button>
      </div>
      {dismiss.error && <p className="error small" role="alert">{dismiss.error.message}</p>}
    </div>
  )
}
