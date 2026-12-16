import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { hasWebGL } from '../atlas/webgl'
import { useBack } from '../lib/back'
import { legendOf, toothName, treatmentStory, type BigToothLook } from './bigToothText'
import { canalsText } from './canals'
import { ToothPreview } from './ToothGlyph'
import { ToothHistoryPanel } from './ToothHistory'
import { hasCanals, stateText } from './toothStates'
import './bigTooth.css'

// three.js и модель зуба — своим чанком, только когда открыли зуб крупно (src/tooth3d)
const ToothViewer = lazy(() => import('../tooth3d/ToothViewer'))

/**
 * Рисунок зуба в окне зуба — кнопка: открывает зуб крупно ({@link BigTooth}). Правка зуба остаётся в одно нажатие на
 * карте, крупный вид — по желанию (3D грузится только тогда).
 */
export function BigToothPreview({ number, look, patientId, phone }: { number: number; look: BigToothLook; patientId?: number | null; phone?: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="big-tooth-open" aria-label={`Открыть зуб ${number} крупно`} title="Открыть зуб крупно" onClick={() => setOpen(true)}>
        <ToothPreview number={number} state={look.state ?? undefined} surfaces={look.surfaces ?? undefined} endo={look.endo} canals={look.canals} />
        <span className="big-tooth-badge" aria-hidden="true">3D</span>
      </button>
      {open && <BigTooth number={number} look={look} patientId={patientId} phone={phone} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * «Зуб крупно» (2026-12-16): весь экран — сверху сам зуб в 3D «как на снимке» (настоящая форма своего номера,
 * пульпа и каналы, кариес/пломба на своих поверхностях), снизу — что на нём сейчас и вся история зуба (та же, что
 * «История зуба»: права и суммы решает сервер). Нет WebGL или модель не загрузилась — тот же зуб плоской схемой.
 * Медданные — только на экране: в адрес и localStorage не пишем.
 */
export function BigTooth({ number, look, patientId, phone, onClose }: {
  number: number; look: BigToothLook; patientId?: number | null; phone?: string | null; onClose: () => void
}) {
  const [flat, setFlat] = useState(() => !hasWebGL())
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
  const legend = legendOf(number, look)
  // «Как лечили»: шаги по карте; token растёт с каждым запуском, 0 — рассказа нет
  const steps = treatmentStory(look)
  const [story, setStory] = useState({ token: 0, at: -1 })
  const playing = story.token > 0
  const storySteps = steps.map((s) => s.step)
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
        {flat ? (
          <div className="big-tooth-flat">
            <ToothPreview number={number} state={look.state ?? undefined} surfaces={look.surfaces ?? undefined} endo={look.endo} canals={look.canals} />
          </div>
        ) : (
          <Suspense fallback={<div className="tooth3d"><p className="tooth3d-loading">Загружаем зуб…</p></div>}>
            <ToothViewer number={number} look={look} onFail={() => setFlat(true)}
              story={{ token: story.token, steps: storySteps }}
              onStoryStep={(i) => setStory((s) => ({ ...s, at: i }))}
              onStoryEnd={() => setStory({ token: 0, at: steps.length })} />
          </Suspense>
        )}
        {!flat && steps.length > 0 && (
          <div className="big-tooth-story">
            <p className="big-tooth-step" aria-live="polite">
              {playing && story.at >= 0 ? <><b>{story.at + 1} из {steps.length}</b> {steps[story.at]!.text}</>
                : story.at >= steps.length ? 'Вот и всё — зуб сейчас такой' : 'Покажите пациенту, что делали с зубом'}
            </p>
            <button type="button" className="big-tooth-play" aria-pressed={playing}
              onClick={() => setStory((s) => (s.token ? { token: 0, at: -1 } : { token: Date.now(), at: -1 }))}>
              {playing ? '■ Стоп' : story.at >= steps.length ? '↻ Ещё раз' : '▶ Как лечили'}
            </button>
          </div>
        )}
        {legend.length > 0 && !playing && (
          <ul className="big-tooth-legend" aria-label="Что на зубе">
            {legend.map((l) => <li key={l.text}><i style={{ background: l.color }} aria-hidden="true" />{l.text}</li>)}
          </ul>
        )}
        {!flat && <p className="big-tooth-hint">Поверните пальцем — зуб со всех сторон</p>}
      </div>
      <div className="big-tooth-body">
        <section className="card-block big-tooth-now" aria-label="Сейчас на карте">
          <h3>Сейчас</h3>
          <p>{stateText(number, state, look.surfaces, look.endo)}</p>
          {canals && <p className="hint small">Каналы: {canals}</p>}
          {steps.length > 0 && (
            <>
              <h3 className="big-tooth-done">Что делали</h3>
              <ol className="big-tooth-steps">{steps.map((s) => <li key={s.step}>{s.text}</li>)}</ol>
            </>
          )}
        </section>
        {patientId != null && <ToothHistoryPanel patientId={patientId} number={number} phone={phone} />}
      </div>
    </div>,
    document.body,
  )
}
