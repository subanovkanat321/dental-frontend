import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

type Account = Schemas['CashbackAccount']

/** Бонусы пациента в клинике (V288): остаток, проценты и журнал. Нет прав или выключено — блока нет. */
export function useCashback(patientId: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['cashback', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/cashback', { params: { path: { patientId: patientId! } } })),
    enabled: enabled && patientId != null,
    retry: false,
    // Оплату сохранили — остаток уже другой: при каждом открытии формы — заново
    staleTime: 0,
  })
}

/** Сколько можно списать: не больше остатка и M % цены (целые сомы вниз, как сервер). */
export function bonusMax(account: Account, price: number | null, spentHere: number): number {
  if (!price || price < 1) return 0
  return Math.min(account.balanceSom + spentHere, Math.floor((price * account.spendPercent) / 100))
}

