import { useEffect, useRef, type ReactNode } from 'react'

import { photoAlt, SAMPLE_TEXTS, type SitePhoto } from '../lib/samplePhotos'
import './photoLightbox.css'

type Lang = 'ru' | 'ky' | 'en'

/**
 * Отдельный модуль, а не часть ClinicSections: просмотр нужен и странице врача (сертификаты, ClinicAwards), а
 * ClinicSections тянет за собой все разделы сайта клиники (+30 КБ gzip странице врача).
 */
const TEXTS = {
  ru: { photo: (i: number, n: number) => `Фото ${i} из ${n}`, close: 'Закрыть', prev: 'Предыдущее', next: 'Следующее' },
  ky: { photo: (i: number, n: number) => `${n} сүрөттүн ${i}-сү`, close: 'Жабуу', prev: 'Мурунку', next: 'Кийинки' },
  en: { photo: (i: number, n: number) => `Photo ${i} of ${n}`, close: 'Close', prev: 'Previous', next: 'Next' },
}

/** Полноэкранный просмотр с листанием (стрелки, пальцем, Esc) — и для сертификатов и наград (ClinicAwards). actions — кнопки под фото. */
export function PhotoLightbox({ photos, index, onIndex, onClose, lang, actions }: {
  photos: SitePhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void; lang: Lang; actions?: ReactNode
}) {
  return <Lightbox photos={photos} index={index} onIndex={onIndex} onClose={onClose} t={TEXTS[lang]} lang={lang} actions={actions} />
}

function Lightbox({ photos, index, onIndex, onClose, t, lang, actions }: {
  photos: SitePhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void; t: (typeof TEXTS)['ru']; lang: Lang; actions?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const touch = useRef<number | null>(null)
  const n = photos.length
  const go = (d: number) => onIndex((index + d + n) % n)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
      before?.focus?.()
    }
  }, [])
  const p = photos[index]!
  return (
    <div className="cs-lightbox" role="dialog" aria-modal="true" aria-label={photoAlt(p, lang, t.photo(index + 1, n))} tabIndex={-1} ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}
      onTouchStart={(e) => { touch.current = e.touches[0]?.clientX ?? null }}
      onTouchEnd={(e) => {
        const start = touch.current
        const end = e.changedTouches[0]?.clientX
        if (start != null && end != null && Math.abs(end - start) > 40) go(end < start ? 1 : -1)
        touch.current = null
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <button type="button" className="cs-lightbox-close" onClick={onClose} aria-label={t.close}>×</button>
      <figure>
        <img src={p.url} alt={photoAlt(p, lang, t.photo(index + 1, n))} />
        <figcaption>{p.sample ? `${SAMPLE_TEXTS[lang].badge} · ` : ''}{p.caption ? `${p.caption} · ` : ''}{index + 1} / {n}</figcaption>
        {actions && <div className="cs-lightbox-actions">{actions}</div>}
      </figure>
      {n > 1 && <>
        <button type="button" className="cs-lightbox-nav prev" onClick={() => go(-1)} aria-label={t.prev}>‹</button>
        <button type="button" className="cs-lightbox-nav next" onClick={() => go(1)} aria-label={t.next}>›</button>
      </>}
    </div>
  )
}
