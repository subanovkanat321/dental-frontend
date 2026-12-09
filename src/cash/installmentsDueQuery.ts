import { useQuery } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type Board = Schemas['InstallmentDuesBoard']

export const INSTALLMENTS_DUE_KEY = ['installments', 'due']

/**
 * «Платежи по рассрочке» с сервера: один кэш на экран «Кассы» (InstallmentsDue) и число в меню (Shell). Руководитель,
 * который видит всех врачей, и регистратура; остальным — запроса нет (enabled).
 */
export function useInstallmentsDue(enabled: boolean) {
  return useQuery<Board, ApiError>({
    queryKey: INSTALLMENTS_DUE_KEY,
    queryFn: () => unwrap(api.GET('/api/plans/installments/due')),
    enabled,
    retry: false,
    staleTime: 60_000,
  })
}
