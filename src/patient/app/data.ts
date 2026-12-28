import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../../api/client'
import { haptic } from '../../lib/telegram'
import type { Ctx, Screen } from './model'

/**
 * Данные, общие для разделов: визиты и осмотры семьи во всех клиниках («Моя улыбка»), планы лечения, оплаты и документы. Кэш
 * один — «Главная», «Приёмы» и «Семья» показывают одно и то же и не спрашивают сервер дважды.
 */
export const useSmile = () => useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
export const usePlans = () => useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
export const usePapers = () => useQuery({ queryKey: ['patient-documents'], queryFn: () => unwrap(api.GET('/api/patient/documents')) })
export const useBonuses = () => useQuery({ queryKey: ['patient-bonuses'], queryFn: () => unwrap(api.GET('/api/patient/bonuses')) })

/**
 * Запись и приёмы живут в выбранной клинике: действие в другой — сначала выбрать её на сервере, потом открыть экран. Пациенту об
 * этом думать не нужно: он нажал «Записаться» у своей второй клиники — и записывается в неё.
 */
export function useInClinic(ctx: Ctx) {
  const client = useQueryClient()
  return useMutation<void, ApiError, { clinicId?: number; here: boolean; to: Screen }>({
    mutationFn: async ({ clinicId, here, to }) => {
      if (!here && clinicId != null) {
        await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } }))
        await Promise.all([client.invalidateQueries({ queryKey: ['me'] }), client.invalidateQueries({ queryKey: ['patient-smile'] })])
      }
      ctx.go(to)
    },
    onError: () => haptic('error'),
  })
}
