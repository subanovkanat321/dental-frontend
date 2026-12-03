import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/**
 * Сколько заявок пациентов (из бота и с сайта) ждут «Подтвердить» — красное число у «Пациенты → Записаны» (2026-12-03).
 * Только к врачам, чьё расписание человек может менять, — считает сервер. Свой ключ, не под ['appointments'] (там —
 * списки приёмов: кэш дня правят через setQueriesData, а скрытый раздел не должен держать подписчиков); подтвердили,
 * отклонили, перенесли — refreshAppointmentData перечитает и его. Раз в минуту — новые приходят из бота сами.
 */
export function useRequestCount(enabled: boolean) {
  return useQuery({
    queryKey: ['appointment-requests', 'count'],
    queryFn: () => unwrap(api.GET('/api/appointments/requests/count')),
    enabled,
    refetchInterval: 60_000,
  })
}
