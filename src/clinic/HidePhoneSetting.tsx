import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type Clinic = Schemas['ClinicView']

/**
 * «О клинике → Телефон пациента у врачей» (V509): руководитель скрывает номер пациента от врачей без другой роли —
 * защита базы от «увода пациентов». Руководитель, регистратура, ассистент и частный врач номер видят.
 */
export function HidePhoneSetting({ canEdit, clinic }: { canEdit: boolean; clinic: Clinic }) {
  const client = useQueryClient()
  const on = Boolean(clinic.hidePatientPhone)
  const save = useMutation<Schemas['ClinicControllerHidePatientPhone'], ApiError, boolean>({
    mutationFn: (hidePatientPhone) => unwrap(api.PUT('/api/clinic/hide-patient-phone', { body: { hidePatientPhone } })),
    onSuccess: (saved) => {
      client.setQueryData<Clinic>(['clinic'], (c) => (c ? { ...c, hidePatientPhone: saved.hidePatientPhone } : c))
      void client.invalidateQueries({ queryKey: ['me'] })
    },
  })
  return (
    <section className="card-block" aria-label="Телефон пациента у врачей">
      <h2>Телефон пациента у врачей</h2>
      <label className="check">
        <input type="checkbox" checked={on} disabled={!canEdit || save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
        Не показывать врачам телефон пациента
      </label>
      <p className="hint small">
        Врач видит имя и всю историю лечения, а вместо номера — «номер скрыт»; по цифрам номера пациента тоже не найти.
        Руководитель, регистратура и ассистент номер видят, как раньше. Частный врач (при «врачи работают независимо»)
        своих пациентов видит с номерами.{canEdit ? '' : ' Включает руководитель.'}
      </p>
      {save.error && <p className="error">{save.error.message}</p>}
    </section>
  )
}
