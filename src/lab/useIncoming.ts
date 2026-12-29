import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { LAB } from './api'

/** Заказы, которые лаборатории записали на клинику сами, и просьбы «это ваша лаборатория?» (LabIncoming). */
export function useIncoming(enabled = true) {
  return useQuery({ queryKey: [...LAB, 'incoming'], queryFn: () => unwrap(api.GET('/api/labs/incoming')), enabled, staleTime: 60_000 })
}
