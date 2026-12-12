import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from './client'

/** Анкета пациента — медданные: видят врач его приёмов и админ (проверяет сервер, иначе 403). */
export function useAnamnesis(patientId: number | undefined, enabled = true) {
  return useQuery({
    queryKey: ['anamnesis', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/anamnesis', { params: { path: { patientId: patientId! } } })),
    enabled: enabled && patientId != null,
    retry: false,
  })
}

/** Анкета старше года — пора обновить (как «Анкета до визита» бэкенда, FRESH = 365 дней) */
export function anamnesisStale(an: Schemas['AnamnesisView'] | undefined, now = Date.now()): boolean {
  return !an?.updatedAt || now - Date.parse(an.updatedAt) > 365 * 24 * 3600_000
}
