import { useState } from 'react'

import type { Schemas } from '../api/client'
import { useMe } from '../api/me'
import { toothWork } from './fromVisit'
import { LabOrderDialog } from './LabOrderDialog'

type Step = Schemas['TreatmentStepView']

/**
 * «🧪 В лабораторию» в карточке зуба медкарты (2026-12-17): заказ-наряд с этим зубом — вид работы по этапу плана на нём
 * («Коронка металлокерамика» → коронка), иначе коронка. Из приёма — и врач, и приём-примерка этого приёма. Тот же заказ,
 * что в разделе «Лаборатория».
 */
export function ToothLab({ patient, number, plan, appointment }: {
  patient: { id: number; fullName: string }
  number: number
  plan?: readonly Step[]
  appointment?: Schemas['AppointmentView']
}) {
  const me = useMe().data
  const [open, setOpen] = useState(false)
  if (!me) return null
  return (
    <>
      <button type="button" className="btn small tooth-lab" onClick={() => setOpen(true)}>🧪 В лабораторию</button>
      {open && (
        <LabOrderDialog me={me} onClose={() => setOpen(false)}
          preset={{ patient, works: [toothWork(number, plan ?? [])], doctorId: appointment?.doctorId, short: true,
            appointment: appointment ? { id: appointment.id, startAt: appointment.startAt, status: appointment.status } : undefined }} />
      )}
    </>
  )
}
