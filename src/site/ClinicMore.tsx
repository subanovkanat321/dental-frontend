import { lessonUrl, topicInfo } from '../learn/catalog'
import { serviceUrl, type ServicePageInfo } from '../lib/servicePages'
import './clinicService.css'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: { other: 'Другие услуги клиники', otherAll: 'Подробно об услугах', useful: 'Полезно знать', lesson: 'Урок', article: 'Статья' },
  ky: { other: 'Клиниканын башка кызматтары', otherAll: 'Кызматтар тууралуу кененирээк', useful: 'Пайдалуу маалымат', lesson: 'Сабак', article: 'Макала' },
  en: { other: 'Other services at the clinic', otherAll: 'More about services', useful: 'Good to know', lesson: 'Lesson (in Russian)', article: 'Article (in Russian)' },
}

/**
 * Две панели ссылок (как «Подробно об услугах» и «Полезно знать» у olio.kg): другие страницы услуг этой клиники и уроки /
 * статьи по теме. И на странице услуги, и на главной сайта клиники (там — все разделы, где есть услуги). Пустая — не рисуем.
 */
export function MorePanels({ code, lang, others, info }: { code: string; lang: Lang; others: ServicePageInfo[]; info?: ServicePageInfo | null }) {
  const t = TEXTS[lang]
  const sources = info ? [info] : others
  const lessons = [...new Set(sources.flatMap((p) => p.learn))].slice(0, info ? 6 : 4)
  const articles = [...new Map(sources.flatMap((p) => p.articles)).entries()].slice(0, 4)
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  // Уроки «Коротко о лечении» — только ru и ky: с English страницы открываем русский урок
  const learnLang = lang === 'en' ? 'ru' : lang
  if (!others.length && !lessons.length && !articles.length) return null
  return (
    <div className="csv-panels">
      {others.length > 0 && (
        <nav className="csv-panel cs-glass" aria-label={info ? t.other : t.otherAll}>
          <h3><span aria-hidden="true">🦷</span> {info ? t.other : t.otherAll}</h3>
          <ul className="csv-links">
            {others.map((p) => <li key={p.slug}><a href={serviceUrl(code, p)}><span aria-hidden="true">{p.emoji}</span>{p.title[lang]}<i aria-hidden="true">›</i></a></li>)}
          </ul>
        </nav>
      )}
      {(lessons.length > 0 || articles.length > 0) && (
        <nav className="csv-panel cs-glass" aria-label={t.useful}>
          <h3><span aria-hidden="true">📖</span> {t.useful}</h3>
          <ol className="csv-links numbered">
            {lessons.map((slug) => {
              const topic = topicInfo(slug)
              return topic ? <li key={slug}><a href={lessonUrl(origin, slug, code, learnLang)}><span className="csv-tag">{t.lesson}</span>{topic.title[learnLang]}<i aria-hidden="true">›</i></a></li> : null
            })}
            {articles.map(([slug, title]) => <li key={slug}><a href={`/articles/${slug}`}><span className="csv-tag">{t.article}</span>{title}<i aria-hidden="true">›</i></a></li>)}
          </ol>
        </nav>
      )}
    </div>
  )
}

