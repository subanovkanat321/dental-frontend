import { useState } from 'react'

import type { Schemas } from '../api/client'
import type { TaskPatient } from '../tasks/TaskDialog'
import { useLabOrders } from './api'
import { LabOrderDialog } from './LabOrderDialog'
import { LabRow } from './LabRow'
import { PastExpenses } from './PastExpenses'
import { useLabActions } from './useLabActions'
import './lab.css'

type Me = Schemas['BookingViewsMe']

/**
 * Блок «Лаборатория» в карточке пациента: его заказы (ещё не установленные — все, установленные — последние три) и «＋ Заказ в
 * лабораторию» с этим пациентом — единственный вход: в «⋯» и в «Деньгах» его нет. Прежние расходы на техника — строками под заказами.
 * Кто заказов не делает, видит блок, только если они есть.
 */
export function PatientLab({ me, patient, canOrder, money = false, onBook }: {
  me: Me
  patient: TaskPatient
  canOrder: boolean
  /** Видит расходы по пациенту: врач и руководитель */
  money?: boolean
  /** «Записать на примерку» после «Пришла» */
  onBook?: (patientId: number, doctorId: number) => void
}) {
  const list = useLabOrders({ patientId: patient.id })
  const { actions, dialogs, error, busyId } = useLabActions(me, undefined, onBook)
  const [creating, setCreating] = useState(false)
  const all = list.data ?? []
  const shown = [...all.filter((o) => o.status !== 'FITTED'), ...all.filter((o) => o.status === 'FITTED').slice(-3)]
  if (!canOrder && !shown.length && !error) return null
  return (
    <section className="patient-lab" aria-label="Лаборатория пациента">
      <div className="patient-lab-head">
        <h3>Лаборатория {shown.length > 0 && <span className="hint">{shown.length}</span>}</h3>
        {canOrder && <button type="button" className="btn small" onClick={() => setCreating(true)}>＋ Заказ в лабораторию</button>}
      </div>
      {shown.length > 0 && (
        <ul className="lab-cards">
          {shown.map((o) => <LabRow key={o.id} order={o} showPatient={false} busy={busyId === o.id} actions={{ ...actions, onOpenPatient: undefined }} />)}
        </ul>
      )}
      {money && <PastExpenses me={me} patient={patient} orders={list.data} canOrder={canOrder} />}
      {error && <p className="error" role="alert">{error.message}</p>}
      {creating && <LabOrderDialog me={me} preset={{ patient, short: true }} onClose={() => setCreating(false)} />}
      {dialogs}
    </section>
  )
}
