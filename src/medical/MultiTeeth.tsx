import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { ask } from '../lib/confirm'
import { somText } from '../lib/time'
import { planSaved } from '../lib/planStatus'
import { SurfacePicker } from './SurfaceDiagram'
import { EndoPicker } from './EndoPicker'
import { TOOTH_STATES, hasCanals, hasSurfaces, type Surface, type ToothEndo, type ToothState } from './toothStates'
import './toothChart.css'

type Step = Schemas['TreatmentStepView']

/**
 * Панель «Выбрать несколько»: одно действие сразу всем отмеченным зубам — состояние (и одни и те же
 * поверхности: «кариес О» на нескольких молярах — обычное дело) и каналы (V296: по умолчанию «Не менять» — endo
 * в запрос не идёт, у каждого зуба остаются свои; «Нет» — снять), «В план лечения» (этап на каждый зуб)
 * и «Снять выбор». Запросы — пакетные (один запрос — всё или ничего), права проверяет сервер, как у одного зуба.
 *
 * @param onApply поставить состояние всем; endo undefined — каналы не менять; панель показывает его ошибку и ожидание
 * @param patientId есть — доступно «В план лечения»
 * @param onToggle есть — у чипа выбранного зуба «✕»: убрать один зуб из выбора
 * @param addService есть — кнопка «＋ Услуга на выбранные» (карточка приёма): что показать под ней; done — закрыть
 * @param prosthesis есть — кнопка «🦷 Протез на имплантах» (медкарта, V442): форма протеза на дугу; done — закрыть
 */
export function MultiToothPanel({ numbers, states, onApply, applying, error, patientId, onClear, onToggle, addService, prosthesis }: {
  numbers: number[]
  states: ToothState[]
  onApply: (state: ToothState, surfaces: Surface[], endo?: ToothEndo) => void
  applying: boolean
  error: ApiError | null
  patientId?: number
  onClear: () => void
  onToggle?: (n: number) => void
  addService?: (done: () => void) => ReactNode
  prosthesis?: (done: () => void) => ReactNode
}) {
  const [state, setState] = useState<ToothState | null>(null)
  const [arch, setArch] = useState(false)
  const [adding, setAdding] = useState(false)
  const [surfaces, setSurfaces] = useState<Surface[]>([])
  const [endo, setEndo] = useState<ToothEndo | null>(null)
  const [planning, setPlanning] = useState(false)
  const sorted = [...numbers].sort((a, b) => a - b)
  // Что на карте сейчас (тот же запрос, что у карты зубов): «Поставить всем» затрёт прежнее состояние — спросим до этого
  const chart = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId: patientId! } } })),
    enabled: patientId != null,
    retry: false,
  })
  const apply = async () => {
    if (!state) return
    const replaced = sorted.flatMap((n) => {
      const was = chart.data?.find((t) => t.number === n)?.state
      return was && was !== 'HEALTHY' && was !== state ? [`${n} — ${TOOTH_STATES[was][0].toLowerCase()}`] : []
    })
    if (replaced.length > 0 && !await ask(`Заменить отметки на карте: ${replaced.join(', ')}? Прежнее состояние этих зубов (и поверхности) будет заменено на «${TOOTH_STATES[state][0].toLowerCase()}».`, { ok: 'Заменить' })) return
    onApply(state, hasSurfaces(state) ? surfaces : [], hasCanals(state) && endo ? endo : undefined)
  }
  if (numbers.length === 0) {
    return <p className="hint small" role="status">Нажмите зубы, которые нужно отметить, — у выбранных появится галочка.</p>
  }
  return (
    <section className="multi-panel" aria-label="Действия с выбранными зубами">
      <h3>Выбрано зубов: {numbers.length}</h3>
      {/* Чипы «12, 13, 14» — по номеру (в том же порядке уйдут в строку услуги); ✕ — убрать один зуб */}
      <ul className="tooth-chips" aria-label="Выбранные зубы">
        {sorted.map((n) => (
          <li key={n} className="chip tooth-chip num">
            {n}
            {onToggle && (
              <button type="button" className="chip-x" aria-label={`Убрать зуб ${n} из выбора`} onClick={() => onToggle(n)}>✕</button>
            )}
          </li>
        ))}
      </ul>
      {addService && (
        <div className="multi-service">
          <button type="button" className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>＋ Услуга на выбранные</button>
          {adding && addService(() => setAdding(false))}
        </div>
      )}
      <div className="segments wrap" role="group" aria-label="Состояние для всех выбранных">
        {states.map((k) => (
          <button key={k} type="button" aria-pressed={state === k} onClick={() => setState(k)}>{TOOTH_STATES[k][1]} {TOOTH_STATES[k][0]}</button>
        ))}
      </div>
      {hasSurfaces(state) && <SurfacePicker value={surfaces} onChange={setSurfaces} state={state} />}
      {state && hasCanals(state) && <EndoPicker keep value={endo} onChange={setEndo} />}
      {error && <p className="error" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={!state || applying}
          onClick={() => void apply()}>
          Поставить всем{state ? `: ${TOOTH_STATES[state][0].toLowerCase()}` : ''}
        </button>
        {patientId != null && (
          <button type="button" className="btn" aria-expanded={planning} onClick={() => setPlanning(!planning)}>В план лечения</button>
        )}
        {prosthesis && (
          <button type="button" className="btn" data-tone="info" aria-expanded={arch} onClick={() => setArch(!arch)}
            title="All-on-4, All-on-6, скуловые, съёмный на имплантах, мост — одной операцией на ряд зубов">🦷 Протез на имплантах</button>
        )}
        <button type="button" className="btn ghost" onClick={onClear}>Снять выбор</button>
      </div>
      {arch && prosthesis?.(() => setArch(false))}
      {planning && patientId != null && (
        <PlanForTeeth patientId={patientId} numbers={sorted} onDone={() => { setPlanning(false); onClear() }} />
      )}
    </section>
  )
}

const STAGES = [1, 2, 3, 4, 5]

/** Один этап каждому выбранному зубу: «Пломба» на 16, 26, 36 — три строки плана одним запросом. */
function PlanForTeeth({ patientId, numbers, onDone }: { patientId: number; numbers: number[]; onDone: () => void }) {
  const client = useQueryClient()
  const [f, setF] = useState({ service: '', title: '', price: '', stage: '1' })
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')) })
  const priced = (services.data ?? []).filter((x) => x.active)
  const add = useMutation<Step[], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/plan/batch', {
      params: { path: { patientId } },
      body: {
        teeth: numbers, title: f.title.trim(), priceSom: f.price ? Number(f.price) : undefined, stage: Number(f.stage),
        serviceTypeId: f.service ? Number(f.service) : undefined,
      },
    })),
    onSuccess: (steps) => {
      planSaved(client, patientId, steps)
      onDone()
    },
  })
  const [missing, setMissing] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (f.title.trim()) add.mutate()
    else setMissing(true)
  }
  return (
    <form className="multi-plan" aria-label="В план лечения выбранным зубам" onSubmit={submit}>
      {priced.length > 0 && (
        <Select aria-label="Услуга из прайса" className="plan-service" value={f.service} onChange={(e) => {
          const picked = priced.find((x) => String(x.id) === e.target.value)
          setF({ ...f, service: e.target.value, title: picked?.name ?? f.title, price: picked?.priceSom != null ? String(picked.priceSom) : f.price })
        }}>
          <option value="">Из прайса — или впишите сами</option>
          {priced.map((x) => <option key={x.id} value={String(x.id)}>{x.name}{x.priceSom != null ? ` · ${somText(x.priceSom)}` : ''}</option>)}
        </Select>
      )}
      <input className="multi-plan-title" aria-label="Что сделать каждому зубу" placeholder="Что сделать: пломба, коронка…" maxLength={200}
        value={f.title} onChange={(e) => { setMissing(false); setF({ ...f, title: e.target.value }) }} />
      <input aria-label="Цена за зуб, сом" placeholder="Цена за зуб" type="number" min={0} value={f.price}
        onChange={(e) => setF({ ...f, price: e.target.value })} />
      <Select aria-label="Этап лечения" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })}>
        {STAGES.map((n) => <option key={n} value={String(n)}>Этап {n}</option>)}
      </Select>
      <button type="submit" className="btn primary" disabled={add.isPending}>Добавить {numbers.length} в план</button>
      {missing && <p className="error multi-plan-title" role="alert">Впишите, что сделать, — или выберите услугу из прайса</p>}
      {add.error && <p className="error multi-plan-title" role="alert">{Object.values(add.error.fieldErrors)[0] ?? add.error.message}</p>}
    </form>
  )
}
