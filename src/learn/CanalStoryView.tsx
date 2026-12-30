import { useEffect, useRef, useState, type ReactNode } from 'react'

import { CANAL_STORIES, type CanalStory } from './canal3d'
import type { Lang } from './catalog'
import type { CanalView } from './scene/canalScene'

const UI = {
  drag: { ru: 'Покрутите зуб пальцем', ky: 'Тишти манжаңыз менен айлантыңыз' },
  next: { ru: 'Дальше', ky: 'Андан ары' },
  again: { ru: 'Сначала', ky: 'Башынан' },
  back: { ru: 'Назад', ky: 'Артка' },
  alt: { ru: 'Прозрачный зуб в 3D: каналы внутри корней', ky: '3D тунук тиш: тамырлардын ичиндеги каналдар' },
} as const

/**
 * Рассказ о каналах в 3D прямо на слайде: зуб крутят пальцем, шаги — кнопкой. Пока модель не готова или 3D на устройстве нет — still,
 * обычный рисунок. Движения по зубу не листают слайды.
 */
export function CanalStoryView({ story, lang, still }: { story: CanalStory; lang: Lang; still: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const tag = useRef<HTMLSpanElement>(null)
  const [view, setView] = useState<CanalView | null>(null)
  const [off, setOff] = useState(() => typeof WebGLRenderingContext === 'undefined')
  const [step, setStep] = useState(0)
  const steps = CANAL_STORIES[story], cur = steps[step]!, last = step === steps.length - 1

  useEffect(() => {
    const el = canvas.current
    if (off || !el) return
    let made: CanalView | null = null, dead = false
    const fail = () => { if (!dead) setOff(true) }
    const lost = (e: Event) => { e.preventDefault(); fail() }
    el.addEventListener('webglcontextlost', lost)
    import('./scene/canalScene').then(({ createCanalView }) => createCanalView(el, (at) => {
      const t = tag.current
      if (!t) return
      // Подпись — справа от зуба, к точке ведёт линия: сам зуб не закрыт
      const x = Math.min(Math.max(at.side, at.x + 14), el.clientWidth - t.offsetWidth - 6)
      const y = Math.min(Math.max(at.y, 18), el.clientHeight - 18)
      t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(0, -50%)`
      t.style.setProperty('--line', `${Math.max(0, x - at.x).toFixed(1)}px`)
    })).then((ready) => {
      if (dead) { ready.dispose(); return }
      made = ready
      setView(ready)
    }).catch(fail)
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.dispose()
    }
  }, [off])

  useEffect(() => { view?.show(cur.state, cur.at) }, [view, cur])

  if (off) return <>{still}</>
  const own = (e: React.PointerEvent) => e.stopPropagation()
  return (
    <div className="cnl" onPointerDown={own} onPointerUp={own}>
      <div className="cnl-view">
        <canvas ref={canvas} className="cnl-canvas" role="img" aria-label={UI.alt[lang]} />
        {!view && <div className="cnl-still">{still}</div>}
        {view && <span ref={tag} className="cnl-tag" aria-hidden="true">{cur.label[lang]}</span>}
        <span className="cnl-hint">{UI.drag[lang]}</span>
      </div>
      <p className="cnl-text" aria-live="polite"><b>{step + 1}/{steps.length}</b> {cur.text[lang]}</p>
      <div className="cnl-nav">
        <button type="button" onClick={() => setStep(step - 1)} disabled={step === 0}>{UI.back[lang]}</button>
        <button type="button" className="main" onClick={() => setStep(last ? 0 : step + 1)}>{last ? UI.again[lang] : UI.next[lang]}</button>
      </div>
      <p className="cnl-credit">3D: BodyParts3D © DBCLS, CC BY-SA 2.1 JP</p>
    </div>
  )
}
