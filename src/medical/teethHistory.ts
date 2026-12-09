import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/** Тот же запрос, что у уголков «есть записи» на карте зубов, — один на вкладку и счётчик. */
export function useTeethHistory(patientId: number, enabled = true) {
  return useQuery({
    queryKey: ['teeth-history', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth/history', { params: { path: { patientId } } })),
    retry: false,
    enabled,
  })
}
