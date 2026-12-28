import { useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { useInClinic } from './data'
import type { Ctx } from './model'

/**
 * «Записаться на следующий шаг» плана: запись — в клинике плана (выбрана другая — сначала переключаем), с услугой и врачом
 * этапа; чего-то нет в записи клиники — мастер просто спросит это сам.
 */
export function useBookNext(ctx: Ctx) {
  const client = useQueryClient()
  const open = useInClinic(ctx)
  const start = async (plan: Schemas['PlanOffersPatientPlan']) => {
    const p = plan.progress
    if (!p) return
    const smile = await client.fetchQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) }).catch(() => null)
    const here = smile?.clinics?.find((c) => c.clinicId === p.clinicId)?.current ?? true
    open.mutate({ clinicId: p.clinicId, here, to: { name: 'book', serviceId: p.next?.serviceTypeId, doctorId: p.next?.doctorId, forName: plan.forName } })
  }
  return { start, busy: open.isPending, error: open.error }
}
