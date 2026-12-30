import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { DateInput } from '../layout/DateInput'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { Loading } from '../layout/Loading'
import { ask } from '../lib/confirm'
import { parseTeeth } from '../lib/planSteps'
import { todayIn } from '../lib/time'
import { dayText, isVerified, PROTOCOL_DISCLAIMER } from './protocols'
import './protocol.css'

type View = Schemas['TreatmentProtocolsView']
type Step = Schemas['TreatmentStepView']
type Check = Schemas['TreatmentProtocolsCheck']

function checkText(who: string, c: Check): string {
  return `${who}: ${c.doctorName}, ${dayText(c.checkedOn)}${c.due ? ' — больше года назад, пора перепроверить' : ''}`
}

/**
 * Выжимка протокола: разделы, источник, отметки «проверено врачом» (Tish и клиники) и подпись. Общая для клиники и
 * проверки в «Платформе» (platform — тексты для владельца платформы).
 */
export function ProtocolBody({ view, platform = false }: { view: View; platform?: boolean }) {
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
      {view.check && <p className={view.check.due ? 'small tone-wait' : 'small hint'}>{checkText(platform ? 'Проверил врач' : 'Проверил врач Tish', view.check)}</p>}
      {view.clinicCheck && <p className={view.clinicCheck.due ? 'small tone-wait' : 'small hint'}>{checkText('Проверил врач клиники', view.clinicCheck)}</p>}
      {!isVerified(view) && (
        <p className="small tone-wait strong">
          {platform ? 'Проверено врачом: нет — клиники видят его с пометкой «не проверен»'
            : 'Не проверен врачом. Сверьте с источником по номерам пунктов — если всё верно, отметьте ниже.'}
        </p>
      )}
      <p className="protocol-disclaimer small" role="note">{PROTOCOL_DISCLAIMER}</p>
    </div>
  )
}

/**
 * «📋 Протокол» у диагноза в заметке приёма и в «Настройках → Протоколы лечения»: лист с выжимкой. Непроверенный —
 * «✓ Проверено нашим врачом» (отметка только для своей клиники); проверенный — «Сделать планом» (только у пациента):
 * этапы протокола в план лечения тем же механизмом, что «📄 Из шаблона» (сервер подбирает услуги из прайса). Зуб — из
 * чипа диагноза.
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
  const done = (saved: View) => {
    client.setQueryData(['protocol', id], saved)
    void client.invalidateQueries({ queryKey: ['protocols'] })
  }
  const [doctorName, setDoctorName] = useState('')
  const [checkedOn, setCheckedOn] = useState(() => todayIn())
  const check = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/protocols/{id}/check', { params: { path: { id } }, body: { doctorName, checkedOn } })),
    onSuccess: done,
  })
  const uncheck = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/protocols/{id}/check', { params: { path: { id } } })),
    onSuccess: done,
  })
  const markErr = check.error ?? uncheck.error
  const v = view.data
  const title = v ? `📋 ${v.title}` : '📋 Протокол'
  const missingTeeth = !!v?.usesTeeth && numbers.length === 0
  return (
    <Sheet label={v ? `Протокол: ${v.title}` : 'Протокол'} title={title} onClose={onClose} wide>
      {view.isPending ? <Loading /> : view.error ? <p className="error" role="alert">Протокол не открылся: {view.error.message}</p> : v && (
        <>
          {v.reviewNote && <p className="notice tone-wait"><span className="notice-ico" aria-hidden="true">!</span><span>{v.reviewNote}</span></p>}
          <ProtocolBody view={v} />
          {v.clinicCheck ? (
            <div className="protocol-check">
              <button type="button" className="btn" disabled={uncheck.isPending}
                onClick={async () => { if (await ask('Снять отметку клиники? «Сделать планом» пропадёт, если протокол не проверен Tish.')) uncheck.mutate() }}>
                Снять отметку клиники
              </button>
            </div>
          ) : !v.check && (
            <form className="protocol-check" aria-label="Проверено нашим врачом" onSubmit={(e) => { e.preventDefault(); check.mutate() }}>
              <p className="small">Врач клиники сверил каждый пункт с источником — отметка только для вашей клиники:</p>
              <label className="field"><span>Кто проверил (ФИО врача)</span>
                <input value={doctorName} maxLength={120} placeholder="Фамилия И. О." autoComplete="off"
                  onChange={(e) => { check.reset(); setDoctorName(e.target.value) }} /></label>
              {check.error?.fieldErrors.doctorName && <p className="error small">{check.error.fieldErrors.doctorName}</p>}
              <label className="field"><span>Дата проверки</span>
                <DateInput value={checkedOn} max={todayIn()} onChange={(e) => { check.reset(); setCheckedOn(e.target.value) }} /></label>
              {check.error?.fieldErrors.checkedOn && <p className="error small">{check.error.fieldErrors.checkedOn}</p>}
              <button type="submit" className="btn primary" disabled={check.isPending || doctorName.trim().length < 3}>✓ Проверено нашим врачом</button>
            </form>
          )}
          {markErr && !Object.keys(markErr.fieldErrors).length && <p className="error small" role="alert">{markErr.message}</p>}
          {v.plan.length > 0 && patientId != null && !isVerified(v) && (
            <p className="hint small">«Сделать планом» — после проверки врачом.</p>
          )}
          {v.plan.length > 0 && patientId != null && isVerified(v) && (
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
