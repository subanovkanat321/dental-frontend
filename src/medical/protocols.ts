import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

type Summary = Schemas['TreatmentProtocolsSummary']

/** Подпись внизу каждого протокола — всегда, у клиники и у владельца платформы. */
export const PROTOCOL_DISCLAIMER = 'Решение принимает врач. Протокол — справка, не замена клиническому мышлению.'

/** '2026-12-10' → '10.12.2026' (дата без времени — без часового пояса). */
export function dayText(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

/** Проверен — отметкой Tish (для всех клиник) или своей клиники «Проверено нашим врачом»: тогда можно «Сделать планом». */
export function isVerified(p: { check?: unknown; clinicCheck?: unknown }): boolean {
  return !!p.check || !!p.clinicCheck
}

/**
 * Протоколы клиники (все, решение владельца 2026-12-13 — непроверенные с пометкой): код МКБ-10 → протокол. Один
 * запрос на сессию, отметка клиники обновляет кэш; ошибка (регистратура — 403, нет сети) — просто нет ссылок.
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
