import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { Schemas } from '../api/client'
import './beforeAfterSlider.css'

type Frames = Schemas['CompareFrames']
type Box = Schemas['CompareFramesBox']

/**
 * Слой «до» или «после»: вся опубликованная картинка, сдвинутая и увеличенная так, что в окошке видна
 * только своя рамка. Отдельных фото пациента на сайте нет — обе половины вырезаются из одной картинки.
 */
function layer(f: Frames, b: Box): CSSProperties {
  return {
    width: `${(f.width / b.w) * 100}%`,
    left: `${(-b.x / b.w) * 100}%`,
    top: `${(-b.y / b.h) * 100}%`,
  }
}

const SLIDER_TEXTS = {
  ru: { before: 'До', after: 'После', handle: 'Ползунок: сколько показать «после»' },
  ky: { before: 'Чейин', after: 'Кийин', handle: 'Жылдыргыч: «кийин» канчалык көрүнсүн' },
  en: { before: 'Before', after: 'After', handle: 'Slider: how much of “after” to show' },
}

/** «До и после» ползунком: тянуть пальцем или мышью, с клавиатуры — стрелками (скрытый range). */
export function BeforeAfterSlider({ src, frames, alt, lang }: {
  src: string; frames: Frames; alt: string; lang: keyof typeof SLIDER_TEXTS
}) {
  const t = SLIDER_TEXTS[lang]
  const [pos, setPos] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const moveTo = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r || r.width === 0) return
    setPos(Math.round(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))))
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
    moveTo(e.clientX)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => { if (dragging.current) moveTo(e.clientX) }
  const up = () => { dragging.current = false }
  const { before, after } = frames
  return (
    <div ref={box} className="ba-slider" style={{ aspectRatio: `${before.w} / ${before.h}`, '--ba-pos': `${pos}%` } as CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <img className="ba-layer" src={src} alt={alt} style={layer(frames, before)} draggable={false} referrerPolicy="no-referrer" loading="lazy" />
      {/* Обрезает обёртка размером с окошко: clip-path на самой картинке считался бы от её (большой) ширины */}
      <div className="ba-after" aria-hidden="true">
        <img className="ba-layer" src={src} alt="" style={layer(frames, after)} draggable={false} referrerPolicy="no-referrer" loading="lazy" />
      </div>
      <span className="ba-tag ba-tag-before" aria-hidden="true">{t.before}</span>
      <span className="ba-tag ba-tag-after" aria-hidden="true">{t.after}</span>
      <span className="ba-handle" aria-hidden="true"><span className="ba-knob">‹ ›</span></span>
      <input className="ba-range" type="range" min={0} max={100} value={pos} aria-label={t.handle}
        aria-valuetext={`${t.after}: ${100 - pos}%`} onChange={(e) => setPos(Number(e.target.value))} />
    </div>
  )
}
