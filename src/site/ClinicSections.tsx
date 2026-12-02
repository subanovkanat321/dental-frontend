import { useEffect, useRef, useState } from 'react'

import { ContactLinks } from '../lib/ContactLinks'
import { AMENITIES, autoAbout, PAYMENT_AMENITIES, siteTexts, yearsSince, yearsWord } from '../lib/clinicSite'
import type { ClinicPage } from './web'

/**
 * Разделы страницы клиники как сайта (V291 бэкенда): плитки «заслуги», «О клинике», «Что есть в клинике», фото помещений с
 * полноэкранным просмотром, частые вопросы, «Как добраться и контакты». Только то, что клиника выложила сама; числа — из
 * базы (сервер), без выдумок.
 */
type Lang = 'ru' | 'ky'

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const
const DAY_NAMES: Record<Lang, string[]> = {
  ru: ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'],
  ky: ['Дүйшөмбү', 'Шейшемби', 'Шаршемби', 'Бейшемби', 'Жума', 'Ишемби', 'Жекшемби'],
}

const TEXTS = {
  ru: {
    years: (n: number) => `${yearsWord(n)} работы`, doctors: (n: number): string => (n % 10 === 1 && n % 100 !== 11 ? 'врач' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'врача' : 'врачей'),
    rating: (n: number) => `оценка · ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'отзыв' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'отзыва' : 'отзывов'}`,
    visits: 'приёмов через Tish', everyDay: 'Без выходных', everyDaySub: 'работаем каждый день',
    about: 'О клинике', amenities: 'Что есть в клинике', implants: 'Импланты', from: (n: string) => `от ${n} сом`,
    photos: 'Какая она — наша клиника', photo: (i: number, n: number) => `Фото ${i} из ${n}`, close: 'Закрыть', prev: 'Предыдущее', next: 'Следующее',
    faq: 'Частые вопросы', contacts: 'Как добраться и контакты', landmark: 'Ориентир', hours: 'Часы работы', dayOff: 'выходной',
    gis: '2ГИС', google: 'Google Карты', payments: 'Оплата', cash: 'Наличные', waText: 'Здравствуйте! Хочу записаться на приём 🦷',
    call: 'Позвонить', whatsapp: 'Написать в WhatsApp',
  },
  ky: {
    years: () => 'жыл иштейбиз', doctors: () => 'дарыгер', rating: (n: number) => `баа · ${n} пикир`,
    visits: 'Tish аркылуу кабыл алуу', everyDay: 'Дем алышсыз', everyDaySub: 'күн сайын иштейбиз',
    about: 'Клиника жөнүндө', amenities: 'Клиникада эмне бар', implants: 'Импланттар', from: (n: string) => `${n} сомдон баштап`,
    photos: 'Биздин клиника кандай', photo: (i: number, n: number) => `${n} сүрөттүн ${i}-сү`, close: 'Жабуу', prev: 'Мурунку', next: 'Кийинки',
    faq: 'Көп берилүүчү суроолор', contacts: 'Кантип жетүү жана байланыш', landmark: 'Белги', hours: 'Иш убактысы', dayOff: 'дем алыш',
    gis: '2ГИС', google: 'Google Карталар', payments: 'Төлөм', cash: 'Накталай', waText: 'Саламатсызбы! Кабыл алууга жазылгым келет 🦷',
    call: 'Чалуу', whatsapp: 'WhatsApp’ка жазуу',
  },
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/** Плитки-цифры под первым экраном: только настоящие числа; нечего показать — плиток нет. */
export function ClinicStats({ d, lang }: { d: ClinicPage; lang: Lang }) {
  const t = TEXTS[lang]
  const years = yearsSince(d.profile?.foundedYear)
  const tiles: [string, string][] = []
  if (years) tiles.push([String(years), t.years(years)])
  if (d.doctors.length) tiles.push([String(d.doctors.length), t.doctors(d.doctors.length)])
  if (d.rating?.average != null) tiles.push([new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1 }).format(d.rating.average), t.rating(d.rating.count)])
  if (d.visitsDone) tiles.push([som(d.visitsDone), t.visits])
  if (d.hours?.days.length === 7) tiles.push([t.everyDay, t.everyDaySub])
  if (tiles.length < 2) return null
  return (
    <ul className="cs-stats" aria-label={lang === 'ru' ? 'Клиника в цифрах' : 'Клиника сандар менен'}>
      {tiles.map(([n, label]) => <li key={label}><b>{n}</b><span>{label}</span></li>)}
    </ul>
  )
}

/** «О клинике»: свой текст клиники; не написала — короткий честный автотекст из её данных (адрес, врачи, часы, запись). */
export function ClinicAbout({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const text = d.profile?.about ?? autoAbout(d, lang)
  if (!text) return null
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-about-title">
      <h2 id="cs-about-title">{TEXTS[lang].about}</h2>
      <p className="cs-about-text">{text}</p>
    </section>
  )
}

/** «Что есть в клинике» — бейджи; у наркоза/седации — «от N сом» из прайса; бренды имплантов строкой. */
export function ClinicAmenities({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const t = TEXTS[lang]
  const have = AMENITIES.filter((a) => d.profile?.amenities.includes(a.code) && !PAYMENT_AMENITIES.includes(a.code))
  const brands = d.profile?.implantBrands
  if (!have.length && !brands) return null
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-amenities-title">
      <h2 id="cs-amenities-title">{t.amenities}</h2>
      <ul className="cs-badges">
        {have.map((a) => (
          <li key={a.code}><span aria-hidden="true">{a.icon}</span> <span>{a[lang]}
            {(a.code === 'ANESTHESIA' || a.code === 'SEDATION') && d.anesthesiaFromSom != null && <b className="nowrap"> · {t.from(som(d.anesthesiaFromSom))}</b>}
            {lang === 'ru' && a.hint && <span className="hint small"> — {a.hint}</span>}</span></li>
        ))}
      </ul>
      {brands && <p className="cs-brands"><span className="hint">{t.implants}:</span> {brands}</p>}
    </section>
  )
}

/** Галерея помещений: ленивая загрузка, по нажатию — во весь экран с листанием (стрелки, свайп, клавиши). */
export function ClinicGallery({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const t = TEXTS[lang]
  const photos = d.photos ?? []
  const [open, setOpen] = useState<number | null>(null)
  if (!photos.length) return null
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-photos-title">
      <h2 id="cs-photos-title">{t.photos}</h2>
      <ul className="cs-gallery">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(i)} aria-label={`${p.caption ?? t.photo(i + 1, photos.length)} — открыть`}>
              <img src={p.url} alt={p.caption ?? t.photo(i + 1, photos.length)} loading="lazy" decoding="async" />
            </button>
            {p.caption && <span className="cs-gallery-caption">{p.caption}</span>}
          </li>
        ))}
      </ul>
      {open != null && <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} t={t} />}
    </section>
  )
}

function Lightbox({ photos, index, onIndex, onClose, t }: {
  photos: NonNullable<ClinicPage['photos']>; index: number; onIndex: (i: number) => void; onClose: () => void; t: (typeof TEXTS)['ru']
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
    <div className="cs-lightbox" role="dialog" aria-modal="true" aria-label={p.caption ?? t.photo(index + 1, n)} tabIndex={-1} ref={ref}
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
        <img src={p.url} alt={p.caption ?? t.photo(index + 1, n)} />
        <figcaption>{p.caption ? `${p.caption} · ` : ''}{index + 1} / {n}</figcaption>
      </figure>
      {n > 1 && <>
        <button type="button" className="cs-lightbox-nav prev" onClick={() => go(-1)} aria-label={t.prev}>‹</button>
        <button type="button" className="cs-lightbox-nav next" onClick={() => go(1)} aria-label={t.next}>›</button>
      </>}
    </div>
  )
}

/** Частые вопросы клиники — раскрывающимися строками (их же видит Google в FAQPage). */
export function ClinicFaq({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const { faq } = siteTexts(d, lang)
  if (!faq.length) return null
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-faq-title">
      <h2 id="cs-faq-title">{TEXTS[lang].faq}</h2>
      <div className="cs-faq">
        {faq.map((f) => (
          <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>
        ))}
      </div>
    </section>
  )
}

/** «Как добраться и контакты»: адрес и ориентир, 2ГИС и Google Карты, часы по дням, оплата, телефоны и WhatsApp. */
export function ClinicContacts({ d, lang, id }: { d: ClinicPage; lang: Lang; id: string }) {
  const t = TEXTS[lang]
  const point = d.lat != null && d.lon != null ? `${d.lat},${d.lon}` : null
  const gis = d.mapUrl ?? (point ? `https://2gis.kg/?m=${d.lon},${d.lat}/17` : null)
  const google = point ? `https://www.google.com/maps/search/?api=1&query=${point}`
    : d.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.city, d.address].filter(Boolean).join(', '))}` : null
  const payments = AMENITIES.filter((a) => PAYMENT_AMENITIES.includes(a.code) && d.profile?.amenities.includes(a.code))
  const hours = d.hours
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-contacts-title">
      <h2 id="cs-contacts-title">{t.contacts}</h2>
      <div className="cs-contacts">
        <div className="cs-contacts-where">
          {d.address && <p className="site-address">📍 {d.address}</p>}
          {d.profile?.landmark && <p className="cs-landmark"><span className="hint">{t.landmark}:</span> {d.profile.landmark}</p>}
          {(gis || google) && (
            <div className="cs-map-buttons">
              {gis && <a className="btn" href={gis} target="_blank" rel="noopener noreferrer">🗺 {t.gis}</a>}
              {google && <a className="btn" href={google} target="_blank" rel="noopener noreferrer">📍 {t.google}</a>}
            </div>
          )}
          {payments.length > 0 && (
            <p className="cs-payments"><span className="hint">{t.payments}:</span> {[t.cash, ...payments.map((a) => a[lang])].join(' · ')}</p>
          )}
          <div className="site-actions"><ContactLinks className={null} phones={d.phones} whatsapp={d.whatsapp} waText={t.waText} texts={t} /></div>
        </div>
        {hours && hours.days.length > 0 && (
          <div className="cs-hours">
            <h3>{t.hours}</h3>
            <dl>
              {DAYS.map((day, i) => (
                <div key={day} className={hours.days.includes(day) ? '' : 'off'}>
                  <dt>{DAY_NAMES[lang][i]}</dt>
                  <dd className="num">{hours.days.includes(day) ? `${hours.start.slice(0, 5)}–${hours.end.slice(0, 5)}` : t.dayOff}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  )
}
