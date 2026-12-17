import { useEffect, useRef, useState, type ReactNode } from 'react'

import { groupLabel, groupServices, type ServiceGroup } from '../clinic/services'
import { AMENITIES, audienceOf, daysText, hoursGroups, kidsFrom, siteAbout, openState, openText, PAYMENT_AMENITIES, siteTexts, starCounts, yearsSince, yearsWord } from '../lib/clinicSite'
import { useCountUp, useSeen } from './motion'
import { averageText, reviewDate } from './reviewText'
import type { PublicRating, PublicReview } from './Reviews'
import { clinicCode, type ClinicPage } from './web'
import { clinicServicePages, pageOfGroup, serviceUrl } from '../lib/servicePages'
import { MorePanels } from './ClinicMore'
import { bookGroup } from './bookingPreset'
import { IgIcon, TgIcon, WaIcon } from './ClinicContact'
import { CardIcon, ClinicMap, ClockIcon, PhoneLineIcon, PinIcon } from './ClinicMap'
import { formatPhone, waLink } from '../lib/phone'
import { inTelegram } from '../lib/telegram'
import { photoAlt, SAMPLE_TEXTS, sitePhotos, type SitePhoto } from '../lib/samplePhotos'

/**
 * Разделы страницы клиники как сайта (V291 бэкенда): плитки-цифры, «О клинике», «Что есть в клинике», фото помещений с
 * полноэкранным просмотром, отзывы, частые вопросы, «Как добраться и контакты». Каждый раздел — полоса во всю ширину окна
 * (Band), контент внутри — до 1200px по центру. Только то, что клиника выложила сама; числа — из базы (сервер), без выдумок.
 */
type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: {
    years: (n: number) => `${yearsWord(n)} работы`, doctors: (n: number): string => (n % 10 === 1 && n % 100 !== 11 ? 'врач' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'врача' : 'врачей'),
    rating: (n: number) => `оценка · ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'отзыв' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'отзыва' : 'отзывов'}`,
    visits: 'приёмов через Tish', kidsFrom: 'лет — принимаем детей', everyDay: 'Без выходных', everyDaySub: 'работаем каждый день', stats: 'Клиника в цифрах',
    whyEyebrow: 'Почему выбирают нас', details: 'Подробнее', book: 'Записаться онлайн', bookShort: 'Записаться', prices: 'Цены',
    servicesEyebrow: 'Что лечим', services: 'Услуги', servicesLead: 'Разделы прайса клиники — цены «от», точную назовёт врач после осмотра.',
    servicesCount: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'услуга' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'услуги' : 'услуг'}`,
    moreServices: (n: number) => `Ещё ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'раздел' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'раздела' : 'разделов'}`, less: 'Свернуть',
    route: 'Маршрут', bookOnline: 'Записаться онлайн', tourEyebrow: 'Фото клиники', reviewsEyebrow: 'Отзывы', faqEyebrow: 'Вопросы', contactsEyebrow: 'Контакты',
    about: 'О клинике', amenities: 'Что есть в клинике', implants: 'Импланты', from: (n: string) => `от ${n} сом`,
    photos: 'Какая она — наша клиника', photo: (i: number, n: number) => `Фото ${i} из ${n}`, close: 'Закрыть', prev: 'Предыдущее', next: 'Следующее',
    more: (n: number) => `ещё ${n} фото`, count: (n: number) => `${n} фото`,
    sampleEyebrow: 'Фото-примеры', sampleTitle: 'Какой бывает хорошая стоматология', sampleLead: 'Это фото-примеры — клиника скоро добавит фото своих кабинетов.',
    sampleCredits: 'Фото-примеры: Wikimedia Commons, лицензии CC BY и CC BY-SA.', sampleAuthors: 'Авторы и лицензии',
    faq: 'Частые вопросы', contacts: 'Нас легко найти', calls: 'звонки', callsWa: 'звонки и WhatsApp', hours: 'Часы работы', dayOff: 'выходной', today: 'сегодня',
    gis: 'Открыть в 2ГИС', google: 'Google Карты', payments: 'Оплата', cash: 'Наличные', waText: 'Здравствуйте! Хочу записаться на приём 🦷',
    call: 'Позвонить', whatsapp: 'Написать в WhatsApp', mapTitle: (name: string) => `Карта: ${name} — как добраться`, mapHint: 'Нажмите, чтобы двигать карту',
    reviews: 'Отзывы пациентов', of5: 'из 5', ratings: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'оценка' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'оценки' : 'оценок'} настоящих приёмов`,
    lastN: (n: number) => `По последним ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'отзыву' : 'отзывам'}`,
    starsRow: (s: number, n: number) => `${s} ${s === 1 ? 'звезда' : s < 5 ? 'звезды' : 'звёзд'}: ${n}`,
    verified: 'Проверенный визит', verifiedHint: 'Отзыв оставил пациент после приёма, записанного в Tish', reply: 'Ответ клиники',
    doctor: 'Врач', stars: (n: number) => `Оценка ${n} из 5`, average: (a: string) => `Средняя оценка ${a} из 5`, prevReviews: 'Предыдущие отзывы', nextReviews: 'Следующие отзывы',
    allReviews: (n: number) => `Все отзывы · ${n}`, fewerReviews: 'Свернуть отзывы',
  },
  ky: {
    years: () => 'жыл иштейбиз', doctors: () => 'дарыгер', rating: (n: number) => `баа · ${n} пикир`,
    visits: 'Tish аркылуу кабыл алуу', kidsFrom: 'жаштан — балдарды кабыл алабыз', everyDay: 'Дем алышсыз', everyDaySub: 'күн сайын иштейбиз', stats: 'Клиника сандар менен',
    whyEyebrow: 'Эмне үчүн бизди тандашат', details: 'Кененирээк', book: 'Онлайн жазылуу', bookShort: 'Жазылуу', prices: 'Баалар',
    servicesEyebrow: 'Эмнени дарылайбыз', services: 'Кызматтар', servicesLead: 'Клиниканын прайсынын бөлүмдөрү — баалар «баштап», так бааны дарыгер кароодон кийин айтат.',
    servicesCount: (n: number) => `${n} кызмат`, moreServices: (n: number) => `Дагы ${n} бөлүм`, less: 'Жыйноо',
    route: 'Маршрут', bookOnline: 'Онлайн жазылуу', tourEyebrow: 'Клиниканын сүрөттөрү', reviewsEyebrow: 'Пикирлер', faqEyebrow: 'Суроолор', contactsEyebrow: 'Байланыш',
    about: 'Клиника жөнүндө', amenities: 'Клиникада эмне бар', implants: 'Импланттар', from: (n: string) => `${n} сомдон баштап`,
    photos: 'Биздин клиника кандай', photo: (i: number, n: number) => `${n} сүрөттүн ${i}-сү`, close: 'Жабуу', prev: 'Мурунку', next: 'Кийинки',
    more: (n: number) => `дагы ${n} сүрөт`, count: (n: number) => `${n} сүрөт`,
    sampleEyebrow: 'Сүрөт-мисалдар', sampleTitle: 'Жакшы стоматология кандай болот', sampleLead: 'Бул сүрөт-мисалдар — клиника жакында өз кабинеттеринин сүрөттөрүн кошот.',
    sampleCredits: 'Сүрөт-мисалдар: Wikimedia Commons, CC BY жана CC BY-SA лицензиялары.', sampleAuthors: 'Авторлор жана лицензиялар',
    faq: 'Көп берилүүчү суроолор', contacts: 'Бизди табуу оңой', calls: 'чалуулар', callsWa: 'чалуулар жана WhatsApp', hours: 'Иш убактысы', dayOff: 'дем алыш', today: 'бүгүн',
    gis: '2ГИСте ачуу', google: 'Google Карталар', payments: 'Төлөм', cash: 'Накталай', waText: 'Саламатсызбы! Кабыл алууга жазылгым келет 🦷',
    call: 'Чалуу', whatsapp: 'WhatsApp’ка жазуу', mapTitle: (name: string) => `Карта: ${name} — кантип жетүү`, mapHint: 'Картаны жылдыруу үчүн басыңыз',
    reviews: 'Бейтаптардын пикирлери', of5: '5тен', ratings: (n: number) => `чыныгы кабыл алуулардын ${n} баасы`,
    lastN: (n: number) => `Акыркы ${n} пикир боюнча`,
    starsRow: (s: number, n: number) => `${s} жылдыз: ${n}`,
    verified: 'Текшерилген кабыл алуу', verifiedHint: 'Пикирди Tish аркылуу жазылган кабыл алуудан кийин бейтап калтырган', reply: 'Клиниканын жообу',
    doctor: 'Дарыгер', stars: (n: number) => `Баа: 5тен ${n}`, average: (a: string) => `Орточо баа: 5тен ${a}`, prevReviews: 'Мурунку пикирлер', nextReviews: 'Кийинки пикирлер',
    allReviews: (n: number) => `Бардык пикирлер · ${n}`, fewerReviews: 'Пикирлерди жыйноо',
  },
  en: {
    years: (n: number) => (n === 1 ? 'year open' : 'years open'), doctors: (n: number): string => (n === 1 ? 'dentist' : 'dentists'),
    rating: (n: number) => `rating · ${n} ${n === 1 ? 'review' : 'reviews'}`,
    visits: 'visits via Tish', kidsFrom: 'years — we see children', everyDay: 'Open daily', everyDaySub: 'we work every day', stats: 'The clinic in numbers',
    whyEyebrow: 'Why patients choose us', details: 'Details', book: 'Book online', bookShort: 'Book', prices: 'Prices',
    servicesEyebrow: 'What we treat', services: 'Services', servicesLead: 'Sections of the clinic’s price list — “from” prices; the dentist gives the exact price after a check-up.',
    servicesCount: (n: number) => `${n} ${n === 1 ? 'service' : 'services'}`,
    moreServices: (n: number) => `${n} more ${n === 1 ? 'section' : 'sections'}`, less: 'Show less',
    route: 'Directions', bookOnline: 'Book online', tourEyebrow: 'Clinic photos', reviewsEyebrow: 'Reviews', faqEyebrow: 'Questions', contactsEyebrow: 'Contacts',
    about: 'About the clinic', amenities: 'At the clinic', implants: 'Implants', from: (n: string) => `from ${n} som`,
    photos: 'A look inside our clinic', photo: (i: number, n: number) => `Photo ${i} of ${n}`, close: 'Close', prev: 'Previous', next: 'Next',
    more: (n: number) => `${n} more ${n === 1 ? 'photo' : 'photos'}`, count: (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`,
    sampleEyebrow: 'Sample photos', sampleTitle: 'What a good dental clinic looks like', sampleLead: 'These are sample photos — the clinic will add photos of its own rooms soon.',
    sampleCredits: 'Sample photos: Wikimedia Commons, CC BY and CC BY-SA licenses.', sampleAuthors: 'Authors and licenses',
    faq: 'Frequently asked questions', contacts: 'Easy to find us', calls: 'calls', callsWa: 'calls and WhatsApp', hours: 'Opening hours', dayOff: 'closed', today: 'today',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    gis: 'Open in 2GIS', google: 'Google Maps', payments: 'Payment', cash: 'Cash', waText: 'Здравствуйте! Хочу записаться на приём 🦷',
    call: 'Call', whatsapp: 'Message on WhatsApp', mapTitle: (name: string) => `Map: ${name} — how to get there`, mapHint: 'Tap to move the map',
    reviews: 'Patient reviews', of5: 'of 5', ratings: (n: number) => `${n} ${n === 1 ? 'rating' : 'ratings'} from real visits`,
    lastN: (n: number) => `Based on the last ${n} ${n === 1 ? 'review' : 'reviews'}`,
    starsRow: (s: number, n: number) => `${s} ${s === 1 ? 'star' : 'stars'}: ${n}`,
    verified: 'Verified visit', verifiedHint: 'Left by a patient after a visit booked through Tish', reply: 'Clinic’s reply',
    doctor: 'Dentist', stars: (n: number) => `Rated ${n} of 5`, average: (a: string) => `Average rating ${a} of 5`, prevReviews: 'Previous reviews', nextReviews: 'Next reviews',
    allReviews: (n: number) => `All reviews · ${n}`, fewerReviews: 'Show fewer reviews',
  },
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/**
 * Раздел страницы: без своего фона (фон общий у всей страницы, как у olio.kg), контент — колонка 1120px по центру или узкая
 * 720px (narrow: цены, вопросы — чтобы строки не растягивались). id — якорь навигации; появляется плавно (.cs-reveal).
 */
export function Band({ id, labelledBy, className, children, as = 'section', bandRef, narrow = false }: {
  id?: string; labelledBy?: string; className?: string; children: ReactNode; as?: 'section' | 'div'
  bandRef?: React.Ref<HTMLElement>; narrow?: boolean
}) {
  const Tag = as
  return (
    <Tag className={['cs-band', className].filter(Boolean).join(' ')} id={id} aria-labelledby={labelledBy}
      ref={bandRef as React.Ref<HTMLElement & HTMLDivElement>}>
      <div className={`cs-wrap${narrow ? ' narrow' : ''} cs-reveal`}>{children}</div>
    </Tag>
  )
}

/** Заголовок раздела: бейдж-«кикер» над ним, сам h2 и подзаголовок (lead); справа — необязательное действие. */
export function SectionHead({ id, eyebrow, title, lead, children }: { id: string; eyebrow?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <div className="cs-head">
      <div>
        {eyebrow && <p className="cs-eyebrow" aria-hidden="true">{eyebrow}</p>}
        <h2 id={id}>{title}</h2>
        {lead && <p className="cs-lead">{lead}</p>}
      </div>
      {children}
    </div>
  )
}

/** Число плитки, которое «доезжает» до итога, когда плитки показались; десятичное — с одним знаком (оценка 4,8). */
function CountUp({ value, decimals, start }: { value: number; decimals: number; start: boolean }) {
  const v = useCountUp(value, start)
  const shown = v >= value ? value : v
  return <>{new Intl.NumberFormat('ru-RU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(decimals ? shown : Math.round(shown))}</>
}

// Плитка оснащения: крупно — что есть, мелко — что это даёт («Своё / свой КТ на месте» читалось как повтор)
const EQUIPMENT: [string, Record<Lang, string>, Record<Lang, string>][] = [
  ['XRAY_CT', { ru: 'КТ', ky: 'КТ', en: 'CT' }, { ru: 'снимок прямо в клинике', ky: 'сүрөт ушул эле клиникада', en: 'scans right at the clinic' }],
  ['MICROSCOPE', { ru: 'Микроскоп', ky: 'Микроскоп', en: 'Microscope' }, { ru: 'лечение под увеличением', ky: 'чоңойтуп дарылоо', en: 'treatment under magnification' }],
  ['SCANNER_3D', { ru: '3D', ky: '3D', en: '3D' }, { ru: 'сканер без слепков', ky: 'калыпсыз сканер', en: 'scanner, no impressions' }],
  ['SEDATION', { ru: 'Во сне', ky: 'Уйкуда', en: 'Asleep' }, { ru: 'лечение под седацией', ky: 'седация менен дарылоо', en: 'treatment under sedation' }],
  ['ANESTHESIA', { ru: 'Наркоз', ky: 'Наркоз', en: 'Anesthesia' }, { ru: 'лечение под наркозом', ky: 'наркоз менен дарылоо', en: 'treatment under general anesthesia' }],
  ['KIDS_ZONE', { ru: 'Детям', ky: 'Балдарга', en: 'Kids' }, { ru: 'детская зона', ky: 'балдар бурчу', en: 'kids’ area' }],
]

/**
 * 4 плитки фактов в первом экране (как у olio.kg): врачи, годы работы (или оснащение), рабочие дни, оценка (или приёмы через
 * Tish). Только настоящие данные клиники; числа «доезжают» при появлении (меньше движения — сразу итог). Меньше двух — нет.
 */
export function ClinicStats({ d, lang }: { d: ClinicPage; lang: Lang }) {
  const t = TEXTS[lang]
  const [ref, seen] = useSeen<HTMLUListElement>('0px')
  const years = yearsSince(d.profile?.foundedYear)
  const tiles: { n?: number; dec?: number; text?: string; label: string }[] = []
  // Детская клиника (V310): «с N лет» — первой плиткой
  const from = audienceOf(d.profile) === 'KIDS' ? kidsFrom(d) : null
  if (from != null) tiles.push({ text: from === 0 ? '0+' : `${from}+`, label: t.kidsFrom })
  if (d.doctors.length) tiles.push({ n: d.doctors.length, label: t.doctors(d.doctors.length) })
  const equipment = EQUIPMENT.find(([code]) => d.profile?.amenities.includes(code as never))
  if (years) tiles.push({ n: years, label: t.years(years) })
  else if (equipment) tiles.push({ text: equipment[1][lang], label: equipment[2][lang] })
  if (d.hours?.days.length === 7) tiles.push({ text: t.everyDay, label: t.everyDaySub })
  else if (d.hours?.days.length) tiles.push({ text: daysText(d.hours.days, lang), label: `${d.hours.start.slice(0, 5).replace(/^0/, '')}–${d.hours.end.slice(0, 5)}` })
  if (d.rating?.average != null) tiles.push({ n: d.rating.average, dec: 1, label: t.rating(d.rating.count) })
  else if (d.visitsDone) tiles.push({ n: d.visitsDone, label: t.visits })
  if (tiles.length < 4 && d.visitsDone && d.rating?.average != null) tiles.push({ n: d.visitsDone, label: t.visits })
  if (tiles.length < 4 && years && equipment) tiles.push({ text: equipment[1][lang], label: equipment[2][lang] })
  if (tiles.length < 2) return null
  return (
    <ul className="cs-facts" aria-label={t.stats} ref={ref}>
      {tiles.slice(0, 4).map((tile) => (
        <li key={tile.label} className="cs-glass">
          <b className="num">{tile.n != null ? <CountUp value={tile.n} decimals={tile.dec ?? 0} start={seen} /> : tile.text}</b>
          <span>{tile.label}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * «О клинике» (как «Почему нас рекомендуют» у olio.kg): свой текст клиники или честный автотекст из её данных, рядом — фото
 * клиники; ниже — «Что есть в клинике» карточками-преимуществами (у наркоза/седации — «от N сом» из прайса, бренды имплантов).
 */
export function ClinicAbout({ d, lang, id, onBook }: { d: ClinicPage; lang: Lang; id: string; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const text = siteAbout(d, lang)
  const have = AMENITIES.filter((a) => d.profile?.amenities.includes(a.code) && !PAYMENT_AMENITIES.includes(a.code))
  const brands = d.profile?.implantBrands
  // Первое фото уже в первом экране — здесь следующие два, если фото хватает; своих нет — фото-примеры (lib/samplePhotos)
  const all = sitePhotos(d.photos, lang, audienceOf(d.profile) === 'KIDS').photos
  const photos = all.length >= 3 ? all.slice(1, 3) : all.slice(0, 2)
  if (!text && !have.length && !brands) return null
  return (
    <Band id={id} as="div" className="cs-about-band">
      {text && (
        <section className={`cs-about${photos.length ? ' with-photos' : ''}`} aria-labelledby="cs-about-title">
          <div className="cs-about-copy">
            <SectionHead id="cs-about-title" eyebrow={t.whyEyebrow} title={t.about} />
            <p className="cs-about-text">{text}</p>
            {onBook && <button type="button" className="btn primary cs-pill" onClick={onBook}>{t.book}</button>}
          </div>
          {photos.length > 0 && (
            <div className={`cs-about-photos n${photos.length}`}>
              {photos.map((p) => (
                <span key={p.id} className="cs-about-photo cs-glass">
                  <img src={p.url} srcSet={p.srcSet} sizes="(min-width: 1000px) 360px, 50vw" alt={photoAlt(p, lang, t.photo(all.indexOf(p) + 1, all.length))}
                    loading="lazy" decoding="async" />
                  {p.sample && <SampleBadge lang={lang} />}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
      {(have.length > 0 || brands) && (
        <section className="cs-amenities" aria-labelledby="cs-amenities-title">
          <h3 id="cs-amenities-title" className="cs-h3">{t.amenities}</h3>
          <ul className={`cs-tiles n${have.length}`}>
            {have.map((a) => (
              <li key={a.code} className="cs-glass">
                <span className="cs-tile-icon" aria-hidden="true">{a.icon}</span>
                <strong>{a[lang]}</strong>
                {(a.code === 'ANESTHESIA' || a.code === 'SEDATION') && d.anesthesiaFromSom != null && <span className="cs-tile-price">{t.from(som(d.anesthesiaFromSom))}</span>}
                {lang === 'ru' && a.hint && <span className="hint small">{a.hint}</span>}
              </li>
            ))}
          </ul>
          {brands && <p className="cs-brands"><span className="hint">{t.implants}:</span> {brands}</p>}
        </section>
      )}
    </Band>
  )
}

/** Значок раздела прайса на карточке услуги (фото услуг у клиник нет — «картинка» карточки из значка на мягком фоне). */
const GROUP_ICON: Record<ServiceGroup, string> = {
  EXAM: '🩺', HYGIENE: '🪥', THERAPY: '🦷', SURGERY: '🩹', PROSTHETICS: '👑', ORTHODONTICS: '😁', IMPLANTS: '🔩', AESTHETICS: '✨', KIDS: '🧸',
  XRAY: '🩻', OTHER: '➕',
}

/** Сколько карточек услуг сразу; остальные — под «Ещё». */
const CARDS = 8

/**
 * Услуги карточками (как у olio.kg): раздел прайса клиники — значок, название, сколько услуг и цена «от» (самая низкая в
 * разделе), две услуги для примера и «Записаться». Видно 8 разделов, остальные — «Ещё». Полный прайс — ниже, в «Цены».
 */
export function ClinicServiceCards({ d, lang, onBook }: { d: ClinicPage; lang: Lang; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const [all, setAll] = useState(false)
  const groups = groupServices(d.services)
  if (!groups.length) return null
  const shown = all ? groups : groups.slice(0, CARDS)
  const code = clinicCode()
  const webBooking = Boolean(d.bookingUrl) && !d.settingUp
  return (
    <Band id="uslugi" labelledBy="cs-cards-title">
      <SectionHead id="cs-cards-title" eyebrow={t.servicesEyebrow} title={t.services} lead={t.servicesLead} />
      <ul className="cs-cards">
        {shown.map(({ group, items }) => {
          const prices = items.map((s) => s.priceSom).filter((n): n is number => n != null && n > 0)
          return (
            <li key={group} className="cs-card cs-glass">
              <span className={`cs-card-art g-${group.toLowerCase()}`} aria-hidden="true">{GROUP_ICON[group]}</span>
              <div className="cs-card-body">
                <h3>{groupLabel(group, lang)}</h3>
                <p className="cs-card-meta">{t.servicesCount(items.length)}{prices.length > 0 && <> · <b className="nowrap">{t.from(som(Math.min(...prices)))}</b></>}</p>
                <p className="hint small cs-card-list">{items.slice(0, 3).map((s) => s.name).join(' · ')}</p>
                <div className="cs-card-actions">
                  {onBook && <button type="button" className="btn primary small" onClick={() => (webBooking ? bookGroup(group) : onBook())}>{t.bookShort}</button>}
                  {/* Есть страница услуги (/c/<код>/u/<раздел>) — «Подробнее»; нет («Другое») — к ценам ниже */}
                  {code && pageOfGroup(group) ? <a className="btn small" href={serviceUrl(code, pageOfGroup(group)!)}>{t.details} →</a> : (
                    <a className="btn small" href="#ceny" onClick={(e) => {
                      e.preventDefault()
                      document.getElementById('ceny')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
                    }}>{t.prices} →</a>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {groups.length > CARDS && (
        <button type="button" className="btn cs-pill cs-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t.less : t.moreServices(groups.length - CARDS)}</button>
      )}
      {code && <MorePanels code={code} lang={lang} others={clinicServicePages(d.services)} />}
    </Band>
  )
}

/** Сколько фото в галерее сразу (как room-тур olio.kg: 4 в ряд, два ряда); остальные — «ещё N фото» на последней плитке, листаются в полноэкранном просмотре. */
const MOSAIC = 8

/** Галерея помещений мозаикой (первое фото крупно): ленивая загрузка, по нажатию — во весь экран с листанием. */
export function ClinicGallery({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const t = TEXTS[lang]
  const { photos, sample } = sitePhotos(d.photos, lang, audienceOf(d.profile) === 'KIDS')
  const [open, setOpen] = useState<number | null>(null)
  const shown = photos.slice(0, MOSAIC)
  const rest = photos.length - shown.length
  const alt = (p: SitePhoto, i: number) => photoAlt(p, lang, t.photo(i + 1, photos.length))
  return (
    <Band id={id} labelledBy="cs-photos-title">
      {/* Примеры — не «наша клиника»: другой заголовок и строка, что это примеры */}
      {sample ? <SectionHead id="cs-photos-title" eyebrow={`${t.sampleEyebrow} · ${t.count(photos.length)}`} title={t.sampleTitle} lead={t.sampleLead} />
        : <SectionHead id="cs-photos-title" eyebrow={`${t.tourEyebrow} · ${t.count(photos.length)}`} title={t.photos} />}
      <ul className={`cs-gallery n${shown.length}`}>
        {shown.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(i)} aria-label={`${alt(p, i)} — открыть`}>
              <img src={p.url} srcSet={p.srcSet} sizes="(min-width: 640px) 25vw, 50vw" alt={alt(p, i)} loading="lazy" decoding="async" />
              {p.sample && <SampleBadge lang={lang} />}
              {p.caption && <span className="cs-gallery-caption">{p.caption}</span>}
              {rest > 0 && i === shown.length - 1 && <span className="cs-gallery-more">+{rest}<span>{t.more(rest)}</span></span>}
            </button>
          </li>
        ))}
      </ul>
      {/* Лицензии CC BY / CC BY-SA требуют указать авторов — строка под примерами со ссылкой на список */}
      {sample && <p className="cs-sample-credits hint small">{t.sampleCredits} <a href={`${import.meta.env.BASE_URL}samples/CREDITS.html`} target="_blank"
        rel="noopener noreferrer">{t.sampleAuthors}</a></p>}
      {open != null && <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} t={t} lang={lang} />}
    </Band>
  )
}

/** Плашка «Фото-пример» в углу фото: это не помещения клиники, а общий пример (lib/samplePhotos). */
export function SampleBadge({ lang }: { lang: Lang }) {
  return <span className="cs-sample-badge" aria-hidden="true">{SAMPLE_TEXTS[lang].badge}</span>
}

/** Полноэкранный просмотр с листанием (стрелки, пальцем, Esc) — и для сертификатов и наград (ClinicAwards). */
export function PhotoLightbox({ photos, index, onIndex, onClose, lang }: {
  photos: SitePhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void; lang: Lang
}) {
  return <Lightbox photos={photos} index={index} onIndex={onIndex} onClose={onClose} t={TEXTS[lang]} lang={lang} />
}

function Lightbox({ photos, index, onIndex, onClose, t, lang }: {
  photos: SitePhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void; t: (typeof TEXTS)['ru']; lang: Lang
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
      </figure>
      {n > 1 && <>
        <button type="button" className="cs-lightbox-nav prev" onClick={() => go(-1)} aria-label={t.prev}>‹</button>
        <button type="button" className="cs-lightbox-nav next" onClick={() => go(1)} aria-label={t.next}>›</button>
      </>}
    </div>
  )
}

/** Сколько отзывов видно в ленте на компьютере; больше — кнопка «Все отзывы · N» (сетка всех). */
const REVIEWS_IN_ROW = 3

function Stars({ n, label }: { n: number; label: string }) {
  return <span className="site-review-stars" role="img" aria-label={label}>{'★'.repeat(n)}<span className="off">{'★'.repeat(5 - n)}</span></span>
}

/**
 * Отзывы: слева крупно средняя оценка и полоски 5★…1★ (по присланным последним отзывам — так и подписано), справа — лента
 * карточек со звёздами, «✓ Проверенный визит» и ответом клиники; на телефоне листается пальцем, на компьютере — и стрелками.
 */
export function ClinicReviews({ reviews, rating, lang, id }: { reviews?: PublicReview[] | null; rating?: PublicRating | null; lang: Lang; id: string }) {
  const t = TEXTS[lang]
  const track = useRef<HTMLUListElement>(null)
  // «Все отзывы»: лента (карусель) → сетка всех присланных отзывов; на компьютере в ленте видно три
  const [all, setAll] = useState(false)
  if (!reviews?.length) return null
  const counts = starCounts(reviews)
  const max = Math.max(1, ...counts.map((c) => c.count))
  const scroll = (dir: number) => {
    const el = track.current
    if (!el) return
    el.scrollBy?.({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior: 'smooth' })
  }
  return (
    <Band id={id} labelledBy="site-reviews-title" className="cs-reviews-band">
      <SectionHead id="site-reviews-title" eyebrow={t.reviewsEyebrow} title={t.reviews}>
        {reviews.length > 1 && !all && (
          <div className="cs-arrows">
            <button type="button" className="cs-arrow" onClick={() => scroll(-1)} aria-label={t.prevReviews}>‹</button>
            <button type="button" className="cs-arrow" onClick={() => scroll(1)} aria-label={t.nextReviews}>›</button>
          </div>
        )}
      </SectionHead>
      <div className="cs-reviews">
        <div className="cs-score">
          {rating?.average != null && <>
            <p className="cs-score-big num">{lang === 'en' ? rating.average.toFixed(1) : averageText(rating.average)}<span> {t.of5}</span></p>
            <Stars n={Math.round(rating.average)} label={t.average(lang === 'en' ? rating.average.toFixed(1) : averageText(rating.average))} />
            <p className="hint small">{t.ratings(rating.count)}</p>
          </>}
          <ul className="cs-bars" aria-label={t.lastN(reviews.length)}>
            {counts.map((c) => (
              <li key={c.stars} aria-label={t.starsRow(c.stars, c.count)}>
                <span aria-hidden="true">{c.stars}★</span>
                <span className="cs-bar" aria-hidden="true"><span style={{ width: `${(c.count / max) * 100}%` }} /></span>
                <span className="num" aria-hidden="true">{c.count}</span>
              </li>
            ))}
          </ul>
          <p className="hint small">{t.lastN(reviews.length)}</p>
        </div>
        <ul className={`cs-review-track${all ? ' all' : ''}`} ref={track} id="cs-review-list">
          {reviews.map((r, i) => (
            <li key={`${r.visitedOn}-${i}`} className="cs-review">
              <div className="cs-review-top">
                <span className="cs-review-avatar" aria-hidden="true">{r.author.charAt(0)}</span>
                <span><strong>{r.author}</strong><span className="hint small">{reviewDate(r.visitedOn, lang)}</span></span>
              </div>
              <Stars n={r.rating} label={t.stars(r.rating)} />
              <p className="cs-review-text">{r.text}</p>
              <p className="cs-review-meta">
                <span className="site-badge ok" title={t.verifiedHint}>✓ {t.verified}</span>
                {r.doctorName && <span className="hint small">{t.doctor}: {r.doctorName}</span>}
              </p>
              {r.reply && (
                <div className="site-review-reply">
                  <p className="hint small">{t.reply}{r.repliedOn ? ` · ${reviewDate(r.repliedOn, lang)}` : ''}</p>
                  <p>{r.reply}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
        {reviews.length > REVIEWS_IN_ROW && (
          <button type="button" className="btn cs-pill cs-more" aria-expanded={all} aria-controls="cs-review-list" onClick={() => setAll(!all)}>
            {all ? t.fewerReviews : t.allReviews(reviews.length)}</button>
        )}
      </div>
    </Band>
  )
}

/** Частые вопросы клиники — аккордеоном с плавным раскрытием (их же видит Google в FAQPage). */
export function ClinicFaq({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const { faq } = siteTexts(d, lang)
  if (!faq.length) return null
  return (
    <Band id={id} labelledBy="cs-faq-title" narrow>
      <div className="cs-faq-layout">
        <SectionHead id="cs-faq-title" eyebrow={TEXTS[lang].faqEyebrow} title={TEXTS[lang].faq} />
        <div className="cs-faq">
          {faq.map((f) => (
            <details key={f.q} className="cs-glass"><summary>{f.q}</summary><div className="cs-faq-a"><p>{f.a}</p></div></details>
          ))}
        </div>
      </div>
    </Band>
  )
}

/**
 * «Как добраться и контакты» как у olio.kg (владелец, 2026-12-03): слева стеклянная карточка — кикер «Контакты», заголовок
 * «Нас легко найти», ориентир; строки с круглыми значками: адрес и «Маршрут», телефон крупно, часы короткими строками
 * (одинаковые дни — одной строкой) и «Сейчас открыто до …», оплата; внизу «Записаться онлайн» и круглые WhatsApp, Telegram,
 * Instagram — что есть у клиники. Справа — карта (ClinicMap): настоящая, если задана точка на карте, иначе схема.
 */
export function ClinicContacts({ d, lang, id, onBook }: { d: ClinicPage; lang: Lang; id: string; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const point = d.lat != null && d.lon != null && Number.isFinite(d.lat) && Number.isFinite(d.lon) ? { lat: d.lat, lon: d.lon } : null
  const gis = d.mapUrl ?? (point ? `https://2gis.kg/?m=${point.lon},${point.lat}/17` : null)
  const google = point ? `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lon}`
    : d.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.city, d.address].filter(Boolean).join(', '))}` : null
  const mapHref = gis ?? google
  const payments = AMENITIES.filter((a) => PAYMENT_AMENITIES.includes(a.code) && d.profile?.amenities.includes(a.code))
  const groups = hoursGroups(d.hours, lang)
  const state = openState(d.hours)
  const [phone, ...morePhones] = d.phones ?? []
  const wa = d.whatsapp ? waLink(d.whatsapp, t.waText) : null
  const socials = [
    wa && { href: wa, label: t.whatsapp, cls: 'wa', icon: <WaIcon /> },
    d.telegramUrl && { href: d.telegramUrl, label: 'Telegram', cls: 'tg', icon: <TgIcon /> },
    d.instagram && { href: d.instagram, label: 'Instagram', cls: 'ig', icon: <IgIcon /> },
  ].filter((x) => !!x)
  return (
    <Band id={id} labelledBy="cs-contacts-title">
      <div className="cs-contacts">
        <div className="cs-contacts-card cs-glass">
          <p className="cs-kicker cs-contacts-kicker">{t.contactsEyebrow}</p>
          <h2 id="cs-contacts-title">{t.contacts}</h2>
          {d.profile?.landmark && <p className="cs-contacts-lead">{d.profile.landmark}</p>}
          <ul className="cs-rows">
            {d.address && (
              <li>
                <span className="cs-row-ico"><PinIcon /></span>
                <div className="cs-row-main"><strong className="cs-address">{d.address}</strong>{d.city && <span className="cs-row-sub">{d.city}</span>}</div>
                {mapHref && <a className="btn cs-route" href={mapHref} target="_blank" rel="noopener noreferrer">{t.route}</a>}
              </li>
            )}
            {phone && (
              <li>
                <span className="cs-row-ico"><PhoneLineIcon /></span>
                <div className="cs-row-main">
                  <a className="cs-tel num nowrap" href={`tel:+${phone}`} onClick={inTelegram(`tel:+${phone}`)} aria-label={`${t.call} ${formatPhone(phone)}`}>{formatPhone(phone)}</a>
                  {morePhones.map((p) => <a key={p} className="cs-tel-more num nowrap" href={`tel:+${p}`} onClick={inTelegram(`tel:+${p}`)} aria-label={`${t.call} ${formatPhone(p)}`}>{formatPhone(p)}</a>)}
                  <span className="cs-row-sub">{d.whatsapp === phone ? t.callsWa : t.calls}</span>
                </div>
              </li>
            )}
            {groups.length > 0 && (
              <li>
                <span className="cs-row-ico"><ClockIcon /></span>
                <div className="cs-row-main" aria-label={t.hours}>
                  {groups.map((g) => (
                    <span key={g.days} className={['cs-hours-line', g.time ? null : 'off', g.today && groups.length > 1 ? 'today' : null].filter(Boolean).join(' ')}
                      aria-current={g.today && groups.length > 1 ? 'date' : undefined}>
                      {g.days}: <span className="num">{g.time ?? t.dayOff}</span>
                      {g.today && groups.length > 1 && <span className="cs-today">{t.today}</span>}
                    </span>
                  ))}
                  {state && <span className={`cs-open ${state.open ? 'is-open' : 'is-closed'}`}><span className="cs-open-dot" aria-hidden="true" />{openText(state, lang)}</span>}
                </div>
              </li>
            )}
            {payments.length > 0 && (
              <li>
                <span className="cs-row-ico"><CardIcon /></span>
                <div className="cs-row-main"><span className="cs-payments"><span className="hint">{t.payments}:</span> {[t.cash, ...payments.map((a) => a[lang])].join(' · ')}</span></div>
              </li>
            )}
          </ul>
          {(onBook || socials.length > 0) && (
            <div className="cs-contacts-cta">
              {onBook && <button type="button" className="btn primary cs-pill cs-book-wide" onClick={onBook}>{t.bookOnline}</button>}
              {socials.length > 0 && (
                <div className="cs-socials">
                  {socials.map((x) => (
                    <a key={x.cls} className={`cs-social ${x.cls}`} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label} title={x.label}
                      onClick={x.cls === 'ig' ? undefined : inTelegram(x.href)}>{x.icon}</a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <ClinicMap point={point} href={mapHref} openLabel={gis ? t.gis : t.google} title={t.mapTitle(d.name ?? '')} hint={t.mapHint} />
      </div>
    </Band>
  )
}
