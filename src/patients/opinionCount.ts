import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/** Ключ запросов «Второго мнения» клиники; число — `[...OPINIONS_KEY, 'count']`. */
export const OPINIONS_KEY = ['clinic-opinions']

/**
 * Сколько открытых запросов города ждут нашего ответа — красное число у «Пациенты → Вопросы → Второе мнение» (с 2026-12-09; раньше вкладка «Запросы») (отдельно: Shell его грузит
 * всегда). Раз в минуту, как остальные числа меню.
 */
export function useOpinionCount(enabled: boolean) {
  return useQuery({
    queryKey: [...OPINIONS_KEY, 'count'],
    queryFn: () => unwrap(api.GET('/api/clinic/opinions/count')),
    enabled,
    staleTime: 60_000,
    refetchInterval: 60_000,
  })
}
