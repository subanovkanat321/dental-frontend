import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/**
 * Сами заявки на запись (будущие REQUESTED к врачам, чьё расписание человек может менять, — те же, что в числе
 * useRequestCount), по времени: список под плашкой «🆕 N заявок» в «Расписании». Под ключом ['appointment-requests'] —
 * подтвердили, отклонили, перенесли — refreshAppointmentData перечитает. Опроса нет: число опрашивается раз в минуту,
 * поменялось — плашка перечитывает список (`version`).
 */
export function useRequestList(enabled: boolean, version: number) {
  return useQuery({
    queryKey: ['appointment-requests', 'list', version],
    queryFn: () => unwrap(api.GET('/api/appointments/requests')),
    enabled,
    placeholderData: (previous) => previous,
  })
}
