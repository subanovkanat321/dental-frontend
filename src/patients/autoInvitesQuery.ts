import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/** Отбор «Кого позвал Tish» по итогу. */
export type Booked = 'ANY' | 'BOOKED' | 'NOT_BOOKED'

/** Под «comebacks»: приглашение или «Не звать» сбрасывают и этот список. */
export const autoInvitesKey = (booked: Booked, limit: number) => ['comebacks', 'auto', booked, limit]

/** Числа для строки «Tish позвал сам» в «Позвать снова» — без списка (limit=0). */
export function useAutoInvites() {
  return useQuery({
    queryKey: autoInvitesKey('ANY', 0),
    queryFn: () => unwrap(api.GET('/api/comebacks/auto', { params: { query: { limit: 0 } } })),
  })
}
