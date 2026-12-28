import { useState } from 'react'

import type { Schemas } from '../api/client'
import type { TaskPatient } from '../tasks/TaskDialog'
import { useLabOrders } from './api'
import { LabOrderDialog } from './LabOrderDialog'
import { LabRow } from './LabRow'
import { useLabActions } from './useLabActions'
import './lab.css'

type Me = Schemas['BookingViewsMe']

/**
 * Блок «Лаборатория» в карточке пациента: его работы (ещё не установленные — все, установленные — последние три) и
 * «＋ В лабораторию» с этим пациентом. Работ нет — только кнопка (или, если кнопка снаружи, — ничего).
 */
export function PatientLab({ me, patient, adding, onAdding, onBook }: {
  me: Me
  patient: TaskPatient
  /** «Записать на примерку» после «Пришла» */
  onBook?: (patientId: number, doctorId: number) => void
  /** «＋ Заказ в лабораторию» снаружи (строка ссылок в карточке пациента); тогда своей кнопки нет */
  adding?: boolean
  onAdding?: (on: boolean) => void
}) {
  const list = useLabOrders({ patientId: patient.id })
  const { actions, dialogs, error, busyId } = useLabActions(me, undefined, onBook)
  const [own, setCreating] = useState(false)
  const creating = own || Boolean(adding)
  const close = () => { setCreating(false); onAdding?.(false) }
  const all = list.data ?? []
  const shown = [...all.filter((o) => o.status !== 'FITTED'), ...all.filter((o) => o.status === 'FITTED').slice(-3)]
  // Кнопка снаружи и работ нет — пустой секции нет, только окно заказа
  if (onAdding && !shown.length && !error) {
    return creating ? <LabOrderDialog me={me} preset={{ patient, short: true }} onClose={close} /> : null
  }
  return (
    <section className="patient-lab" aria-label="Лаборатория пациента">
      <div className="patient-lab-head">
        {shown.length > 0 && <h3>Лаборатория <span className="hint">{shown.length}</span></h3>}
        {/* «＋ В лабораторию» — у блока всегда (2026-12-03, аудит): из карточки пациента — сразу заказ с ним */}
        <button type="button" className="btn small" onClick={() => setCreating(true)}>＋ В лабораторию</button>
      </div>
      {shown.length > 0 && (
        <ul className="lab-cards">
          {shown.map((o) => <LabRow key={o.id} order={o} showPatient={false} busy={busyId === o.id} actions={{ ...actions, onOpenPatient: undefined }} />)}
        </ul>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
      {creating && <LabOrderDialog me={me} preset={{ patient, short: true }} onClose={close} />}
      {dialogs}
    </section>
  )
}
