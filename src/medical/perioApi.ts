import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { PERIO_PROBLEM_MM } from '../jaw3d/model'

export type PerioTooth = Schemas['PerioTooth']

export const perioKey = (patientId: number) => ['perio', patientId] as const

/** Пародонтальная карта пациента: зуб → осмотр. Нет доступа к медкарте — пусто, без ошибки на экране. */
export function usePerio(patientId: number, enabled = true) {
  return useQuery({
    queryKey: perioKey(patientId),
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/perio', { params: { path: { patientId } } })),
    enabled,
    retry: false,
  })
}

/** Самая большая глубина осмотра, мм. */
export function deepest(t: Pick<PerioTooth, 'depths'>): number {
  return Math.max(0, ...t.depths)
}

/** Слово о глубине для подсказки: норма до 3 мм, 4–5 — карман, 6 и больше — глубокий карман. */
export function perioWord(mm: number): string {
  return mm >= 6 ? 'глубокий карман' : mm >= PERIO_PROBLEM_MM ? 'карман' : 'норма'
}

