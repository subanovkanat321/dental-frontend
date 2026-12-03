import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { useDebounced } from '../lib/useDebounced'

/**
 * Поиск пациента клиники по имени или номеру (сервер, POST /api/patients/search) — одно место для всех полей «Найти
 * пациента»: запись, задачи, лист ожидания, семья, «Пригласил», расход кассы, объединение карточек. Пауза 300 мс — не на
 * каждую букву; спрашиваем от 2 символов. Ключ один на всех: одинаковый запрос из разных окон берётся из кэша.
 * @param enabled false — поиск сейчас не нужен (пациента уже выбрали, форма закрыта)
 */
export function usePatientSearch(query: string, enabled = true) {
  const search = useDebounced(query.trim())
  const found = useQuery({
    queryKey: ['patients', 'search', search],
    queryFn: () => unwrap(api.POST('/api/patients/search', { body: { query: search } })),
    enabled: enabled && search.length >= 2,
  })
  return { search, found }
}
