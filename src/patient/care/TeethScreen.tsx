import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { api, unwrap } from '../../api/client'
import { dateOf } from '../../lib/time'
import { LineIcon } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { EmptyState } from '../../layout/EmptyState'
import { PlanFormula } from '../../medical/PlanFormula'
import type { Dentition } from '../../medical/dentition'
import { usePatientTeethView } from '../../medical/teethView'
import type { ToothState } from '../../medical/toothStates'
import { toothTitle } from '../../atlas/fdi'
import { hasWebGL } from '../../atlas/webgl'
import { treatmentStory } from '../../medical/bigToothText'
import { planKind } from '../../medical/planKinds'
import { WhyTreat } from '../../medical/WhyTreat'
import { whyKinds } from '../../medical/whyText'
import { callName } from '../app/names'
import { PaHead } from '../app/ui'
import { dateYear, type Lang, type T } from '../i18n'
import { PlanWorkLegend } from '../../medical/PlanWorkLegend'
import { PatientArch, PatientProstheses, PatientViewSwitch } from '../PlanArch'
import { prosthesisName, prosthesisOf, type ArchProsthesisData } from '../planProsthesis'
import { Jaw3dDialog } from '../../jaw3d/Jaw3dDialog'
import { jawSlots } from '../../jaw3d/model'
import { patientWork, planWorkTexts } from '../planWork'
import { asState, hasTeeth, mouthsOf, stateNow, type Mouth, type PlanTooth } from './mouths'
import '../planView.css'
import './care.css'

// three.js и модель зуба — своим чанком, только когда открыли «3D: как это было»
const PlanTooth3d = lazy(() => import('../PlanTooth3d'))

function toothName(n: number, lang: Lang, t: T): string {
  if (n >= 51) return t('teethPrimary', { n })
  return toothTitle(n, lang)
}

/** Человек без записей по зубам: пустая история, здоровая формула. */
const EMPTY_MOUTH: Mouth = { key: 'empty', name: null, history: new Map() }

/**
 * «Мои зубы» (2026-12-02): зубная формула пациента — что сделано (по визитам во всех клиниках) и что в плане (зубы в
 * рамке), нажал на зуб — его история: когда, что стало, услуга, врач, клиника — и этапы плана с этим зубом. Свои и семьи
 * (чипы). Рисунок — как в плане лечения: «Дуга» (PatientArch) по умолчанию или «Ряды» (PlanFormula); чанк CRM не тянет.
 */
export function TeethScreen({ t, lang, onPlan, onBook }: { t: T; lang: Lang; onPlan: (id: number) => void; onBook: () => void }) {
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  const mouths = mouthsOf(smile.data, plans.data).filter(hasTeeth)
  const [who, setWho] = useState<string | null>(null)
  const [tooth, setTooth] = useState<number | null>(null)
  const m = mouths.find((x) => x.key === who) ?? mouths[0]
  // Записей ещё нет — всё равно показываем зубы: здоровая формула и «Все зубы в 3D» (владелец, 2026-12-19: «будет полезно»)
  const shown = m ?? (smile.isSuccess && !plans.isPending ? EMPTY_MOUTH : undefined)
  return (
    <section className="screen pa-page care-teeth">
      <PaHead title={t('teethTitle')} sub={t('teethSub')} />
      {smile.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {(smile.error || plans.error) && <p className="error" role="alert">{t('noConnection')}</p>}
      {smile.isSuccess && !m && (
        <EmptyState compact title={t('teethEmpty')} action={<button type="button" className="btn primary" onClick={onBook}>{t('smileBook')}</button>}>
          {t('teethEmptyHint')}
        </EmptyState>
      )}
      {mouths.length > 1 && (
        <div className="source-chips" role="group" aria-label={t('teethWho')}>
          {mouths.map((x) => (
            <button key={x.key} type="button" className="source-chip" aria-pressed={x === m}
              onClick={() => { setWho(x.key); setTooth(null) }}>{x.name ? callName(x.name) : t('smileYou')}</button>
          ))}
        </div>
      )}
      {shown && <Mouth key={shown.key} m={shown} t={t} lang={lang} tooth={tooth} onTooth={setTooth} onPlan={onPlan} />}
      {m && <p className="pa-hint pa-only"><LineIcon name="shield" size={16} />{t('teethOnly')}</p>}
    </section>
  )
}

function Mouth({ m, t, lang, tooth, onTooth, onPlan }: {
  m: Mouth; t: T; lang: Lang; tooth: number | null; onTooth: (n: number | null) => void; onPlan: (id: number) => void
}) {
  const [view] = usePatientTeethView()
  const chart = m.plan?.chart
  const planTeeth = new Map((chart?.teeth ?? []).map((x) => [x.number, x]))
  const numbers = [...new Set([...m.history.keys(), ...planTeeth.keys()])]
  const teeth = numbers.map((n) => ({ number: n, state: stateNow(m, n, planTeeth), surfaces: planTeeth.get(n)?.surfaces, endo: planTeeth.get(n)?.endo }))
  const planned = new Set(planTeeth.keys())
  const work = patientWork(m.plan?.stages)
  const manyStages = (m.plan?.stages?.length ?? 0) > 1
  const anyPrimary = numbers.some((n) => n >= 51)
  const dentition: Dentition = chart?.dentition ?? (anyPrimary ? (numbers.some((n) => n < 51) ? 'MIXED' : 'PRIMARY') : 'PERMANENT')
  const charted = [...teeth, ...(chart?.permanent ?? []).map((number) => ({ number, state: null }))]
  // «Пломбы: 3 · Коронки: 1» — по состоянию сейчас
  const counts = new Map<ToothState, number>()
  for (const x of teeth) if (x.state && x.state !== 'HEALTHY') counts.set(x.state, (counts.get(x.state) ?? 0) + 1)
  // «Все зубы в 3D» (2026-12-17): та же челюсть, что у врача, цветом по записям; только при WebGL
  const [jaw3d, setJaw3d] = useState(false)
  const can3d = hasWebGL()
  return (
    <>
      {jaw3d && (
        <Jaw3dDialog title={t('jaw3dTitle')} sub={t('jaw3dSub')} lang={lang} looks={{ healthy: t('jaw3dHealthy') }}
          slots={jawSlots(teeth, dentition, new Set(), planned)} onClose={() => setJaw3d(false)}
          info={(_slot, s) => {
            if (s.number == null) return null
            const n = s.number
            const last = m.history.get(n)?.[0]
            const state = teeth.find((x) => x.number === n)?.state
            return (
              <section className="booking-card care-tooth jaw3d-card" aria-label={toothName(n, lang, t)}>
                <h3>{toothName(n, lang, t)}</h3>
                {planned.has(n) && (
                  <p><span className="status tone-wait">{t('jaw3dInPlan', { work: (work.get(n)?.plan ?? []).map((k) => planWorkTexts(t)[k]).join(', ') || t('planChartPlanned') })}</span></p>
                )}
                {state && <p><span className={state === 'HEALTHY' ? 'status tone-ok' : 'status tone-wait'}>{t('teethNow', { state: t(`stateWord_${state}`) })}</span></p>}
                {last ? <p className="hint">{[dateYear(lang, dateOf(last.at)), last.doctor, last.clinic].filter(Boolean).join(' · ')}</p>
                  : <p className="hint">{t('jaw3dNoRecord')}</p>}
                {(m.history.has(n) || planned.has(n)) && (
                  <div><button type="button" className="btn" onClick={() => { setJaw3d(false); onTooth(n) }}>{t('jaw3dMore')}</button></div>
                )}
              </section>
            )
          }} />
      )}
      <div className="care-teeth-cols">
        <div className="plan-view care-teeth-chart">
          <div className="plan-view-teeth-head">
            <h2>{t('teethChart')}</h2>
            <PatientViewSwitch t={t} />
          </div>
          {view === 'arch' ? (
            <section className="plan-chart plan-arch" aria-label={t('teethChart')}>
              <PatientArch dentition={dentition} teeth={charted} t={t} selected={tooth} onSelect={(n) => onTooth(tooth === n ? null : n)}
                focus={numbers} hint={t('teethArchHint')} prostheses={chart?.prostheses}
                info={(n) => {
                  const inPlan = planned.has(n)
                  const st = planTeeth.get(n)?.stages ?? []
                  const state = teeth.find((x) => x.number === n)?.state
                  const label = [toothName(n, lang, t), state && state !== 'HEALTHY' ? t(`tooth${state}`) : null, inPlan ? t('planChartPlanned') : null,
                    inPlan && st.length ? st.map((x) => t('planChartStages', { n: x })).join(', ') : null].filter(Boolean).join(' · ')
                  return { label, planned: inPlan, stage: inPlan && manyStages && st.length ? Math.min(...st) : null, records: m.history.has(n),
                    tappable: inPlan || m.history.has(n), work: inPlan ? work.get(n) : null }
                }} />
              <PlanWorkLegend work={work} texts={planWorkTexts(t)} />
            </section>
          ) : (
            <PlanFormula dentition={dentition} teeth={teeth} chartTeeth={charted} planned={planned} selectable={new Set(m.history.keys())} work={work}
              selected={tooth} onSelect={(n) => onTooth(tooth === n ? null : n)}
              texts={{
                title: t('teethChart'),
                planned: t('planChartPlanned'),
                state: (s) => t(`tooth${s}`),
                endo: (e) => t(`tooth${e}`),
                jaws: [t('planChartUpper'), t('planChartLower')],
                work: planWorkTexts(t),
              }} />
          )}
        </div>
        {/* Рядом с рисунком (на телефоне — под ним): протез на всю дугу, челюсть в 3D, сколько чего и карточка зуба */}
        <div className="care-teeth-side">
          <PatientProstheses list={chart?.prostheses} t={t} />
          {can3d && <button type="button" className="plan-view-3d-open care-jaw3d-open" onClick={() => setJaw3d(true)}><LineIcon name="tooth" size={18} />{t('jaw3dOpen')}</button>}
          {(counts.size > 0 || planned.size > 0) && (
            <ul className="care-counts" aria-label={t('teethDone')}>
              {[...counts].map(([s, n]) => <li key={s} data-state={s}>{t(`stateMany_${s}`, { n })}</li>)}
              {planned.size > 0 && <li className="planned">{t('teethPlanned', { n: planned.size })}</li>}
            </ul>
          )}
          {tooth == null ? <p className="care-teeth-hint"><LineIcon name="tooth" size={20} />{t('teethHint')}</p>
            : <ToothCard n={tooth} m={m} t={t} lang={lang} planTooth={planTeeth.get(tooth)} prosthesis={prosthesisOf(chart?.prostheses, tooth)}
              onClose={() => onTooth(null)} onPlan={onPlan} />}
        </div>
      </div>
    </>
  )
}

/** Карточка зуба: состояние сейчас, этапы плана с ним и история визитов. */
function ToothCard({ n, m, t, lang, planTooth, prosthesis, onClose, onPlan }: {
  n: number; m: Mouth; t: T; lang: Lang; planTooth?: PlanTooth; prosthesis?: ArchProsthesisData; onClose: () => void; onPlan: (id: number) => void
}) {
  const history = m.history.get(n) ?? []
  const state = asState(planTooth?.state) ?? history[0]?.state ?? 'HEALTHY'
  const items = (m.plan?.stages ?? []).flatMap((st) => (st.items ?? []).filter((i) => i.tooth === n).map((i) => ({ ...i, stage: st.stage })))
  const many = (m.plan?.stages?.length ?? 0) > 1
  // «Как это было» (2026-12-17): что делали с зубом — по шагам в 3D, как у врача («Как лечили»), с подписями на языке
  // пациента. Шаги — по зубу сейчас (пломба → кариес убрали, пломба; коронка; имплант; удалён — «зуб удалили»); здоровому — нет
  const look = { state, surfaces: asSurfaces(planTooth?.surfaces), endo: planTooth?.endo ?? null }
  const steps = treatmentStory(look).map((x) => x.step)
  const can3d = steps.length > 0 && hasWebGL()
  const [open3d, setOpen3d] = useState(false)
  // Карточка открывается под формулой, на телефоне за экраном: подводим к ней (jsdom метода не знает)
  const card = useRef<HTMLElement>(null)
  useEffect(() => { card.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [n])
  return (
    <section ref={card} className="booking-card care-tooth" aria-label={toothName(n, lang, t)} aria-live="polite">
      <div className="care-tooth-head">
        <h2>{toothName(n, lang, t)}</h2>
        <button type="button" className="link" onClick={onClose}>{t('teethClose')}</button>
      </div>
      <p><span className={state === 'HEALTHY' ? 'status tone-ok' : 'status tone-wait'}>{t('teethNow', { state: t(`stateWord_${state}`) })}</span></p>
      {prosthesis && (
        <p className="care-tooth-prosthesis" data-prosthesis={prosthesis.kind}>
          <span className="prosthesis-swatch" aria-hidden="true" /> {prosthesisName(prosthesis, t)}:{' '}
          {prosthesis.pontics.includes(n) ? t('archInPontic') : t('archInSupport')}
        </p>
      )}
      {can3d && (
        <button type="button" className="plan-view-3d-open" aria-expanded={open3d} onClick={() => setOpen3d((o) => !o)}>
          {open3d ? t('plan3dHide') : t('past3dOpen')}
        </button>
      )}
      {can3d && open3d && (
        <Suspense fallback={<p className="hint">{t('plan3dLoading')}</p>}>
          <PlanTooth3d key={n} n={n} look={look} steps={steps} t={t} lang={lang} past />
        </Suspense>
      )}
      {/* «Почему удаляют» у удалённого и «Зачем…» у работ плана по зубу (2026-12-17) — ru/ky */}
      <WhyTreat number={n} kinds={whyKinds(state, items.map((i) => planKind({ title: i.title, canals: i.canals })))} lang={lang} />
      {items.length > 0 && (
        <>
          <h3>{t('teethInPlan')}</h3>
          <ul className="care-tooth-plan">
            {items.map((i, k) => <li key={k}>{i.title}{many ? <span className="hint"> · {t('teethPlanStage', { n: i.stage })}</span> : null}</li>)}
          </ul>
          {m.plan && <button type="button" className="btn" onClick={() => onPlan(m.plan!.id)}>{t('teethOpenPlan')}</button>}
        </>
      )}
      <h3>{t('teethHistory')}</h3>
      {history.length === 0 ? <p className="hint">{t('teethNoHistory')}</p> : (
        <ol className="care-tooth-history">
          {history.map((e, k) => (
            <li key={k}>
              <span className="num">{dateYear(lang, dateOf(e.at))}</span>
              <strong>{t(`stateWord_${e.state}`)}</strong>
              <span className="hint">{[e.service, e.doctor, e.clinic].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const SURFACES = ['O', 'M', 'D', 'B', 'L'] as const
type Surface = (typeof SURFACES)[number]
/** Поверхности зуба с карты плана — только известные коды (пятна кариеса и пломбы на 3D). */
function asSurfaces(list?: readonly string[] | null): Surface[] {
  return (list ?? []).filter((x): x is Surface => (SURFACES as readonly string[]).includes(x))
}
