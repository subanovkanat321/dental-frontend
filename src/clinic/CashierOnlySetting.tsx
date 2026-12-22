import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type Clinic = Schemas['ClinicView']

/**
 * «О клинике → Приём оплаты» (V520): врач пишет, сколько вышло за приём, и передаёт его на кассу; деньги берёт
 * регистратор (или руководитель). Выключено — как раньше: оплату принимает и врач.
 */
export function CashierOnlySetting({ canEdit, clinic }: { canEdit: boolean; clinic: Clinic }) {
  const client = useQueryClient()
  const on = Boolean(clinic.cashierOnly)
  const save = useMutation<Schemas['ClinicControllerCashierOnly'], ApiError, boolean>({
    mutationFn: (cashierOnly) => unwrap(api.PUT('/api/clinic/cashier-only', { body: { cashierOnly } })),
    onSuccess: (saved) => {
      client.setQueryData<Clinic>(['clinic'], (c) => (c ? { ...c, cashierOnly: saved.cashierOnly } : c))
      void client.invalidateQueries({ queryKey: ['me'] })
    },
  })
  return (
    <section className="card-block" aria-label="Приём оплаты">
      <h2>Приём оплаты</h2>
      <label className="check">
        <input type="checkbox" checked={on} disabled={!canEdit || save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
        Оплату принимает только регистратор
      </label>
      <p className="hint small">
        Врач после приёма пишет, сколько вышло, и нажимает «Передать на кассу» — регистратору приходит сообщение, приём
        появляется в «К оплате на кассе». Деньги принимает регистратор (или руководитель). Услуги в приём врач вносит,
        как и раньше.{canEdit ? '' : ' Включает руководитель.'}
      </p>
      {save.error && <p className="error">{save.error.message}</p>}
    </section>
  )
}
