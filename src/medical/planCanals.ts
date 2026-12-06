import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { planCanalsDefault } from './canals'

/** Каналов на зуб: номер зуба → 1–6. Нет зуба — по умолчанию ({@link usePlanCanals}). */
export type CanalsByTooth = Record<number, number>

/**
 * Число каналов по умолчанию для зубов плана: по карте зуба (тот же кэш ['teeth', id], что у формулы плана), иначе по FDI.
 * Возвращает функцию «сколько у зуба сейчас»: выбранное врачом или по умолчанию.
 */
export function usePlanCanals(patientId: number, chosen: CanalsByTooth): (tooth: number) => number {
  const teeth = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId } } })),
    retry: false,
  })
  return (tooth) => chosen[tooth] ?? planCanalsDefault(tooth, teeth.data?.find((t) => t.number === tooth)?.canals)
}
