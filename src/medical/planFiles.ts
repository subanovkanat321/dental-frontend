import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

export const planFilesKey = (patientId: number) => ['plan-files', patientId] as const

/** PDF у этапов плана пациента (V389 бэкенда) — один запрос на план, раскладываем по stepId. */
export function usePlanFiles(patientId: number) {
  return useQuery({
    queryKey: planFilesKey(patientId),
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/files', { params: { path: { patientId } } })),
    retry: false,
  })
}
