import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import { useBack, whenHistorySettled } from '../lib/back'
import type { StorySet } from './types'
import './stories.css'

/** Сколько показывается слайд, если его не листают (мс). «Уменьшение движения» — без автолистания. */
export const STORY_MS = 7000

/** Свайп вниз длиннее — закрыть (px). */
const SWIPE_CLOSE = 70

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Просмотр историй на весь экран (телефон; на компьютере — карточкой-телефоном по центру), как в Instagram: сверху
 * полоски по числу слайдов набора, нажатие на правую часть — дальше, на левую треть — назад; после последнего слайда —
 * следующий набор, после последнего набора — закрыть. Слайд сам листается через {@link STORY_MS} (палец на экране —
 * пауза; «уменьшение движения» — только вручную). Закрыть — ✕, свайп вниз, Esc, «Назад» телефона (lib/back).
 * «Открыть» на слайде — закрыть и перейти (после того, как просмотр снимет свой шаг из истории).
 *
 * Общий компонент: «Ещё» (что нового, как сделать) и верхние карточки «Пациентов» и «Кассы» берут его с своими наборами.
 *
 * @param start какой набор открыть
 * @param onShown набор показан до последнего слайда — запомнить «просмотрено» (stories/seen.ts)
 */
export function StoryViewer({ sets, start, onClose, onShown, autoMs = STORY_MS }: {
  sets: StorySet[]
  start: number
  onClose: () => void
  onShown?: (set: StorySet) => void
  /** 0 — без автолистания (тесты, «уменьшение движения» включает само) */
  autoMs?: number
}) {
  const [at, setAt] = useState({ set: Math.min(Math.max(0, start), sets.length - 1), slide: 0 })
  const [paused, setPaused] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState(0)
  const set = sets[at.set]
  const slide = set?.slides[at.slide]
  const auto = autoMs > 0 && !reducedMotion()

  useBack(onClose)

  const next = useCallback(() => {
    setAt((a) => {
      const s = sets[a.set]
      if (s && a.slide < s.slides.length - 1) return { set: a.set, slide: a.slide + 1 }
      if (a.set < sets.length - 1) return { set: a.set + 1, slide: 0 }
      // Последний слайд последнего набора — закрыть (вне setState: onClose меняет состояние родителя)
      queueMicrotask(onClose)
      return a
    })
  }, [sets, onClose])

  const prev = useCallback(() => {
    setAt((a) => {
      if (a.slide > 0) return { set: a.set, slide: a.slide - 1 }
      if (a.set > 0) return { set: a.set - 1, slide: 0 }
      return a
    })
  }, [])

  // Дошли до последнего слайда набора — набор просмотрен
  useEffect(() => {
    if (set && at.slide === set.slides.length - 1) onShown?.(set)
  }, [set, at.slide, onShown])

  // Автолистание: таймер на слайд; пауза — пока палец на экране
  useEffect(() => {
    if (!auto || paused) return
    const t = window.setTimeout(next, autoMs)
    return () => window.clearTimeout(t)
  }, [auto, paused, autoMs, next, at])

  // Фокус в окно, после закрытия — обратно на кружок
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.focus({ preventScroll: true })
    return () => { if (back?.isConnected) back.focus({ preventScroll: true }) }
  }, [])

  if (!set || !slide) return null

  const open = () => {
    const run = slide.action?.run
    onClose()
    if (run) whenHistorySettled(run)
  }

  return createPortal(
    <div className="story-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="story" role="dialog" aria-modal="true" aria-roledescription="истории" aria-label={set.title} tabIndex={-1}
        style={{ '--story-tone': set.tone ?? 'var(--primary)', transform: drag ? `translateY(${drag}px)` : undefined } as CSSProperties}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
          else if (e.key === 'ArrowRight') { e.preventDefault(); next() }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
        }}
        onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerCancel={() => setPaused(false)}
        onTouchStart={(e) => { const t = e.touches[0]; if (t) touch.current = { x: t.clientX, y: t.clientY } }}
        onTouchMove={(e) => {
          const t = e.touches[0]
          const from = touch.current
          if (!t || !from) return
          const dy = t.clientY - from.y
          setDrag(dy > 0 && dy > Math.abs(t.clientX - from.x) ? dy : 0)
        }}
        onTouchEnd={() => {
          const far = drag > SWIPE_CLOSE
          touch.current = null
          setDrag(0)
          if (far) onClose()
        }}>
        <div className="story-bars" aria-hidden="true">
          {set.slides.map((s, i) => (
            <span key={s.key} className="story-bar">
              <span className={i < at.slide ? 'story-fill done' : i === at.slide ? `story-fill now${auto ? ' run' : ''}` : 'story-fill'}
                key={i === at.slide ? `${at.set}-${at.slide}` : undefined}
                style={i === at.slide && auto ? { animationDuration: `${autoMs}ms`, animationPlayState: paused ? 'paused' : 'running' } : undefined} />
            </span>
          ))}
        </div>
        <div className="story-head">
          <span className="story-ico" aria-hidden="true">{set.icon}</span>
          <span className="story-set">{set.title}</span>
          <span className="story-count" aria-live="polite">{at.slide + 1} из {set.slides.length}</span>
          <button type="button" className="story-close" aria-label="Закрыть истории" onClick={onClose}>✕</button>
        </div>
        <div className="story-body" key={`${at.set}-${at.slide}`}>
          {slide.image && (
            <div className={slide.phoneImage ? 'story-pic phone' : 'story-pic'}>
              <img src={slide.image} alt={slide.imageAlt ?? ''} draggable={false} />
            </div>
          )}
          <div className="story-text">
            {slide.meta && <p className="story-meta">{slide.meta}</p>}
            <h2 className="story-title">{slide.title}</h2>
            {slide.text && <p className="story-p">{slide.text}</p>}
          </div>
        </div>
        {/* Зоны нажатия: левая треть — назад, остальное — дальше. Кнопки — и для клавиатуры, и для читалок экрана */}
        <button type="button" className="story-zone prev" aria-label="Предыдущая история" onClick={prev} />
        <button type="button" className="story-zone next" aria-label="Следующая история" onClick={next} />
        {slide.action && (
          <div className="story-foot">
            <button type="button" className="btn primary story-open" onClick={open}>{slide.action.label}</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
