import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { Loading } from '../layout/Loading'
import { parseTeeth } from '../lib/planSteps'
import { dayText, PROTOCOL_DISCLAIMER } from './protocols'
import './protocol.css'

type View = Schemas['TreatmentProtocolsView']
type Step = Schemas['TreatmentStepView']

/** Выжимка протокола: разделы, источник, «проверено врачом» и подпись. Общая для клиники и проверки в «Платформе». */
export function ProtocolBody({ view }: { view: View }) {
  return (
    <div className="protocol">
      <p className="protocol-codes hint small">МКБ-10: {view.codes.join(', ')}</p>
      {view.sections.map((s) => (
        <section key={s.kind} className="protocol-section" aria-label={s.title}>
          <h4>{s.title}</h4>
          <ol className={s.kind === 'TREATMENT' ? 'protocol-items staged' : 'protocol-items'}>
            {s.items.map((i, n) => (
              <li key={n}>
                {i.stage != null && <span className="protocol-stage">Этап {i.stage}</span>}
                <span>{i.text}</span> <span className="protocol-ref hint small">п. {i.ref}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="protocol-source small">
        Источник: <a href={view.source.url} target="_blank" rel="noreferrer noopener">{view.source.title}</a>
        {' '}· {view.source.publisher}, {view.source.year}
      </p>
      <p className={view.check ? (view.check.due ? 'small tone-wait' : 'small hint') : 'small tone-wait strong'}>
        {view.check
          ? `Проверил врач: ${view.check.doctorName}, ${dayText(view.check.checkedOn)}${view.check.due ? ' — больше года назад, пора перепроверить' : ''}`
          : 'Проверено врачом: нет — клиники этот протокол не видят'}
      </p>
      <p className="protocol-disclaimer small" role="note">{PROTOCOL_DISCLAIMER}</p>
    </div>
  )
}

/**
 * «📋 Протокол» у диагноза в заметке приёма: лист с выжимкой и «Сделать планом» — этапы протокола в план лечения
 * пациента тем же механизмом, что «📄 Из шаблона» (сервер подбирает услуги из прайса). Зуб — из чипа диагноза.
 */
export function ProtocolSheet({ id, patientId, tooth, onClose }: { id: string; patientId?: number | null; tooth?: number; onClose: () => void }) {
  const client = useQueryClient()
  const view = useQuery({ queryKey: ['protocol', id], queryFn: () => unwrap(api.GET('/api/protocols/{id}', { params: { path: { id } } })), retry: false })
  const [teeth, setTeeth] = useState(tooth != null ? String(tooth) : '')
  const numbers = parseTeeth(teeth)
  const apply = useMutation<Step[], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/plan/protocols/{id}', {
      params: { path: { patientId: patientId!, id } },
      body: { teeth: numbers },
    })),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['plan', patientId] }) },
  })
  const v = view.data
  const title = v ? `📋 ${v.title}` : '📋 Протокол'
  const missingTeeth = !!v?.usesTeeth && numbers.length === 0
  return (
    <Sheet label={v ? `Протокол: ${v.title}` : 'Протокол'} title={title} onClose={onClose} wide>
      {view.isPending ? <Loading /> : view.error ? <p className="error" role="alert">Протокол не открылся: {view.error.message}</p> : v && (
        <>
          <ProtocolBody view={v} />
          {v.plan.length > 0 && patientId != null && (
            <form className="protocol-plan" aria-label="Сделать планом" onSubmit={(e) => { e.preventDefault(); if (!missingTeeth) apply.mutate() }}>
              <p className="hint small">В план: {v.plan.map((s) => s.title).join(' → ')}</p>
              {v.usesTeeth && (
                <label className="field"><span>Зубы</span>
                  <input aria-label="Зубы для плана" inputMode="numeric" placeholder="например, 36" value={teeth}
                    onChange={(e) => { apply.reset(); setTeeth(e.target.value) }} />
                </label>
              )}
              {apply.error && <p className="error small" role="alert">{Object.values(apply.error.fieldErrors)[0] ?? apply.error.message}</p>}
              {apply.isSuccess ? (
                <p className="tone-ok small" role="status">Этапы добавлены в «План лечения» — цены и сроки поправьте там.</p>
              ) : (
                <button type="submit" className="btn primary" disabled={apply.isPending || missingTeeth}>
                  {apply.isPending ? 'Добавляем…' : 'Сделать планом'}
                </button>
              )}
            </form>
          )}
        </>
      )}
    </Sheet>
  )
}
