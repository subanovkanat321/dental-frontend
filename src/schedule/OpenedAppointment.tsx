import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { AppointmentPanel } from './AppointmentPanel'

type Me = Schemas['BookingViewsMe']

/**
 * Приём по номеру — с сервера, и его карточка поверх экрана (та же {@link AppointmentPanel}, что в «Расписании»): строка
 * таблицы «Кассы» или «Принять оплату» под этапом плана лечения (intent «pay» — сразу к оплате). Своего пути оплаты
 * здесь нет: оплата — блок карточки приёма.
 */
export function OpenedAppointment({ id, me, onClose, onOpenPatient, intent }: {
  id: number; me: Me; onClose: () => void; onOpenPatient?: (patientId: number) => void; intent?: 'pay'
}) {
  const a = useQuery({
    queryKey: ['appointment', id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}', { params: { path: { id } } })),
  })
  if (a.isPending) return <aside className="panel panel-full appt-card" aria-label="Карточка приёма"><Loading /></aside>
  if (a.error) return <aside className="panel panel-full appt-card" aria-label="Карточка приёма"><p className="error">{a.error.message}</p></aside>
  return <AppointmentPanel key={a.data.id} appointment={a.data} me={me} onClose={onClose} onOpenPatient={onOpenPatient} intent={intent} />
}

export default OpenedAppointment
