import { lazy, Suspense, useState } from 'react'

import { hasWebGL } from '../atlas/webgl'
import { CUT_STEPS, legendOf, treatmentStory, type BigToothLook, type StoryStep } from './bigToothText'
import type { AssemblyLang } from '../tooth3d/assemblyTexts'
import type { ToothPartTexts } from '../tooth3d/scene'
import { ToothPreview } from './ToothGlyph'
import './bigTooth.css'

// three.js и модель зуба — своим чанком, только когда зуб показали крупно (src/tooth3d)
const ToothViewer = lazy(() => import('../tooth3d/ToothViewer'))
const ImplantAssembly = lazy(() => import('../tooth3d/ImplantAssembly'))

/**
 * Сцена «большого зуба» (2026-12-16): зуб в 3D, «▶ Как лечили» с подписью шага, цвета и подсказка «поверните». Общая у
 * окна «Зуб крупно» врача и у страницы пациента по ссылке /t (2026-12-17). Светлый «студийный» фон — у обёртки
 * (`.big-tooth-stage`). «Целый зуб / В разрезе» — половина зуба срезана, видны слои: эмаль, дентин, нерв и каналы.
 * Нет WebGL или модель не загрузилась — тот же зуб плоской схемой (шаги лечения тогда показывают списком снаружи).
 *
 * @param invite подпись до запуска рассказа: врачу — «Покажите пациенту…», пациенту — «Посмотрите…»
 * @param story свои шаги вместо «как лечили» по карте — «Как будем лечить» из плана (2026-12-17); `look` тогда — зуб после плана
 * @param labels подписи (план пациента — на его языке, ru/ky); со своей подсказкой `hint` (перевод) легенду не показываем — она только по-русски
 */
export function ToothStage({ number, look, invite, story: ownSteps, labels: own, autoPlay = false }: {
  number: number; look: BigToothLook; invite: string
  /** Рассказ стартует сам, как только зуб загрузился (сайт клиники); при «уменьшить движение» — нет */
  autoPlay?: boolean
  story?: { step: StoryStep; text: string }[]; labels?: Partial<StageLabels>
}) {
  const L = { ...RU_LABELS, ...own }
  const [flat, setFlat] = useState(() => !hasWebGL())
  // Легенда только по-русски: с переводом подписей (пациенту) — без неё
  const legend = own?.hint ? [] : legendOf(number, look)
  // «Как лечили»: шаги по карте; token растёт с каждым запуском, 0 — рассказа нет
  const steps = ownSteps ?? treatmentStory(look)
  const [story, setStory] = useState(() => ({
    token: autoPlay && steps.length > 0 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? Date.now() : 0, at: -1,
  }))
  const playing = story.token > 0
  const storySteps = steps.map((s) => s.step)
  // Разрез: у своего зуба есть что показать внутри; у отсутствующего и импланта — нет
  const [section, setSection] = useState(false)
  const canCut = !flat && look.state !== 'MISSING' && look.state !== 'IMPLANT'
  // Рассказ сам включает разрез на шагах про нерв и каналы: переключатель показывает то, что на экране, и пока идёт рассказ — его держит рассказ
  const storyCut = playing && storySteps[Math.max(0, story.at)] != null && CUT_STEPS.has(storySteps[Math.max(0, story.at)]!)
  const cutShown = section || storyCut
  // Имплант — «Собран / По частям»: вторая вкладка собирает его на глазах (ImplantAssembly)
  const [apart, setApart] = useState(false)
  const canApart = !flat && look.state === 'IMPLANT'
  return (
    <>
      {canApart && apart ? (
        <Suspense fallback={<div className="tooth3d"><p className="tooth3d-loading">{L.loading}</p></div>}>
          <ImplantAssembly number={number} parts={own?.parts} lang={own?.lang} onFail={() => setFlat(true)} />
        </Suspense>
      ) : flat ? (
        <div className="big-tooth-flat">
          <ToothPreview number={number} state={look.state ?? undefined} surfaces={look.surfaces ?? undefined} endo={look.endo} canals={look.canals} />
        </div>
      ) : (
        <div className="big-tooth-view">
        {/* Подпись шага — пузырём над зубом, своей строкой: поверх сцены закрывала коронку (2026-12-17); key — заново появляется на каждом шаге */}
        {playing && story.at >= 0 && steps[story.at] && (
          <p key={story.at} className="big-tooth-callout" aria-live="polite"><b>{L.of(story.at + 1, steps.length)}</b>{steps[story.at]!.text}</p>
        )}
        <Suspense fallback={<div className="tooth3d"><p className="tooth3d-loading">{L.loading}</p></div>}>
          <ToothViewer number={number} look={look} onFail={() => setFlat(true)} parts={own?.parts} section={canCut && section}
            story={{ token: story.token, steps: storySteps }}
            onStoryStep={(i) => setStory((s) => ({ ...s, at: i }))}
            onStoryEnd={() => setStory({ token: 0, at: steps.length })} />
        </Suspense>
        </div>
      )}
      {canCut && (
        <div className="big-tooth-modes big-tooth-cut" role="group" aria-label={L.view}>
          <button type="button" aria-pressed={!cutShown} disabled={playing} onClick={() => setSection(false)}>{L.whole}</button>
          <button type="button" aria-pressed={cutShown} disabled={playing} onClick={() => setSection(true)}>{L.cut}</button>
        </div>
      )}
      {canApart && (
        <div className="big-tooth-modes big-tooth-cut" role="group" aria-label={L.view}>
          <button type="button" aria-pressed={!apart} onClick={() => setApart(false)}>{L.built}</button>
          <button type="button" aria-pressed={apart} onClick={() => { setStory({ token: 0, at: -1 }); setApart(true) }}>{L.apart}</button>
        </div>
      )}
      {!flat && !(canApart && apart) && steps.length > 0 && (
        <div className="big-tooth-story">
          {/* Во время рассказа шаг — в пузыре над зубом, здесь только «Посмотрите…» и «Готово» */}
          <p className="big-tooth-step" aria-live="polite">{playing ? '' : story.at >= steps.length ? L.done : invite}</p>
          <button type="button" className="big-tooth-play" aria-pressed={playing}
            onClick={() => setStory((s) => (s.token ? { token: 0, at: -1 } : { token: Date.now(), at: -1 }))}>
            {playing ? L.stop : story.at >= steps.length ? L.again : L.play}
          </button>
        </div>
      )}
      {legend.length > 0 && !playing && !(canApart && apart) && (
        <ul className="big-tooth-legend" aria-label="Что на зубе">
          {legend.map((l) => <li key={l.text}><i style={{ background: l.color }} aria-hidden="true" />{l.text}</li>)}
        </ul>
      )}
      {!flat && !(canApart && apart) && <p className="big-tooth-hint">{L.hint}</p>}
    </>
  )
}

export interface StageLabels {
  play: string; stop: string; again: string; done: string; hint: string; loading: string
  /** Переключатель «Целый зуб / В разрезе» и его название для чтения с экрана */
  whole: string; cut: string; view: string
  /** Имплант: «Собран / По частям» */
  built: string; apart: string
  of: (n: number, total: number) => string
  /** Подписи частей зуба на 3D (нет — по-русски) */
  parts?: ToothPartTexts
  /** Язык сборки импланта (нет — по-русски) */
  lang?: AssemblyLang
}
const RU_LABELS: StageLabels = {
  play: '▶ Как лечили', stop: '■ Стоп', again: '↻ Ещё раз', done: 'Вот и всё — зуб сейчас такой',
  hint: 'Поверните пальцем — зуб со всех сторон', loading: 'Загружаем зуб…',
  whole: 'Целый зуб', cut: 'В разрезе', view: 'Как показать зуб', built: 'Собран', apart: 'По частям', of: (n, total) => `${n} из ${total}`,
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
