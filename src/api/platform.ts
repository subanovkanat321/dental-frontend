import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from './client'

/** Кто отвечает за платформу и как с ней связаться — для «Техподдержки», «Оплаты» и «Конфиденциальности». */
export function usePlatformInfo() {
  return useQuery({ queryKey: ['platform-info'], queryFn: () => unwrap(api.GET('/api/platform-info')), staleTime: 30 * 60_000 })
}

/** То же для пациента: его вход ходит только в `/api/patient/…`, на `/api/platform-info` ему 403. */
export function usePatientPlatformInfo() {
  return useQuery({ queryKey: ['patient-platform-info'], queryFn: () => unwrap(api.GET('/api/patient/platform-info')), staleTime: 30 * 60_000 })
}
