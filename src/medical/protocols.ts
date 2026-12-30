import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

type Summary = Schemas['TreatmentProtocolsSummary']

/** Подпись внизу каждого протокола (решение владельца 2026-12-30): справка с источником, отвечает врач. */
export const PROTOCOL_DISCLAIMER = 'Это короткая справка по источнику. Решение принимает врач. Tish не отвечает за содержание медицинских текстов.'

/**
 * Протоколы лечения: код МКБ-10 → протокол. Один запрос на сессию; ошибка (регистратура — 403, нет сети) — просто нет
 * ссылок.
 */
export function useProtocolCodes(enabled: boolean): Map<string, Summary> {
  const list = useQuery({
    queryKey: ['protocols'],
    queryFn: () => unwrap(api.GET('/api/protocols')),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  })
  const map = new Map<string, Summary>()
  for (const p of list.data ?? []) for (const c of p.codes) map.set(c, p)
  return map
}
