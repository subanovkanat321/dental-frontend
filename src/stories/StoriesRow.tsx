import { useState, type CSSProperties } from 'react'

import { useStoriesSeen } from './seen'
import { StoryViewer } from './StoryViewer'
import type { StorySet } from './types'

/**
 * Ряд кружков-историй (как в Instagram и банковских приложениях): цветное кольцо — новое, серое — уже смотрели (на этом
 * устройстве, stories/seen.ts). Нажатие — просмотр на весь экран с этого набора ({@link StoryViewer}). Ряд листается
 * вбок пальцем, если кружков больше, чем влезает. Пустые наборы не показываем.
 */
export function StoriesRow({ sets, label = 'Истории' }: { sets: StorySet[]; label?: string }) {
  const shown = sets.filter((s) => s.slides.length > 0)
  const { isSeen, markSeen } = useStoriesSeen()
  const [open, setOpen] = useState<number | null>(null)
  if (!shown.length) return null
  return (
    <>
      <ul className="stories-row" aria-label={label}>
        {shown.map((s, i) => {
          const seen = isSeen(s)
          return (
            <li key={s.id}>
              <button type="button" className={seen ? 'story-chip seen' : 'story-chip'} style={{ '--story-tone': s.tone ?? 'var(--primary)' } as CSSProperties}
                aria-label={seen ? s.title : `${s.title} · новое`} onClick={() => setOpen(i)}>
                <span className="story-ring" aria-hidden="true"><span className="story-disc">{s.icon}</span></span>
                <span className="story-label">{s.title}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {open != null && <StoryViewer sets={shown} start={open} onClose={() => setOpen(null)} onShown={markSeen} />}
    </>
  )
}
