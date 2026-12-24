import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'

/** Дни, когда клиники заходили в Tish (V548): один запрос на список и карточку. */
export function useClinicDays() {
  return useQuery({ queryKey: ['platform-clinic-days'], queryFn: () => unwrap(api.GET('/api/platform/clinics/activity')) })
}
