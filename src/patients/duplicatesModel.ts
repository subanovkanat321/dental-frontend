import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

/** Почему похожи — серой строкой. */
export function reasonText(reason: Schemas['PatientDuplicatesMatch']['reason']): string {
  // NAME — одна из карточек без номера (V274: записали по имени, потом пациент записался сам)
  // SITE — тот же номер, имя другое, одну карточку завела заявка с сайта (V295): имя могли написать иначе
  return reason === 'PHONE' ? 'тот же номер, похожее имя' : reason === 'NAME' ? 'то же имя, у одной карточки нет номера'
    : reason === 'SITE' ? 'тот же номер, записался с сайта под другим именем' : 'то же имя и дата рождения'
}

/** Похожие карточки пациента — для шапки карточки и окна объединения. */
export function useDuplicates(patientId: number, enabled = true) {
  return useQuery({
    queryKey: ['duplicates', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/duplicates', { params: { path: { patientId } } })),
    enabled,
    retry: false,
  })
}

/** Пары похожих карточек клиники — только руководителю (сервер другим ответит 403). */
export function useDuplicatePairs(enabled: boolean) {
  return useQuery({
    queryKey: ['duplicates', 'all'],
    queryFn: () => unwrap(api.GET('/api/patients/duplicates')),
    enabled,
    retry: false,
  })
}

/** Пары «Это разные люди» — список «Отмечены как разные люди» с «Вернуть» (только руководителю). */
export function useDismissedPairs(enabled: boolean) {
  return useQuery({
    queryKey: ['duplicates', 'dismissed'],
    queryFn: () => unwrap(api.GET('/api/patients/not-duplicates')),
    enabled,
    retry: false,
  })
}
