import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

export type DiscountRequest = Schemas['DiscountApprovalsView']

const key = (appointmentId: number) => ['discount-request', appointmentId] as const

/** Последняя заявка на скидку по приёму: руководителю — любая, остальным — своя; нет заявки — null (ответ 204). */
export function useDiscountRequest(appointmentId: number) {
  return useQuery({
    queryKey: key(appointmentId),
    queryFn: async () => (await unwrap(api.GET('/api/appointments/{id}/discount-request', { params: { path: { id: appointmentId } } }))) ?? null,
  })
}

/** «Попросить согласие» (сотрудник) и «Разрешить / Отказать» (руководитель). */
export function useDiscountRequestActions(appointmentId: number) {
  const client = useQueryClient()
  const done = () => client.invalidateQueries({ queryKey: key(appointmentId) })
  const ask = useMutation({
    mutationFn: (body: { priceSom: number; discountSom: number; comment?: string }) =>
      unwrap(api.POST('/api/appointments/{id}/discount-request', { params: { path: { id: appointmentId } }, body })),
    onSuccess: done,
  })
  const decide = useMutation({
    mutationFn: (v: { id: number; approve: boolean }) =>
      unwrap(api.POST('/api/discount-requests/{id}/decision', { params: { path: { id: v.id } }, body: { approve: v.approve } })),
    onSuccess: done,
  })
  return { ask, decide }
}

/** Разрешённая руководителем скидка, сом: 0 — нет (заявка не разрешена или уже использована). */
export function approvedSomOf(r: DiscountRequest | null | undefined): number {
  return r?.mine && r.status === 'APPROVED' ? r.discountSom : 0
}
