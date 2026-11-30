import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

export type Notice = Schemas['BellControllerNotificationView']
type Unread = Schemas['BellControllerUnreadView']

/** Все запросы колокольчика — под одним ключом: отметили прочитанным — обновились и список, и число. */
export const BELL = ['bell'] as const

/**
 * Сколько непрочитанных — число на колокольчике. Раз в минуту, как остальные счётчики меню (сервер отвечает 304,
 * если не изменилось: PollingEtagFilter бэкенда).
 */
export function useUnread(enabled = true) {
  return useQuery({
    queryKey: [...BELL, 'unread'],
    queryFn: () => unwrap(api.GET('/api/me/notifications/unread')),
    enabled,
    refetchInterval: 60_000,
  })
}

/** Список, новые сверху, по 30; «Показать ещё» — следующая страница (before = id последнего). Только пока открыт. */
export function useNotices(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...BELL, 'list'],
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/me/notifications', { params: { query: pageParam ? { before: pageParam } : {} } })),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.items?.at(-1)?.id : undefined),
    enabled,
  })
}

/** Отметить одно (id) или все (null) прочитанным. Сразу — в кэше, чтобы точка и число исчезли без ожидания. */
export function useMarkRead() {
  const client = useQueryClient()
  return useMutation<Unread, ApiError, number | null>({
    mutationFn: (id) => unwrap(id == null
      ? api.POST('/api/me/notifications/read-all')
      : api.POST('/api/me/notifications/{id}/read', { params: { path: { id } } })),
    onSuccess: (data) => client.setQueryData([...BELL, 'unread'], data),
    onSettled: () => client.invalidateQueries({ queryKey: BELL }),
  })
}
