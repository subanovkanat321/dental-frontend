import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { DentitionSwitch } from './DentitionSwitch'
import { ageYears, dentitionOf, type Dentition } from './dentition'
import { toothWork } from './planKinds'
import { PlanWorkLegend } from './PlanWorkLegend'
import { ToothFigure } from './ToothGlyph'
import { ToothFormula } from './ToothFormula'
import { TeethViewSwitch, ToothArch, type ArchInfo } from './ToothArch'
import { useTeethView } from './teethView'
import { stateText, withCanals } from './toothStates'

type Patient = Schemas['PatientView']

/** «Зубы: постоянные ▾» — коротко о прикусе над формулой плана. */
const DENTITION_SHORT: Record<Dentition, string> = { PERMANENT: 'постоянные', PRIMARY: 'молочные', MIXED: 'сменный прикус' }
type Step = Schemas['TreatmentStepView']

/**
 * Зубная формула в плане лечения — главный способ добавить работу: нажал один или несколько зубов → «Что сделать →».
 * Зубы, у которых в этом варианте плана есть несделанный этап, подсвечены (рамка и число этапов). Состояние зубов —
 * с карты (тот же кэш ['teeth', id], что у карты зубов). Прикус — как на карте; переключатель меняет только вид здесь
 * (сохраняет прикус карта зубов). Он нужен редко (дети), поэтому свёрнут в одну строку «Зубы: постоянные ▾», и только
 * когда может понадобиться: ребёнок, возраст неизвестен или прикус уже не постоянный. Взрослому — не показываем.
 *
 * @param picked выбранные зубы (сверху держит план: по ним подсвечены строки и открывается лист «Что сделать»)
 */
export function PlanTeethPicker({ patient, steps, picked, onPick, onWhat, onGeneral, onTemplate, readOnly }: {
  patient: Patient
  steps: Step[]
  picked: number[]
  onPick: (teeth: number[]) => void
  onWhat: () => void
  onGeneral: () => void
  /** «📄 Шаблон» выбранным зубам */
  onTemplate: () => void
  readOnly: boolean
}) {
  const patientId = patient.id
  const teeth = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId } } })),
    retry: false,
  })
  const [shown, setShown] = useState<Dentition | null>(null)
  const [switching, setSwitching] = useState(false)
  // Выбор проведением пальца — по кнопке, как «Несколько зубов» в медкарте: иначе палец на дуге листает страницу (владелец 2026-12-03)
  const [swipe, setSwipe] = useState(false)
  const dentition = shown ?? dentitionOf(patient)
  const years = ageYears(patient.birthDate)
  const dentitionMatters = dentition !== 'PERMANENT' || shown != null || patient.dentition != null || years == null || years < 18
  const byNumber = new Map((teeth.data ?? []).map((t) => [t.number, t]))
  const planned = new Map<number, number>()
  for (const s of steps) {
    if (!s.doneAt && s.tooth != null) planned.set(s.tooth, (planned.get(s.tooth) ?? 0) + 1)
  }
  // Зуб нарисован по лечению (planKinds), как на карте зубов, у пациента и на листе: пломба, каналы, коронка, имплант,
  // удаление — красным, сделанное с ✓ (владелец 2026-12-10: «в плане зубы другие, чем на листе»). Прайс уточняет вид работы
  // (тот же кэш, что у плана; ассистенту не грузим — хватает названия этапа)
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), enabled: !readOnly, staleTime: 5 * 60_000 })
  const work = toothWork(steps, (id) => (id == null ? undefined : services.data?.find((x) => x.id === id)))
  const toggle = (n: number) => onPick(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n])
  const [view] = useTeethView()
  const archInfo = (n: number): ArchInfo => {
    const t = byNumber.get(n)
    const state = t?.state ?? 'HEALTHY'
    const count = planned.get(n) ?? 0
    const label = `Зуб ${n}: ${withCanals(stateText(n, state, t?.surfaces, t?.endo), state, t?.canals)}${count ? `, в плане: ${count}` : ''}`
    return { state, surfaces: t?.surfaces, endo: t?.endo, label, title: label, count, disabled: readOnly && !count, work: work.get(n) }
  }
  // Провели пальцем по зубам или «Быстро: …» — добавить к выбору (или снять, если начали с выбранного)
  const sweep = (numbers: number[], add: boolean) =>
    onPick(add ? [...picked, ...numbers.filter((n) => !picked.includes(n))] : picked.filter((n) => !numbers.includes(n)))
  const sorted = [...picked].sort((a, b) => a - b)

  const tooth = (n: number) => {
    const t = byNumber.get(n)
    const state = t?.state ?? 'HEALTHY'
    const count = planned.get(n) ?? 0
    const isPicked = picked.includes(n)
    const label = `Зуб ${n}: ${withCanals(stateText(n, state, t?.surfaces, t?.endo), state, t?.canals)}${count ? `, в плане: ${count}` : ''}`
    return (
      <button key={n} type="button" className={`tooth${count ? ' planned' : ''}${isPicked ? ' picked' : ''}`} data-state={state}
        aria-label={label} aria-pressed={isPicked} title={label} disabled={readOnly && !count} onClick={() => toggle(n)}>
        {isPicked && <span aria-hidden="true" className="tooth-check">✓</span>}
        <ToothFigure number={n} state={state} surfaces={t?.surfaces} endo={t?.endo} canals={t?.canals} ring work={work.get(n)} />
        {count > 0 && <span aria-hidden="true" className="tooth-plan-count">{count}</span>}
      </button>
    )
  }

  return (
    <div className="plan-teeth" aria-label="Зубы плана">
      {/* Панель над зубами (2026-12-05, владелец: «разбросано» — четыре рваных строки): слева прикус, справа «Ряды | Дуга»,
          одной строкой; ниже — челюсти во всю ширину (ToothArch); «Провести по нескольким» — маленьким чипом в «Быстро:» */}
      <div className="plan-teeth-head">
        {dentitionMatters && (
          <button type="button" className="link small dentition-toggle" aria-expanded={switching} onClick={() => setSwitching(!switching)}>
            Зубы: {DENTITION_SHORT[dentition]} <span aria-hidden="true">{switching ? '▴' : '▾'}</span>
          </button>
        )}
        <TeethViewSwitch />
      </div>
      {dentitionMatters && switching && (
        <DentitionSwitch value={dentition} saved={shown ?? patient.dentition ?? null} birthDate={patient.birthDate}
          onChange={(d) => { setShown(d); setSwitching(false) }} />
      )}
      {view === 'arch' ? (
        // Схемой, как и «Ряды» плана: в плане зубы нарочно схематичные (владелец 2026-12-02)
        <ToothArch dentition={dentition} teeth={teeth.data} info={archInfo} picked={picked} multi onTap={toggle}
          onSweep={readOnly ? undefined : sweep} swipe={swipe} quickExtra={!readOnly && (
            <button type="button" className="source-chip swipe-chip" aria-pressed={swipe} onClick={() => setSwipe(!swipe)}
              title="Отмечать зубы, проводя пальцем по нескольким">{swipe ? '☑' : '☐'} Провести по нескольким</button>
          )} />
      ) : (
        <ToothFormula render={tooth} dentition={dentition} teeth={teeth.data} />
      )}
      {/* Та же легенда, что под картой зубов: «По плану: Пломба · Каналы · …» — красное на зубе не спутать с бирюзовым */}
      <PlanWorkLegend work={work} className="hint" title="По плану:" />
      <div className={picked.length ? 'plan-teeth-bar active' : 'plan-teeth-bar'} aria-live="polite">
        {picked.length === 0 ? (
          <span className="hint small">{readOnly ? 'Нажмите зуб в рамке — внизу его этапы.' : 'Нажмите зубы, которые лечить, — один или несколько.'}</span>
        ) : (
          <span className="plan-teeth-picked">Выбрано: <b className="num">{sorted.join(', ')}</b></span>
        )}
        <span className="plan-teeth-actions">
          {!readOnly && picked.length > 0 && <button type="button" className="btn primary" onClick={onWhat}>Что сделать: {sorted.length > 4 ? `${sorted.length} ${plural(sorted.length, 'зуб', 'зуба', 'зубов')}` : sorted.join(', ')} →</button>}
          {!readOnly && picked.length > 0 && <button type="button" className="btn" onClick={onTemplate} title="Шаблон плана этим зубам">📄 Шаблон</button>}
          {picked.length > 0 && <button type="button" className="btn ghost" onClick={() => onPick([])}>Снять выбор</button>}
          {!readOnly && picked.length === 0 && (
            <button type="button" className="btn" onClick={onGeneral} title="Чистка, профгигиена, консультация, отбеливание, снимок">＋ Без зуба</button>
          )}
        </span>
      </div>
    </div>
  )
}
