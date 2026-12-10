import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { shortDate, somText } from '../lib/time'
import { PlanSendSheet } from './PlanSend'

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']
type Offer = Schemas['PlanOffersOfferView']
type Variant = Schemas['PlanVariantsVariantView']

/** «Отправлен 3 ноя 2026 · согласован 4 ноя 2026» — статус последнего отправленного плана. */
function offerStatus(o: Offer): string {
  const parts = [`Отправлен ${o.sentAt ? shortDate(o.sentAt) : ''}${o.channel === 'WHATSAPP' ? ' в WhatsApp' : ' в Telegram'}`]
  if (o.agreedAt) parts.push(`согласован ${shortDate(o.agreedAt)}${o.chosenVariant ? ` · ${o.chosenVariant}` : ''}`)
  else if (o.variants) parts.push(`вариантов: ${o.variants}`)
  else if (o.questionAt) parts.push(`просит перезвонить (${shortDate(o.questionAt)})`)
  else if (!o.active) parts.push('не согласован, цены истекли')
  else parts.push('ждём ответа')
  if (o.totalSom) parts.push(somText(o.totalSom))
  return parts.join(' · ')
}

/**
 * Под планом лечения: статус последнего отправленного плана («Отправлен … в Telegram · согласован …») и ОДНА кнопка
 * «📤 Отправить план пациенту» (2026-12-10, владелец: «везде разные кнопки, непонятно, какая как отправляет»). Она открывает
 * одно окно (PlanSendSheet): куда — Telegram или WhatsApp, как — ссылкой с «Согласен» (V140), картинкой листа или PDF.
 *
 * @param print «🖨 Распечатать» рядом — печать остаётся под рукой
 */
export function PlanOffer({ patient, steps, variants, sendable = true, print }: {
  patient: Patient
  steps: Step[]
  /** Несколько вариантов, пациент ещё не выбрал (V254): уйдут все, пациент выберет */
  variants?: Variant[]
  /** false — только статус последнего отправленного: в карточке приёма план уходит блоком «Отправить пациенту» */
  sendable?: boolean
  print?: ReactNode
}) {
  const patientId = patient.id
  const offers = useQuery({
    queryKey: ['plan-offers', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/offers', { params: { path: { patientId } } })),
  })
  const [open, setOpen] = useState(false)
  const last = offers.data?.[0]
  return (
    <div className="plan-offer">
      {last && <p className={last.agreedAt ? 'tone-ok small' : 'hint small'} aria-label="Статус плана">{offerStatus(last)}</p>}
      {(sendable || print) && (
        <div className="actions">
          {sendable && <button type="button" className="btn primary" onClick={() => setOpen(true)}>📤 Отправить план пациенту</button>}
          {print}
        </div>
      )}
      {open && <PlanSendSheet patient={patient} steps={steps} variants={variants} onClose={() => setOpen(false)} />}
    </div>
  )
}
