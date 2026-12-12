import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

export type ClinicBank = Schemas['AcquiringServiceBankView']

/**
 * Банк клиники для оплаты по QR (V443): подключён ли банк с API (QR создаёт банк и сам сообщает об оплате) и отметила
 * ли клиника «У нас MKassa» (быстрые кнопки MKassa в оплате, сверка с выпиской в «Кассе»). Ключей в ответе нет.
 * Общий запрос для карточек приёма, «Интеграций» и «Кассы» — раз в 5 минут.
 */
export function useClinicBank(enabled = true) {
  return useQuery({
    queryKey: ['clinic-bank'],
    queryFn: () => unwrap(api.GET('/api/clinic/bank')),
    staleTime: 5 * 60_000,
    enabled,
  })
}
