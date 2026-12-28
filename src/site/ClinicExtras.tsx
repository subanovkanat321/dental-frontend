import { groupServices } from '../clinic/services'
import { LineIcon } from '../layout/LineIcon'
import { AMENITIES, audienceOf, starCounts } from '../lib/clinicSite'
import { Band, SectionHead } from './ClinicSections'
import { averageText, reviewDate } from './reviewText'
import type { ClinicPage } from './web'
import './clinicExtras.css'

type Lang = 'ru' | 'ky' | 'en'

const n = (v: number, one: string, few: string, many: string) =>
  v % 10 === 1 && v % 100 !== 11 ? one : [2, 3, 4].includes(v % 10) && ![12, 13, 14].includes(v % 100) ? few : many

const TEXTS = {
  ru: {
    eyebrow: 'Преимущества', title: 'Почему нас рекомендуют', reviews: 'Отзывы', book: 'Записаться',
    team: (v: number) => `${v} ${n(v, 'врач', 'врача', 'врачей')} в команде`, teamText: (max: number | null) => (max ? `Опыт — до ${max} ${n(max, 'года', 'лет', 'лет')}. ` : '') + 'Выберите своего врача — запись сразу к нему.',
    kids: (from: number | null) => (from != null && from > 0 ? `Лечим детей с ${from} ${n(from, 'года', 'лет', 'лет')}` : 'Лечим детей с первых зубов'),
    kidsText: 'Спокойно и без спешки — чтобы ребёнок не боялся стоматолога.',
    rating: (a: string) => `Оценка ${a} из 5`, ratingText: (c: number) => `По ${c} ${n(c, 'оценке', 'оценкам', 'оценкам')} пациентов после настоящих приёмов.`,
    full: 'Всё лечение в одной клинике', fullText: (k: number) => `${k} ${n(k, 'направление', 'направления', 'направлений')} — от профилактики до протезирования.`,
    kidsFull: (k: number) => `${k} ${n(k, 'направление', 'направления', 'направлений')} — от профилактики до ортодонтии.`,
    tech: 'Своё оборудование', sleep: 'Лечение во сне', sleepText: 'Наркоз или седация — для детей, при страхе и большом объёме работы.',
    weekend: (days: string) => `Принимаем ${days}.`, weekendText: (when: string) => `${when} — удобно прийти без отгула.`,
    evening: (end: string) => `Принимаем до ${end}.`, eveningText: 'Можно прийти после работы — запишитесь на удобное время.',
    sat: 'по субботам', sun: 'по воскресеньям', both: 'по выходным', satShort: 'Суббота', sunShort: 'Воскресенье',
    phoneRating: (c: number) => `${c} ${n(c, 'оценка', 'оценки', 'оценок')} пациентов · Tish`, verified: 'Проверенный визит',
  },
  ky: {
    eyebrow: 'Артыкчылыктар', title: 'Эмне үчүн бизди сунушташат', reviews: 'Пикирлер', book: 'Жазылуу',
    team: (v: number) => `Командада ${v} дарыгер`, teamText: (max: number | null) => (max ? `Тажрыйбасы — ${max} жылга чейин. ` : '') + 'Дарыгериңизди тандаңыз — ошол замат ага жазыласыз.',
    kids: (from: number | null) => (from != null && from > 0 ? `Балдарды ${from} жаштан дарылайбыз` : 'Балдарды алгачкы тиштен дарылайбыз'),
    kidsText: 'Бала тиш доктурунан коркпошу үчүн шашпай, тынч.',
    rating: (a: string) => `Баа: 5тен ${a}`, ratingText: (c: number) => `Чыныгы кабыл алуулардан кийинки ${c} баа боюнча.`,
    full: 'Бардык дарылоо бир клиникада', fullText: (k: number) => `${k} багыт — алдын алуудан протездөөгө чейин.`,
    kidsFull: (k: number) => `${k} багыт — алдын алуудан ортодонтияга чейин.`,
    tech: 'Өз жабдуубуз', sleep: 'Уйку менен дарылоо', sleepText: 'Наркоз же седация — балдарга, корккондо жана иш көп болгондо.',
    weekend: (days: string) => `${days} кабыл алабыз.`, weekendText: (when: string) => `${when} — жумуштан сурануусуз келсеңиз болот.`,
    evening: (end: string) => `Саат ${end} чейин кабыл алабыз.`, eveningText: 'Жумуштан кийин келсеңиз болот — ыңгайлуу убакытка жазылыңыз.',
    sat: 'Ишемби күнү', sun: 'Жекшемби күнү', both: 'Дем алыш күндөрү', satShort: 'Ишемби', sunShort: 'Жекшемби',
    phoneRating: (c: number) => `Бейтаптардын ${c} баасы · Tish`, verified: 'Текшерилген кабыл алуу',
  },
  en: {
    eyebrow: 'Why us', title: 'Why patients recommend us', reviews: 'Reviews', book: 'Book',
    team: (v: number) => `${v} ${v === 1 ? 'dentist' : 'dentists'} on the team`, teamText: (max: number | null) => (max ? `Up to ${max} ${max === 1 ? 'year' : 'years'} of experience. ` : '') + 'Choose your dentist — you book straight with them.',
    kids: (from: number | null) => (from != null && from > 0 ? `We treat children from age ${from}` : 'We treat children from their first teeth'),
    kidsText: 'Calmly and without rushing — so children aren’t afraid of the dentist.',
    rating: (a: string) => `Rated ${a} of 5`, ratingText: (c: number) => `From ${c} patient ${c === 1 ? 'rating' : 'ratings'} after real visits.`,
    full: 'All treatment in one clinic', fullText: (k: number) => `${k} ${k === 1 ? 'area' : 'areas'} — from prevention to crowns and dentures.`,
    kidsFull: (k: number) => `${k} ${k === 1 ? 'area' : 'areas'} — from prevention to orthodontics.`,
    tech: 'Our own equipment', sleep: 'Treatment while asleep', sleepText: 'General anesthesia or sedation — for children, anxious patients and big treatments.',
    weekend: (days: string) => `Open ${days}.`, weekendText: (when: string) => `${when} — come without taking a day off.`,
    evening: (end: string) => `Open until ${end}.`, eveningText: 'Come after work — book a convenient time.',
    sat: 'on Saturdays', sun: 'on Sundays', both: 'at weekends', satShort: 'Saturday', sunShort: 'Sunday',
    phoneRating: (c: number) => `${c} patient ${c === 1 ? 'rating' : 'ratings'} · Tish`, verified: 'Verified visit',
  },
}

const TECH: Record<string, Record<Lang, string>> = {
  XRAY_CT: { ru: 'КТ на месте', ky: 'КТ ушул жерде', en: 'CT on site' }, MICROSCOPE: { ru: 'микроскоп', ky: 'микроскоп', en: 'microscope' },
  SCANNER_3D: { ru: '3D-сканер без слепков', ky: 'калыпсыз 3D-сканер', en: '3D scanner, no impressions' },
}

type Card = { icon: string; title: string; text: string }

/**
 * Карточки «Почему нас рекомендуют» (как 4 карточки преимуществ у olio.kg) — только из настоящих данных клиники: врачи и
 * их опыт, дети (возраст из профилей врачей, раздел «Детская» или детская зона), оценка пациентов, полный цикл (сколько
 * разделов в прайсе), своё оборудование, лечение во сне. До четырёх; меньше двух — блока нет.
 */
function whyCards(d: ClinicPage, lang: Lang): Card[] {
  const t = TEXTS[lang]
  const cards: Card[] = []
  const exp = d.doctors.map((doc) => doc.experienceYears ?? 0).filter((y) => y > 0)
  if (d.doctors.length >= 2) cards.push({ icon: '👩‍⚕️', title: t.team(d.doctors.length), text: t.teamText(exp.length ? Math.max(...exp) : null) })
  if (d.rating?.average != null && d.rating.count >= 3) cards.push({ icon: '⭐', title: t.rating(averageText(d.rating.average)), text: t.ratingText(d.rating.count) })
  const kidsFrom = d.doctors.map((doc) => doc.childrenFrom).filter((v): v is number => v != null && v < 18)
  // Профиль клиники (V310): взрослой — о детях ни слова; детской — дети первой карточкой
  const audience = audienceOf(d.profile)
  const kids = audience !== 'ADULTS' && (audience === 'KIDS' || kidsFrom.length > 0 || d.services.some((s) => s.group === 'KIDS')
    || Boolean(d.profile?.amenities.includes('KIDS_ZONE')))
  if (kids) {
    const card = { icon: '🧸', title: t.kids(kidsFrom.length ? Math.min(...kidsFrom) : null), text: t.kidsText }
    if (audience === 'KIDS') cards.unshift(card)
    else cards.push(card)
  }
  const groups = groupServices(d.services).filter((g) => g.group !== 'OTHER').length
  if (groups >= 5) cards.push({ icon: '🦷', title: t.full, text: audience === 'KIDS' ? t.kidsFull(groups) : t.fullText(groups) })
  const tech = Object.keys(TECH).filter((code) => d.profile?.amenities.includes(code as never))
  if (tech.length) cards.push({ icon: '🔬', title: t.tech, text: tech.map((code) => TECH[code]![lang]).join(', ').replace(/^./, (c) => c.toUpperCase()) + '.' })
  const sleep = AMENITIES.find((a) => (a.code === 'ANESTHESIA' || a.code === 'SEDATION') && d.profile?.amenities.includes(a.code))
  if (sleep) cards.push({ icon: sleep.icon, title: t.sleep, text: t.sleepText })
  return cards.slice(0, 4)
}

/** «Принимаем по выходным» / «до 20:00» — из часов клиники; ни того ни другого — null. */
function weekendText(hours: ClinicPage['hours'], lang: Lang): { title: string; text: string } | null {
  if (!hours?.days.length) return null
  const t = TEXTS[lang]
  const sat = hours.days.includes('SATURDAY')
  const sun = hours.days.includes('SUNDAY')
  const range = `${hours.start.slice(0, 5).replace(/^0/, '')}–${hours.end.slice(0, 5)}`
  if (sat || sun) {
    const days = sat && sun ? t.both : sat ? t.sat : t.sun
    const when = [sat ? t.satShort : null, sun ? t.sunShort : null].filter(Boolean).join(lang === 'ru' ? ' и ' : lang === 'en' ? ' and ' : ' жана ')
    return { title: t.weekend(days).replace(/^./, (c) => c.toUpperCase()), text: t.weekendText(`${when} ${range}`) }
  }
  if (hours.end.slice(0, 5) >= '19:00') return { title: t.evening(hours.end.slice(0, 5)), text: t.eveningText }
  return null
}

/**
 * Блок «Почему нас рекомендуют» под «О клинике» (olio.kg): карточки преимуществ из данных клиники, справа — «телефон» с
 * отзывами пациентов (как макет iPhone с отзывами 2ГИС у olio: оценка, звёзды и отзывы листаются сами), ниже — плашка
 * «Принимаем по выходным / до 20:00» с кнопкой записи. Нет ни карточек, ни отзывов — блока нет.
 */
export function ClinicWhy({ d, lang, onBook }: { d: ClinicPage; lang: Lang; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const cards = whyCards(d, lang)
  const reviews = (d.reviews ?? []).filter((r) => r.text).slice(0, 6)
  const banner = weekendText(d.hours, lang)
  const phone = reviews.length >= 2
  if (cards.length < 2 && !phone && !banner) return null
  return (
    <Band labelledBy="cs-why-title" className="cs-why-band">
      <SectionHead id="cs-why-title" eyebrow={t.eyebrow} title={t.title} />
      <div className={`cs-why${phone ? ' with-phone' : ''}`}>
        {cards.length >= 2 && (
          <ul className={`cs-why-cards n${cards.length}`}>
            {cards.map((c) => (
              <li key={c.title} className="cs-glass">
                <span className="cs-why-icon" aria-hidden="true">{c.icon}</span>
                <strong>{c.title}</strong>
                <span>{c.text}</span>
              </li>
            ))}
          </ul>
        )}
        {phone && <ReviewsPhone d={d} reviews={reviews} lang={lang} />}
      </div>
      {banner && (
        <div className="cs-weekend cs-glass" role="note">
          <span className="cs-weekend-icon" aria-hidden="true"><LineIcon name="calendar" size={22} /></span>
          <p><strong>{banner.title}</strong> {banner.text}</p>
          {onBook && <button type="button" className="btn primary cs-pill" onClick={onBook}>{t.book} →</button>}
        </div>
      )}
    </Band>
  )
}

/**
 * «Телефон» с отзывами: рамка iPhone на CSS (вырез, статус-бар 9:41), шапка «Отзывы» с оценкой и звёздами, карточки отзывов
 * медленно листаются вверх по кругу (наведение — пауза; меньше движения — стоят, листаются пальцем). Для экранного
 * диктора — обычный список (копия для бесконечной ленты скрыта).
 */
function ReviewsPhone({ d, reviews, lang }: { d: ClinicPage; reviews: NonNullable<ClinicPage['reviews']>; lang: Lang }) {
  const t = TEXTS[lang]
  const avg = d.rating?.average ?? (starCounts(reviews).reduce((s, c) => s + c.stars * c.count, 0) / reviews.length)
  const card = (r: (typeof reviews)[number], i: number, copy = false) => (
    <li key={`${copy ? 'c' : 'r'}-${i}`} className="cs-phone-review" aria-hidden={copy || undefined}>
      <span className="cs-phone-who"><span className="cs-phone-avatar" aria-hidden="true">{r.author.charAt(0)}</span>
        <span><b>{r.author}</b><small>{reviewDate(r.visitedOn, lang)}</small></span></span>
      <span className="cs-phone-stars" role="img" aria-label={`${r.rating} / 5`}>{'★'.repeat(r.rating)}<span>{'★'.repeat(5 - r.rating)}</span></span>
      <span className="cs-phone-text">{r.text}</span>
      <span className="cs-phone-ok">✓ {t.verified}</span>
    </li>
  )
  return (
    <figure className="cs-phone" aria-label={t.reviews}>
      <div className="cs-phone-screen">
        <div className="cs-phone-status" aria-hidden="true"><span>9:41</span><i className="cs-phone-notch" /><span>●●● ▮</span></div>
        <div className="cs-phone-head">
          <span className="cs-phone-kicker">{t.reviews}</span>
          <span className="cs-phone-score"><b className="num">{averageText(avg)}</b><span className="cs-phone-stars big" aria-hidden="true">{'★'.repeat(Math.round(avg))}</span></span>
          {d.rating?.count ? <small>{t.phoneRating(d.rating.count)}</small> : null}
        </div>
        <div className="cs-phone-feed">
          <ul className="cs-phone-track">{reviews.map((r, i) => card(r, i))}{reviews.map((r, i) => card(r, i, true))}</ul>
        </div>
      </div>
    </figure>
  )
}
