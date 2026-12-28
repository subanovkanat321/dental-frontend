import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { visitWorks } from './fromVisit'
import { LabOrderDialog } from './LabOrderDialog'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']

/**
 * «＋ Работа технику» и «⋯ → Заказ в лабораторию» из карточки приёма (2026-12-17): тот же заказ-наряд, что в разделе «Лаборатория»,
 * но сначала — только главное (с 2026-12-28 — вместе с деньгами технику), и уже заполненный по этому приёму: пациент, врач и работы
 * по зубам приёма ({@link visitWorks}: этапы плана с коронкой, мостом, виниром… на отмеченных зубах). Пока зубы и план грузятся —
 * окна нет (доли секунды); не загрузились (нет прав на медкарту) — окно с одной пустой работой, как раньше.
 */
export function AppointmentLabOrder({ me, appointment: a, onClose }: { me: Me; appointment: Appointment; onClose: () => void }) {
  const patientId = a.patient.id
  const teeth = useQuery({
    queryKey: ['visit-teeth', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const plan = useQuery({
    queryKey: ['plan', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan', { params: { path: { patientId } } })),
    retry: false,
  })
  if (teeth.isPending || plan.isPending) return null
  const works = visitWorks(a.id, teeth.data ?? [], plan.data ?? [], a.serviceName)
  return (
    <LabOrderDialog me={me} onClose={onClose}
      preset={{ patient: { id: patientId, fullName: a.patient.fullName }, doctorId: a.doctorId,
        appointment: { id: a.id, startAt: a.startAt, status: a.status }, works, short: true }} />
  )
}
