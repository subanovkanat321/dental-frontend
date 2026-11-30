import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/** Ключ запросов «Второго мнения» клиники; число — `[...OPINIONS_KEY, 'count']`. */
export const OPINIONS_KEY = ['clinic-opinions']

/** Сколько открытых запросов города ждут нашего ответа — число у «Пациенты → Запросы» (отдельно: Shell его грузит всегда). */
export function useOpinionCount(enabled: boolean) {
  return useQuery({
    queryKey: [...OPINIONS_KEY, 'count'],
    queryFn: () => unwrap(api.GET('/api/clinic/opinions/count')),
    enabled,
    staleTime: 60_000,
  })
}
