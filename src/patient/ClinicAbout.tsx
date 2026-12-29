import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { plural } from '../lib/plural'
import { inTelegram } from '../lib/telegram'
import { somText } from '../lib/time'
import { getJson, type ClinicPage } from '../site/web'
import type { Lang, T } from './i18n'

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const
const DAY_RU = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
const DAY_KY = ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк']

/** Страница вне приложения — настоящей ссылкой: её откроет и Telegram, который не слышит команд (lib/telegramBridge). */
function Out({ href, children }: { href: string; children: ReactNode }) {
  return <a className="btn" href={href} target="_blank" rel="noopener noreferrer" onClick={inTelegram(href)}>{children}</a>
}

/** «пн–пт 09:00–18:00»: подряд идущие дни — диапазоном, иначе через запятую. */
function hoursLine(h: NonNullable<ClinicPage['hours']>, lang: Lang): string | null {
  if (!h.days?.length || !h.start || !h.end) return null
  const names = lang === 'ky' ? DAY_KY : DAY_RU
  const days = h.days
  const idx = DAYS.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0)
  const parts: string[] = []
  for (let i = 0; i < idx.length; ) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1] === idx[j]! + 1) j++
    parts.push(j > i ? `${names[idx[i]!]}–${names[idx[j]!]}` : names[idx[i]!]!)
    i = j + 1
  }
  return `${parts.join(', ')} ${h.start}–${h.end}`
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')

/**
 * «О клинике» в приложении пациента: то же, что на сайте клиники, — обложка с фото и цифрами, галерея, о нас, врачи
 * карточками (фото, стаж, рейтинг, «Записаться»), цены, работы до и после, отзывы с ответами клиники, сертификаты.
 * Данные открытые (/web/clinic), поэтому отдельного API нет; не загрузились — экран остаётся как был.
 * Владелец 2026-12-19: «сайт клиники в приложении пациента слишком простой».
 */
export function ClinicAbout({ code, lang, t, onDoctor, children }: {
  code?: string | null; lang: Lang; t: T; onDoctor?: (id: number) => void
  /** Под обложкой — своё: в приложении там адрес, телефоны и «Записаться» (видны, даже если страница клиники не загрузилась) */
  children?: ReactNode
}) {
  const page = useQuery({
    queryKey: ['clinic-page', code],
    queryFn: async () => (await getJson<ClinicPage>(`/web/clinic?code=${encodeURIComponent(code!)}`)).data,
    enabled: Boolean(code),
    staleTime: 10 * 60_000,
  })
  const [allPrices, setAllPrices] = useState(false)
  const d = page.data
  if (!d) return children ?? null
  const hours = d.hours ? hoursLine(d.hours, lang) : null
  const about = d.profile?.about ?? null
  const slogan = d.profile?.sloganHidden ? null : d.profile?.slogan
  const priced = (d.services ?? []).filter((s) => (s.priceSom ?? 0) > 0)
  const services = allPrices ? priced : priced.slice(0, 6)
  const doctors = (d.doctors ?? []).filter((x) => x.id != null).slice(0, 8)
  const rating = d.rating?.average != null && (d.rating.count ?? 0) > 0 ? d.rating : null
  const photos = (d.photos ?? []).filter((x) => x.url)
  const cover = photos[0]?.url
  const works = (d.works ?? []).filter((w) => w.thumbUrl || w.imageUrl).slice(0, 8)
  const reviews = (d.reviews ?? []).filter((r) => r.text).slice(0, 3)
  const awards = (d.awards ?? []).filter((a) => a.url).slice(0, 8)
  const visits = (d.visitsDone ?? 0) > 20
  // Цифры — строкой карточек; одна «4 врача» во всю ширину ничего не добавляет: врачи и так ниже
  const counters = [rating, visits, doctors.length > 0, d.verified].filter(Boolean).length > 1
  return (
    <>
      <section className="clinic-hero" aria-label={d.name ?? undefined}>
        <div className="clinic-hero-cover" style={cover ? { backgroundImage: `linear-gradient(180deg, rgba(10,30,40,.05), rgba(10,30,40,.65)), url("${cover}")` } : undefined}>
          {d.logoUrl && <img className="clinic-hero-logo" src={d.logoUrl} alt="" width={56} height={56} loading="lazy" />}
          <div className="clinic-hero-text">
            <strong>{d.name}</strong>
            {slogan && <span>{slogan}</span>}
          </div>
        </div>
        {counters && (
          <ul className="clinic-counters">
            {rating && <li><b className="clinic-star"><LineIcon name="star" size={18} />{rating.average!.toFixed(1)}</b><span>{t('aboutReviewsCount', { n: rating.count })}</span></li>}
            {visits && <li><b>{d.visitsDone}</b><span>{t('aboutVisits')}</span></li>}
            {doctors.length > 0 && <li><b>{d.doctors.length}</b><span>{plural(d.doctors.length, t('aboutDoctors1'), t('aboutDoctors2'), t('aboutDoctors5'))}</span></li>}
            {d.verified && <li><b className="clinic-star is-ok"><LineIcon name="shield" size={20} /></b><span>{t('aboutVerified')}</span></li>}
          </ul>
        )}
      </section>
      {children}
      {about && <div className="clinic-about"><p className="hint">{about}</p></div>}
      {hours && <ul className="clinic-facts"><li className="pa-with-ico"><LineIcon name="clock" size={18} />{hours}</li></ul>}
      {photos.length > 1 && (
        <section className="clinic-block" aria-label={t('aboutPhotos')}>
          <h2>{t('aboutPhotos')}</h2>
          <ul className="clinic-strip">
            {photos.slice(0, 10).map((x) => <li key={x.id}><img src={x.url} alt={x.caption ?? ''} loading="lazy" /></li>)}
          </ul>
        </section>
      )}
      {doctors.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutDoctors')}>
          <h2>{t('aboutDoctors')}</h2>
          <ul className="clinic-doctors">
            {doctors.map((x) => (
              <li key={x.id}>
                {x.photoUrl
                  ? <img src={x.photoUrl} alt="" width={56} height={56} loading="lazy" />
                  : <span className="doctor-initials" aria-hidden="true">{initials(x.fullName)}</span>}
                <span className="clinic-doctor-info">
                  <strong>{x.fullName}</strong>
                  <span className="hint">
                    {[x.specialty, x.experienceYears ? t('aboutExperience', { n: x.experienceYears }) : null,
                      x.rating?.average != null && x.rating.count > 0 ? `★ ${x.rating.average.toFixed(1)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {onDoctor && <button type="button" className="btn small" onClick={() => onDoctor(x.id!)}>{t('aboutBookDoctor')}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {services.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutPrices')}>
          <h2>{t('aboutPrices')}</h2>
          <ul className="clinic-list">
            {services.map((s) => (
              <li key={s.name}><span>{s.name}</span> <span className="num">{s.unit ? `${t('aboutFrom')} ` : ''}{somText(s.priceSom ?? 0)}</span></li>
            ))}
          </ul>
          {priced.length > 6 && (
            <button type="button" className="link" aria-expanded={allPrices} onClick={() => setAllPrices(!allPrices)}>
              {allPrices ? t('aboutHidePrices') : t('aboutAllPrices', { n: priced.length })}
            </button>
          )}
        </section>
      )}
      {works.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutWorks')}>
          <h2>{t('aboutWorks')}</h2>
          <ul className="clinic-strip">
            {works.map((w, i) => <li key={w.publicId ?? i}><img src={w.thumbUrl ?? w.imageUrl} alt="" loading="lazy" /></li>)}
          </ul>
        </section>
      )}
      {reviews.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutReviews')}>
          <h2>{t('aboutReviews')}</h2>
          <ul className="clinic-reviews">
            {reviews.map((r, i) => (
              <li key={i}>
                <p className="clinic-review-head"><strong>{r.author}</strong> <span aria-label={`${r.rating}`}>{'★'.repeat(Math.max(0, Math.min(5, r.rating)))}</span></p>
                <p>{r.text}</p>
                {r.reply && <p className="hint clinic-review-reply"><strong>{t('aboutReply')}: </strong>{r.reply}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {awards.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutAwards')}>
          <h2>{t('aboutAwards')}</h2>
          <ul className="clinic-strip awards">
            {awards.map((a) => <li key={a.id}><img src={a.url} alt={a.title} loading="lazy" /></li>)}
          </ul>
        </section>
      )}
      <div className="actions">
        {code && <Out href={`${window.location.origin}/c/${code}`}>{t('aboutSiteOpen')}</Out>}
        {d.instagram && <Out href={d.instagram.startsWith('http') ? d.instagram : `https://instagram.com/${d.instagram.replace(/^@/, '')}`}>Instagram</Out>}
      </div>
    </>
  )
}
