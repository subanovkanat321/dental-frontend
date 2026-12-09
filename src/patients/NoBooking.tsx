import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Select } from '../layout/Select'

import { canSetNoBooking, NO_BOOKING_REASONS, noBookingText, type Reason } from './noBooking'

type Patient = Schemas['PatientView']
type Me = Schemas['BookingViewsMe']

/** Предупреждение в шапке карточки пациента и в форме записи: запись онлайн для него закрыта. */
export function NoBookingNote({ patient, booking = false }: { patient: Pick<Patient, 'noBooking'> | undefined | null; booking?: boolean }) {
  const text = noBookingText(patient)
  if (!text) return null
  return (
    <p className="no-booking" role="note">
      {text}
      {booking && <span className="hint"> Записать можно — решаете вы. Сам пациент онлайн не запишется.</span>}
    </p>
  )
}

/** «Прочее» карточки → «Не записывать»: причина и уточнение; снять — одной кнопкой. */
export function NoBookingBox({ patient, me }: { patient: Patient; me: Me }) {
  const client = useQueryClient()
  const current = patient.noBooking?.reason ?? null
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<Reason>(current ?? 'RUDE')
  const [note, setNote] = useState(patient.noBooking?.note ?? '')
  const save = useMutation<Patient, ApiError, { reason?: Reason; note?: string }>({
    mutationFn: (body) => unwrap(api.PUT('/api/patients/{id}/no-booking', { params: { path: { id: patient.id } }, body })),
    onSuccess: () => {
      setOpen(false)
      for (const key of ['patient-card', 'appointments', 'appointment', 'patients']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  if (!canSetNoBooking(me)) return null
  const error = save.error ? Object.values(save.error.fieldErrors)[0] ?? save.error.message : null
  return (
    <section className="patient-no-booking" aria-label="Не записывать">
      <h3>Не записывать</h3>
      <p className="hint small">Самозапись (бот, сайт) вежливо откажет: «Запись онлайн недоступна, свяжитесь с клиникой» — без причины.
        Сотрудник при записи увидит предупреждение.</p>
      {!open && (
        <div className="actions">
          <button type="button" className="btn small" onClick={() => setOpen(true)}>{current ? 'Изменить причину' : 'Не записывать…'}</button>
          {current && <button type="button" className="btn small ghost" disabled={save.isPending} onClick={() => save.mutate({})}>Снять отметку</button>}
        </div>
      )}
      {open && (
        <form className="form narrow" aria-label="Не записывать" onSubmit={(e) => { e.preventDefault(); save.mutate({ reason, note: note.trim() || undefined }) }}>
          <label className="field"><span>Причина</span>
            <Select value={reason} onChange={(e) => setReason(e.target.value as Reason)}>
              {NO_BOOKING_REASONS.map(([r, name]) => <option key={r} value={r}>{name}</option>)}
            </Select>
          </label>
          <label className="field"><span>{reason === 'OTHER' ? 'Какая причина' : 'Уточнение — можно не писать'}</span>
            <input value={note} maxLength={200} required={reason === 'OTHER'} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </form>
      )}
    </section>
  )
}
