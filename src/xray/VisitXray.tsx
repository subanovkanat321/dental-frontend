import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { dateOf, todayIn } from '../lib/time'
import { usePatientXrays } from './api'
import { XrayPrompt } from './XrayPrompt'
import './xray.css'

/**
 * Приём: снимок есть в услугах, а в журнале рентгена за этот день — нет: одна строка «Записать». Файл загрузят потом — его
 * предложат привязать к этой записи, второй не будет. Регистратуре журнал не виден (403) — строки нет.
 */
export function VisitXray({ appointment: a }: { appointment: Schemas['AppointmentView'] }) {
  const [open, setOpen] = useState(false)
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), staleTime: 10 * 60_000 })
  const lines = (a.services ?? []).filter((l) => services.data?.some((s) => s.id === l.serviceTypeId && s.group === 'XRAY'))
  const patientId = a.patient.id
  const log = usePatientXrays(patientId ?? 0, patientId != null && lines.length > 0)
  if (patientId == null || !lines.length || !log.data) return null
  const day = a.startAt ? dateOf(a.startAt) : todayIn()
  if (open) {
    const teeth = [...new Set(lines.flatMap((l) => l.teeth ?? []))]
    return (
      <XrayPrompt patientId={patientId} takenOn={day} caption={teeth.length ? `${teeth.length > 1 ? 'зубы' : 'зуб'} ${teeth.join(', ')}` : ''}
        shots={lines.reduce((sum, l) => sum + (l.qty ?? 1), 0)} onSkip={() => setOpen(false)} />
    )
  }
  if (log.data.exams.some((e) => e.doneOn === day && !e.outside)) return null
  return <p className="hint xray-visit">Снимок есть в услугах, в журнале рентгена — нет · <button type="button" className="link" onClick={() => setOpen(true)}>Записать</button></p>
}
