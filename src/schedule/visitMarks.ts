import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { planKind, type PlanKind } from '../medical/planKinds'
import type { Surface, ToothEndo, ToothState } from '../medical/toothStates'

type Appointment = Schemas['AppointmentView']
type VisitTooth = Schemas['VisitToothView']

/** Что делают на приёме — в порядке частоты; «Здоров» не нужен: здоровый зуб не отмечают. */
export const VISIT_STATES: ToothState[] = ['TREATING', 'FILLING', 'CROWN', 'MISSING', 'IMPLANT', 'CARIES']

/**
 * Зубы этого приёма и их запись — общее для строки в карточке приёма ({@link VisitTeeth}) и медкарты, открытой из приёма
 * (2026-12-12): правка идёт через адреса приёма — сервер в одной транзакции пишет и карту пациента, и отметку за приёмом
 * («История по визитам», выписка). Обычные адреса карты (/patients/…/teeth) отметку приёма не пишут.
 */
export function useVisitMarks(a: Appointment | undefined) {
  const client = useQueryClient()
  const id = a?.id ?? 0
  const patientId = a?.patient.id
  const teeth = useQuery({
    queryKey: ['visit-teeth', id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id } } })),
    enabled: a != null,
    retry: false,
  })
  /** Ответ сервера — свежие зубы приёма; карта зубов и история пациента изменились там же — перечитать, где открыты. */
  const store = (fresh: VisitTooth[]) => {
    client.setQueryData(['visit-teeth', id], fresh)
    void client.invalidateQueries({ queryKey: ['teeth', patientId] })
    void client.invalidateQueries({ queryKey: ['teeth-history', patientId] })
  }
  const many = useMutation<VisitTooth[], ApiError, { numbers: number[]; state: ToothState; surfaces: Surface[]; endo?: ToothEndo }>({
    mutationFn: ({ numbers, state, surfaces, endo }) => unwrap(api.POST('/api/appointments/{id}/teeth/batch', {
      params: { path: { id } }, body: { numbers, state, surfaces, endo },
    })),
    onSuccess: store,
  })
  // «убрать» — отметили не тот зуб: на карте вернётся, как было до приёма (если её с тех пор не меняли)
  const unmark = useMutation<VisitTooth[], ApiError, number>({
    mutationFn: (number) => unwrap(api.DELETE('/api/appointments/{id}/teeth/{number}', { params: { path: { id, number } } })),
    onSuccess: store,
  })
  return { teeth, many, unmark, store }
}

/**
 * Работы по зубу из услуг приёма («Удаление зуба · 18», 2026-12-17): зуб ещё не отмечен в приёме — в «Зуб крупно» есть
 * «Как будем лечить» и «Почему удаляют этот зуб», а не только здоровый зуб с карты. «Другое лечение» не берём.
 */
export function visitWork(a: Pick<Appointment, 'services'> | undefined, n: number): PlanKind[] {
  const out: PlanKind[] = []
  for (const line of a?.services ?? []) {
    if (!line.teeth.includes(n)) continue
    const kind = planKind({ title: line.name })
    if (kind !== 'OTHER' && !out.includes(kind)) out.push(kind)
  }
  return out
}

/** План по зубу и работы приёма — без повторов (план первым). */
export function withVisitWork(plan: readonly PlanKind[] | undefined, visit: readonly PlanKind[]): PlanKind[] | undefined {
  const out = [...(plan ?? [])]
  for (const k of visit) if (!out.includes(k)) out.push(k)
  return out.length ? out : undefined
}
