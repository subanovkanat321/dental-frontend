import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { usePopularServices } from '../clinic/serviceOptions'
import { serviceEmoji } from '../lib/serviceEmoji'
import { somText } from '../lib/time'
import { useAskPlanDone, usePlan } from './planDoneStore'
import { guessServices } from './serviceGuess'
import { useAppointmentAction } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']
type Service = Schemas['ServiceTypeView']

/**
 * «Альтрон: похоже, вы сделали» (2026-12-30): зуб на приёме отметили, а услугу не выбрали — подходящие услуги прайса
 * кнопками, одно нажатие вписывает услугу с зубом. Сам ничего не сохраняет. Правила — {@link guessServices}.
 */
export function ServiceGuess({ appointment: a, services, prices }: { appointment: Appointment; services: Service[]; prices: boolean }) {
  const action = useAppointmentAction(a)
  const patientId = a.patient.id
  const asking = useAskPlanDone(a.id)
  const teeth = useQuery({
    queryKey: ['visit-teeth', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const card = useQuery({
    queryKey: ['patient-card', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/by-patient/{patientId}', { params: { path: { patientId } } })),
    enabled: patientId != null,
    retry: false,
  })
  const plan = usePlan(a, true)
  const popular = usePopularServices()
  // План ещё грузится — ждём: этап плана на этом зубе точнее любой догадки
  if (!teeth.data || plan.isPending) return null
  const steps = (plan.data ?? []).filter((s) => !s.doneAt)
  // Сразу после «состоялся» про этот зуб спрашивает «Альтрон: дописать за вас?» — дважды одно и то же не предлагаем
  if (asking && steps.some((s) => teeth.data.some((t) => t.number === s.tooth))) return null
  const last = (card.data?.past ?? []).filter((v) => v.id !== a.id && v.status === 'DONE' && v.doctorId === a.doctorId && v.startAt < a.startAt)
    .reduce<Appointment | null>((x, v) => (!x || v.startAt > x.startAt ? v : x), null)
  const guesses = guessServices({ lines: a.services ?? [], teeth: teeth.data, services, popular, steps, last })
  if (guesses.length === 0) return null
  return (
    <div className="service-guess" role="group" aria-label="Альтрон подсказывает услугу">
      <span className="service-guess-title"><b>Альтрон:</b> {guesses.some((g) => g.from === 'last') ? 'как в прошлый раз?' : 'похоже, вы сделали'}</span>
      <div className="service-guess-list">
        {guesses.map(({ service: s, teeth: numbers, qty }) => (
          <button key={s.id} type="button" className="btn service-guess-btn" disabled={action.isPending}
            aria-label={`Вписать: ${s.name}${numbers.length ? `, ${numbers.length > 1 ? 'зубы' : 'зуб'} ${numbers.join(', ')}` : ''}`}
            onClick={() => action.mutate({ kind: 'addLine', body: { serviceTypeId: s.id, teeth: numbers, qty } })}>
            <span><span aria-hidden="true">{serviceEmoji(s.name)} </span>{s.name}</span>
            <span className="hint small">{[numbers.join(', '), qty > 1 ? `× ${qty}` : '', prices && s.priceSom != null ? somText(s.priceSom * qty) : ''].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
      </div>
      {action.error && <p className="error" role="alert">{action.error.fieldErrors.teeth ?? action.error.fieldErrors.serviceTypeId ?? action.error.message}</p>}
    </div>
  )
}
