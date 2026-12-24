import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { serviceEmoji } from '../lib/serviceEmoji'
import { shortDate } from '../lib/time'
import { offerText } from './continueText'
import { useAppointmentAction } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']

/**
 * «🔁 Продолжение» (V551): пациент пришёл долечить начатое (каналы в два-три визита), а услуги в приёме нет — врач боялся,
 * что цена посчитается второй раз. Одно нажатие: услуга и зубы прошлого визита, цена 0; в аналитике второй раз не считается.
 * Что предложить, решает сервер (лечение этого пациента за полгода, без осмотров, чистки и снимков); нечего — блока нет.
 */
export function ContinueService({ appointment: a }: { appointment: Appointment }) {
  const action = useAppointmentAction(a)
  const offers = useQuery({
    queryKey: ['continuations', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/continuations', { params: { path: { id: a.id } } })),
    enabled: a.patient.id != null,
    retry: false,
  })
  if (!offers.data?.length) return null
  return (
    <div className="continue-service" role="group" aria-label="Продолжение лечения">
      <span className="hint small">Пришёл долечить начатое?</span>
      {offers.data.map((o) => (
        <button key={o.lineId} type="button" className="btn continue-service-btn" disabled={action.isPending}
          onClick={() => action.mutate({ kind: 'continueLine', body: { lineId: o.lineId } })}>
          <span><span aria-hidden="true">🔁 </span>Продолжение: <span aria-hidden="true">{serviceEmoji(o.name)} </span>{offerText(o)}</span>
          <span className="hint small">начали {shortDate(o.startedAt)} · цена 0 сом</span>
        </button>
      ))}
      {action.error && <p className="error" role="alert">{action.error.fieldErrors.lineId ?? action.error.message}</p>}
    </div>
  )
}
