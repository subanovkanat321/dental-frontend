import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { ToothWarrantyLine } from '../warranty/WarrantyHint'
import { PLAN_STORY_TEXT, planStory, toothName, type BigToothLook } from './bigToothText'
import type { PlanKind } from './planKinds'
import { canalsText } from './canals'
import { ToothPreview } from './ToothGlyph'
import { ToothHistoryPanel } from './ToothHistory'
import { hasCanals, stateText } from './toothStates'
import { ToothStage, TreatmentSteps } from './ToothStage'
import { WhyTreat } from './WhyTreat'
import { whyKinds } from './whyText'
import './bigTooth.css'

/**
 * Рисунок зуба в окне зуба — кнопка: открывает зуб крупно ({@link BigTooth}). Правка зуба остаётся в одно нажатие на
 * карте, крупный вид — по желанию (3D грузится только тогда).
 */
export function BigToothPreview({ number, look, patientId, phone, plan, note }: {
  number: number; look: BigToothLook; patientId?: number | null; phone?: string | null; plan?: readonly PlanKind[]
  /** Заметка врача по зубу — первой в «Почему удаляют…» / «Зачем…» */
  note?: string | null
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="big-tooth-open" aria-label={`Открыть зуб ${number} крупно`} title="Открыть зуб крупно" onClick={() => setOpen(true)}>
        <ToothPreview number={number} state={look.state ?? undefined} surfaces={look.surfaces ?? undefined} endo={look.endo} canals={look.canals} caption={null} />
        {/* Явная кнопка под рисунком: просто «3D» в уголке читалось как картинка, а не как «нажмите» (2026-12-18) */}
        <span className="big-tooth-cta" aria-hidden="true"><span className="big-tooth-cta-3d">3D</span> Открыть зуб крупно <span className="big-tooth-cta-go">›</span></span>
      </button>
      {open && <BigTooth number={number} look={look} patientId={patientId} phone={phone} plan={plan} note={note} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * «Зуб крупно» (2026-12-16): весь экран — сверху сам зуб в 3D «как на снимке» (настоящая форма своего номера,
 * пульпа и каналы, кариес/пломба на своих поверхностях), снизу — что на нём сейчас и вся история зуба (та же, что
 * «История зуба»: права и суммы решает сервер). Нет WebGL или модель не загрузилась — тот же зуб плоской схемой.
 * Медданные — только на экране: в адрес и localStorage не пишем.
 * «Как будем лечить» (2026-12-17): есть несделанный план по зубу — переключатель над сценой: «Сейчас» (зуб сейчас, «Как лечили») и
 * «Как будем лечить» (зуб каким станет, шаги плана) — врач показывает пациенту план в кресле.
 *
 * «Почему удаляют этот зуб» / «Зачем …» (2026-12-17, владелец): под «Сейчас» — частые причины простыми словами для каждой
 * работы плана и для удалённого зуба; заметка врача — первой.
 *
 * @param plan виды работ несделанных этапов плана по зубу (planKinds)
 * @param note заметка врача по зубу (приём или карта)
 */
export function BigTooth({ number, look, patientId, phone, plan, note, onClose }: {
  number: number; look: BigToothLook; patientId?: number | null; phone?: string | null; plan?: readonly PlanKind[]; note?: string | null
  onClose: () => void
}) {
  const future = plan?.length ? planStory(look, plan) : null
  const hasFuture = Boolean(future?.steps.length)
  // Зуб удаляют (план или услуга приёма) — сразу «Как будем лечить»: «сейчас» он целый, и врачу казалось, что 3D врёт
  const [mode, setMode] = useState<'now' | 'plan'>(() => (hasFuture && plan?.includes('EXTRACTION') ? 'plan' : 'now'))
  const showPlan = hasFuture && mode === 'plan'
  const closeBtn = useRef<HTMLButtonElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
    }
  }, [])
  const state = look.state ?? 'HEALTHY'
  const canals = hasCanals(state) ? canalsText(look.canals) : ''
  const why = whyKinds(state, plan)
  return createPortal(
    <div className="big-tooth" role="dialog" aria-modal="true" aria-label={`Зуб ${number} крупно`}>
      <div className="big-tooth-stage">
        <div className="big-tooth-bar">
          <div>
            <h2>Зуб {number}</h2>
            <p>{toothName(number)}</p>
          </div>
          <button ref={closeBtn} type="button" className="big-tooth-close" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>
        {hasFuture && (
          <div className="big-tooth-modes" role="group" aria-label="Что показать">
            <button type="button" aria-pressed={mode === 'now'} onClick={() => setMode('now')}>Сейчас</button>
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>Как будем лечить</button>
          </div>
        )}
        {showPlan ? (
          <ToothStage key="plan" number={number} look={future!.look} invite="Покажите пациенту, что будем делать по плану"
            story={future!.steps.map((step) => ({ step, text: PLAN_STORY_TEXT[step] }))}
            labels={{ play: '▶ Как будем лечить', done: 'Вот и всё — таким зуб станет после лечения' }} />
        ) : (
          <ToothStage key="now" number={number} look={look} invite="Покажите пациенту, что делали с зубом" />
        )}
      </div>
      <div className="big-tooth-body">
        <section className="card-block big-tooth-now" aria-label="Сейчас на карте">
          <h3>Сейчас</h3>
          <p>{stateText(number, state, look.surfaces, look.endo)}</p>
          {canals && <p className="hint small">Каналы: {canals}</p>}
          {/* Работа на этом зубе ещё на гарантии («Гарантии на работы») — видно, пока смотрят зуб с пациентом */}
          {patientId != null && <ToothWarrantyLine patientId={patientId} tooth={number} />}
          <TreatmentSteps look={look} />
          {hasFuture && (
            <>
              <h3 className="big-tooth-done">Что будем делать по плану</h3>
              <ol className="big-tooth-steps">{future!.steps.map((st) => <li key={st}>{PLAN_STORY_TEXT[st]}</li>)}</ol>
            </>
          )}
        </section>
        {why.length > 0 && (
          <div className="card-block">
            <WhyTreat number={number} kinds={why} note={note} />
          </div>
        )}
        {patientId != null && <ToothHistoryPanel patientId={patientId} number={number} phone={phone} />}
      </div>
    </div>,
    document.body,
  )
}
