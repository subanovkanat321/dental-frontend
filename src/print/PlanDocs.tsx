import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useMe } from '../api/me'
import { contactPhone } from '../lib/guardian'
import { isAssistant } from '../lib/roles'
import { usePlanSheet } from '../plan/usePlanSheet'
import { canPrint } from './paper'
import { DocActions } from './SendToPatient'
import { PlanOffer } from './PlanOffer'
import { planVersion, sheetQuery, usePlanOptions } from './planOptions'
import { PlanPaper, PlanPrint } from './PlanPaper'
import { planImage } from './planImage'

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']
type Variant = Schemas['PlanVariantsVariantView']

/**
 * Документы под планом лечения. Врач и админ (2026-12-10, владелец: «везде разные кнопки») — статус отправленного плана,
 * ОДНА кнопка «📤 Отправить план пациенту» (PlanOffer → PlanSendSheet: куда и как — ссылкой с «Согласен», картинкой листа
 * или PDF) и «🖨 Распечатать». Прежние «📷 Отправить листом», «📄 Лист» и отдельные PDF-кнопки — внутри этого окна.
 * В Telegram (Mini App) печати нет — «📄 Лист», только когда отправлять нечего (лист посмотреть).
 * Ассистенту денег не показываем: у него прежние «🔍 Просмотр» и «📤 Отправить» — план без цен.
 */
export function PlanDocs({ patient, steps, variants, sendable = true }: {
  patient: Patient
  steps: Step[]
  /** Несколько вариантов, пациент ещё не выбрал (V254) — на листе все варианты с итогами */
  variants?: Variant[]
  /** false — только печать и статус: в карточке приёма план уходит общим блоком «Отправить пациенту» */
  sendable?: boolean
}) {
  const me = useMe().data
  const [printing, setPrinting] = useState(false)
  if (!me || !steps.length) return null
  if (isAssistant(me)) return <PlainPlanDocs patient={patient} steps={steps} variants={variants} sendable={sendable} />
  const sends = sendable
  const print = canPrint()
    ? <button type="button" className="btn" onClick={() => setPrinting(true)} aria-label="Печать: план лечения">🖨 Распечатать</button>
    : !sends ? <button type="button" className="btn" onClick={() => setPrinting(true)} aria-label="Лист: план лечения">📄 План лечения листом</button> : null
  return (
    <>
      <PlanOffer patient={patient} steps={steps} variants={variants} sendable={sends} print={print} />
      {printing && <PlanPrint patient={patient} steps={steps} variants={variants} onClose={() => setPrinting(false)} />}
    </>
  )
}

function PlainPlanDocs({ patient, steps, variants, sendable }: { patient: Patient; steps: Step[]; variants?: Variant[]; sendable: boolean }) {
  const patientId = patient.id
  const [printing, setPrinting] = useState(false)
  // Текст для WhatsApp — заранее: окно WhatsApp браузер откроет только сразу по нажатию
  const version = steps.map((s) => [s.id, s.tooth, s.title, s.priceSom, s.doneAt].join(':')).join('|')
  const message = useQuery({
    queryKey: ['plan-message', patientId, version],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/message', { params: { path: { patientId } } })),
    enabled: steps.length > 0,
    retry: false,
  })
  // Лист — тоже заранее: «📷 Отправить листом» рисует то, что уже на экране
  const [options] = usePlanOptions(steps, variants)
  const data = usePlanSheet(patientId, planVersion(steps, variants), sheetQuery(options), steps.length > 0)
  if (!steps.length) return null
  return (
    <>
      <DocActions label="план лечения" phone={contactPhone(patient)} message={message.data}
        send={sendable ? () => unwrap(api.POST('/api/patients/{patientId}/plan/send', { params: { path: { patientId } } })) : undefined}
        paper={{
          render: () => <PlanPaper patient={patient} steps={steps} variants={variants} data={data} options={options} />,
          image: data.ready ? planImage(patientId, { view: sheetQuery(options).view }) : undefined,
        }}
        onPrint={() => setPrinting(true)} />
      {printing && <PlanPrint patient={patient} steps={steps} variants={variants} onClose={() => setPrinting(false)} />}
    </>
  )
}
