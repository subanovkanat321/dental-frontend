import type { Lang } from './catalog'
import { ArtView } from './media'
import { SHOTS } from './shots.gen'
import { POSTERS, posterCover, type Poster } from './posters'
import { TOPIC_LIST, type OpenTopic } from './topics'

/**
 * Обложки тем: рисунок первого слайда на светлой пластине, название и сколько слайдов. `action` —
 * подпись-кнопка внизу обложки («Показать» в CRM): нажимается вся обложка, подпись — подсказка, что это кнопка.
 */
export function TopicTiles({ lang, onOpen, href, action }: { lang: Lang; onOpen?: (topic: OpenTopic) => void; href?: (topic: OpenTopic) => string; action?: string }) {
  return (
    <ul className="learn-grid">
      {TOPIC_LIST.map((t) => {
        const inner = (
          <>
            <div className="learn-art"><ArtView art={t.cover} lang={lang} place="cover" /></div>
            <strong>{t.title[lang]}</strong>
            <span>{lang === 'ky' ? `${t.slides.length} слайд · ~1 мүнөт` : `${t.slides.length} слайдов · ~1 минута`}</span>
            {action && <span className="learn-show" aria-hidden="true">{action}</span>}
          </>
        )
        return (
          <li key={t.slug}>
            {href
              ? <a className="learn-tile" href={href(t)}>{inner}</a>
              : <button type="button" className="learn-tile" onClick={() => onOpen?.(t)}>{inner}</button>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Обложки плакатов — крупнее обложек тем (владелец 2026-12-04: «плакаты маленькие»): плакат и есть картинка —
 * самый показательный кадр (posterCover) почти на всю обложку. Кадры 640 px, лениво: ниже экрана не качаются.
 */
export function PosterTiles({ lang, onOpen }: { lang: Lang; onOpen: (poster: Poster) => void }) {
  return (
    <ul className="learn-grid learn-posters">
      {POSTERS.map((p) => {
        const shot = posterCover(p)
        return (
          <li key={p.slug}>
            <button type="button" className="learn-tile learn-poster" onClick={() => onOpen(p)}>
              <div className="learn-art learn-poster-art">
                <img src={`/content/learn/${shot}-640.webp`} alt="" loading="lazy" decoding="async"
                  style={{ aspectRatio: `${SHOTS[shot].w} / ${SHOTS[shot].h}` }} />
              </div>
              <strong>{p.title[lang]}</strong>
              <span>{p.kind === 'anatomy'
                ? (lang === 'ky' ? `1 сүрөт · ${p.legend.length} бөлүк` : `1 картинка · ${p.legend.length} частей`)
                : (lang === 'ky' ? `${p.panels.length} сүрөт` : `${p.panels.length} ${p.panels.length < 5 ? 'картинки' : 'картинок'}`)}</span>
              <span className="learn-show" aria-hidden="true">{lang === 'ky' ? 'Ачуу' : 'Открыть'}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
