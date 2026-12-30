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

/** Подпись сервера «кто обновил», когда анкету заполнил сам пациент по ссылке (Anamnesis.BY_PATIENT). */
export const ANAMNESIS_BY_PATIENT = 'пациент, дома по ссылке'

/** Нужна ли пациенту анкета и когда её заполнили — без ответов, поэтому видит и регистратура. */
export function useAnamnesisNeed(patientId: number, enabled = true) {
  return useQuery({
    queryKey: ['anamnesis-need', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/home-sign/anamnesis', { params: { path: { patientId } } })),
    retry: false,
    enabled,
  })
}

/** Анкета старше года — пора обновить (как «Анкета до визита» бэкенда, FRESH = 365 дней) */
export function anamnesisStale(an: Pick<Schemas['AnamnesisView'], 'updatedAt'> | undefined, now = Date.now()): boolean {
  return !an?.updatedAt || now - Date.parse(an.updatedAt) > 365 * 24 * 3600_000
}
