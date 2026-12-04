import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { averageText, reviewDate } from './reviewText'

export type PublicRating = Schemas['PublicRating']
export type PublicReview = Schemas['PublicReview']

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: {
    count: (n: number) => `${n} ${plural(n, 'оценка', 'оценки', 'оценок')}`, of5: 'из 5', reviews: 'Отзывы пациентов',
    verified: 'Проверенный визит', verifiedHint: 'Отзыв оставил пациент после приёма, записанного в Tish', reply: 'Ответ клиники',
    doctor: 'Врач', stars: (n: number) => `Оценка ${n} из 5`,
  },
  ky: {
    count: (n: number) => `${n} баа`, of5: '5тен', reviews: 'Бейтаптардын пикирлери',
    verified: 'Текшерилген кабыл алуу', verifiedHint: 'Пикирди Tish аркылуу жазылган кабыл алуудан кийин бейтап калтырган', reply: 'Клиниканын жообу',
    doctor: 'Дарыгер', stars: (n: number) => `Баа: 5тен ${n}`,
  },
  en: {
    count: (n: number) => `${n} ${n === 1 ? 'rating' : 'ratings'}`, of5: 'of 5', reviews: 'Patient reviews',
    verified: 'Verified visit', verifiedHint: 'Left by a patient after a visit booked through Tish', reply: 'Clinic’s reply',
    doctor: 'Dentist', stars: (n: number) => `Rated ${n} of 5`,
  },
}

/**
 * Средняя оценка и число оценок: «★ 4,7 · 12 оценок». Только от трёх оценок настоящих приёмов (сервер присылает average
 * null — ничего не показываем: по двум оценкам среднее ничего не говорит).
 */
export function RatingBadge({ rating, lang = 'ru', className }: { rating?: PublicRating | null; lang?: Lang; className?: string }) {
  if (rating?.average == null) return null
  const t = TEXTS[lang]
  const avg = lang === 'en' ? rating.average.toFixed(1) : averageText(rating.average)
  return (
    <span className={['site-rating', className].filter(Boolean).join(' ')} title={`${avg} ${t.of5}`}>
      <span className="site-rating-star" aria-hidden="true">★</span>
      <strong>{avg}</strong>
      <span className="hint"> · {t.count(rating.count)}</span>
    </span>
  )
}

function Stars({ n, label }: { n: number; label: string }) {
  return <span className="site-review-stars" role="img" aria-label={label}>{'★'.repeat(n)}<span className="off">{'★'.repeat(5 - n)}</span></span>
}

/**
 * Последние отзывы с согласия пациента (V281 бэкенда): подпись «Айгуль Т.», оценка, текст, день приёма, «Проверенный
 * визит», ответ клиники. Нет отзывов — ничего.
 */
export function ReviewList({ reviews, rating, lang = 'ru', showDoctor = true }: {
  reviews?: PublicReview[] | null
  rating?: PublicRating | null
  lang?: Lang
  showDoctor?: boolean
}) {
  const t = TEXTS[lang]
  if (!reviews?.length) return null
  return (
    <section className="site-card site-reviews" aria-labelledby="site-reviews-title">
      <div className="site-reviews-head">
        <h2 id="site-reviews-title">{t.reviews}</h2>
        <RatingBadge rating={rating} lang={lang} />
      </div>
      <ul className="site-review-list">
        {reviews.map((r, i) => (
          <li key={`${r.visitedOn}-${i}`} className="site-review">
            <p className="site-review-top">
              <strong>{r.author}</strong>
              <Stars n={r.rating} label={t.stars(r.rating)} />
            </p>
            <p className="site-review-meta hint small">
              <span className="site-badge ok" title={t.verifiedHint}>✓ {t.verified}</span>
              <span>{reviewDate(r.visitedOn, lang)}{showDoctor && r.doctorName ? ` · ${t.doctor}: ${r.doctorName}` : ''}</span>
            </p>
            <p className="site-review-text">{r.text}</p>
            {r.reply && (
              <div className="site-review-reply">
                <p className="hint small">{t.reply}{r.repliedOn ? ` · ${reviewDate(r.repliedOn, lang)}` : ''}</p>
                <p>{r.reply}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
