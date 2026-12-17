import { lazy, Suspense, useState } from 'react'

import { hasWebGL } from '../atlas/webgl'
import { legendOf, treatmentStory, type BigToothLook } from './bigToothText'
import { ToothPreview } from './ToothGlyph'
import './bigTooth.css'

// three.js и модель зуба — своим чанком, только когда зуб показали крупно (src/tooth3d)
const ToothViewer = lazy(() => import('../tooth3d/ToothViewer'))

/**
 * Сцена «большого зуба» (2026-12-16): зуб в 3D, «▶ Как лечили» с подписью шага, цвета и подсказка «поверните». Общая у
 * окна «Зуб крупно» врача и у страницы пациента по ссылке /t (2026-12-17). Тёмный фон — у обёртки (`.big-tooth-stage`).
 * Нет WebGL или модель не загрузилась — тот же зуб плоской схемой (шаги лечения тогда показывают списком снаружи).
 *
 * @param invite подпись до запуска рассказа: врачу — «Покажите пациенту…», пациенту — «Посмотрите…»
 */
export function ToothStage({ number, look, invite }: { number: number; look: BigToothLook; invite: string }) {
  const [flat, setFlat] = useState(() => !hasWebGL())
  const legend = legendOf(number, look)
  // «Как лечили»: шаги по карте; token растёт с каждым запуском, 0 — рассказа нет
  const steps = treatmentStory(look)
  const [story, setStory] = useState({ token: 0, at: -1 })
  const playing = story.token > 0
  const storySteps = steps.map((s) => s.step)
  return (
    <>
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
              : story.at >= steps.length ? 'Вот и всё — зуб сейчас такой' : invite}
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
    </>
  )
}

/** «Что делали» списком — те же шаги, что у рассказа: читается и без 3D. */
export function TreatmentSteps({ look }: { look: BigToothLook }) {
  const steps = treatmentStory(look)
  if (!steps.length) return null
  return (
    <>
      <h3 className="big-tooth-done">Что делали</h3>
      <ol className="big-tooth-steps">{steps.map((s) => <li key={s.step}>{s.text}</li>)}</ol>
    </>
  )
}
