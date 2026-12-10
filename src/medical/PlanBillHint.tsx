import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { isAssistant, seesMoneyOf } from '../lib/roles'
import { somText, timeOf } from '../lib/time'

type Me = Schemas['BookingViewsMe']

/**
 * Под этапом, который только что отметили сделанным галочкой (2026-12-10, просьба врача «сразу включать стоимость»): сервер
 * уже положил цену этапа в счёт сегодняшнего приёма (doneAppointmentId) — «✓ Добавлено в счёт приёма 14:00 · К оплате:
 * 3 500 сом» и «Принять оплату»: открывает карточку того же приёма сразу на оплате (оплата одна — блок карточки приёма).
 * Кто оплату не принимает (ассистент, врач без денег чужого приёма — сервер сумм не отдаёт) — «передано на кассу». План
 * открыт внутри карточки этого же приёма (here) — оплата ниже в ней же, кнопка не нужна.
 *
 * @param appointmentId приём, в счёт которого ушёл этап; null — сегодня приёма нет (или он оплачен): в счёт не добавлено
 */
export function PlanBillHint({ appointmentId, me, here, onPay }: {
  appointmentId: number | null; me?: Me; here?: boolean; onPay: (appointmentId: number) => void
}) {
  const visit = useQuery({
    queryKey: ['appointment', appointmentId],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}', { params: { path: { id: appointmentId! } } })),
    enabled: appointmentId != null,
  })
  if (appointmentId == null) {
    return <p className="hint small plan-bill" role="status">Нет приёма сегодня — в счёт не добавлено</p>
  }
  const a = visit.data
  if (!a) return <p className="hint small plan-bill" role="status">✓ Добавлено в счёт приёма</p>
  const money = me != null && seesMoneyOf(me, a.doctorId) && a.servicesTotalSom != null
  const canPay = money && !isAssistant(me!) && a.paidSom == null
  return (
    <div className="plan-bill" role="status">
      <span className="tone-ok">✓ Добавлено в счёт {here ? 'этого приёма' : `приёма ${a.startAt ? timeOf(a.startAt) : ''}`.trim()}</span>
      {money && <span className="num bill-sep">К оплате: <b>{somText(a.servicesTotalSom ?? 0)}</b></span>}
      {here ? (money && <span className="hint"> — оплата ниже, в этой карточке</span>)
        : canPay ? <button type="button" className="btn small" onClick={() => onPay(a.id)}>Принять оплату</button>
          : <span className="hint bill-sep">передано на кассу</span>}
    </div>
  )
}
