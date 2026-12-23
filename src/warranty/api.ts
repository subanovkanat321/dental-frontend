import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

export type Warranty = Schemas['WarrantyView']
export type WarrantyClaim = Schemas['WarrantyViewClaim']

/** Все запросы «Гарантий» — под одним ключом: записали обращение или аннулировали — обновились карточка пациента, приём и зуб. */
export const WARRANTY = ['warranty'] as const

/**
 * Гарантии пациента: действующие, истёкшие и аннулированные, свежие работы первыми. Сами гарантии выдаёт сервер, когда
 * приём с услугой со сроком отметили «Состоялся». Кому карточка пациента закрыта (ассистент не своего врача), сервер
 * ответит 403 — тогда блока и подсказок просто нет.
 */
export function useWarranties(patientId: number | null | undefined, enabled = true) {
  return useQuery<Warranty[], ApiError>({
    queryKey: [...WARRANTY, patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/warranties', { params: { path: { patientId: patientId! } } })),
    enabled: enabled && patientId != null,
    staleTime: 30_000,
  })
}

export type ClaimDraft = { claimedOn?: string; note?: string; appointmentId?: number }

/** Действия с гарантией: «обратился по гарантии», удалить обращение, аннулировать с причиной, вернуть. Права — на сервере. */
export function useWarrantyActions(patientId: number) {
  const client = useQueryClient()
  const done = () => { void client.invalidateQueries({ queryKey: WARRANTY }) }
  const claim = useMutation<Warranty, ApiError, { id: number; body: ClaimDraft }>({
    mutationFn: ({ id, body }) => unwrap(api.POST('/api/patients/{patientId}/warranties/{warrantyId}/claims',
      { params: { path: { patientId, warrantyId: id } }, body })),
    onSuccess: done,
  })
  const removeClaim = useMutation<Warranty, ApiError, { id: number; claimId: number }>({
    mutationFn: ({ id, claimId }) => unwrap(api.DELETE('/api/patients/{patientId}/warranties/{warrantyId}/claims/{claimId}',
      { params: { path: { patientId, warrantyId: id, claimId } } })),
    onSuccess: done,
  })
  const annul = useMutation<Warranty, ApiError, { id: number; reason: string }>({
    mutationFn: ({ id, reason }) => unwrap(api.POST('/api/patients/{patientId}/warranties/{warrantyId}/void',
      { params: { path: { patientId, warrantyId: id } }, body: { reason } })),
    onSuccess: done,
  })
  const restore = useMutation<Warranty, ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/patients/{patientId}/warranties/{warrantyId}/restore', { params: { path: { patientId, warrantyId: id } } })),
    onSuccess: done,
  })
  return { claim, removeClaim, annul, restore }
}
