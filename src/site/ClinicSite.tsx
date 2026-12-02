import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'

import { SiteHeader } from './SiteHeader'
import { clinicCode, getJson, initials, channelSlug, promoCode, useSiteLang, withChannel, withPromo, type ClinicPage, type SiteDoctor } from './web'
import { Loading } from '../layout/Loading'
import { RatingBadge, ReviewList } from './Reviews'
import { VERIFIED_TEXTS } from '../lib/verified'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { ClinicBooking } from './ClinicBooking'
import { ClinicPrices } from './ClinicPrices'
import { ClinicAbout, ClinicAmenities, ClinicContacts, ClinicFaq, ClinicGallery, ClinicStats } from './ClinicSections'
import { autoAbout, childrenBadge, clinicTitle, hoursLine, PAYMENT_AMENITIES, siteTexts } from '../lib/clinicSite'
import './clinicSite.css'

export { InAppHint } from './ClinicBooking'

// Форма записи на сайте — отдельным чанком: страницу клиники открывают с телефона, а форма нужна не всем
const WebBooking = lazy(() => import('./WebBooking'))

/** Открыта форма записи на сайте: адрес /c/<код>#book — можно дать ссылкой, «Назад» в браузере её закрывает. */
function useBookHash(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(() => window.location.hash === '#book')
  useEffect(() => {
    const sync = () => setOpen(window.location.hash === '#book')
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  const show = () => {
    window.history.pushState({ fromPage: true }, '', '#book')
    setOpen(true)
    window.scrollTo?.({ top: 0 })
  }
  const hide = () => {
    // Открыли кнопкой на этой странице — шаг назад в истории; пришли сразу по ссылке с #book — убрать #book
    if ((window.history.state as { fromPage?: boolean } | null)?.fromPage) window.history.back()
    else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      setOpen(false)
    }
  }
  return [open, show, hide]
}

const TEXTS = {
  ru: {
    title: 'Стоматология', tagline: 'Запишитесь онлайн за минуту — бот напомнит о приёме 😊', book: 'Записаться онлайн', bookShort: 'Записаться',
    settingUp: '🛠 Клиника ещё настраивается — запись скоро.', toCatalog: 'Клиники Tish',
    back: 'Назад', map: 'Открыть в 2ГИС', doctors: 'Врачи', reviews: 'Отзывы', contacts: 'Как добраться', booking: 'Запись',
    services: 'Услуги', sections: 'Разделы страницы', about: 'О клинике', photos: 'Фото', faq: 'Вопросы', methods: 'Методики и возраст пациентов',
    waText: 'Здравствуйте! Хочу записаться на приём 🦷', whatsapp: 'Написать в WhatsApp', call: 'Позвонить',
    error: 'Не удалось загрузить страницу — обновите её через минуту.', loading: 'Загрузка…',
    profile: 'Профиль врача', bookDoctor: 'Записаться к врачу',
    experience: (n: number) => `опыт ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'год' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'года' : 'лет'}`,
  },
  ky: {
    title: 'Стоматология', tagline: 'Бир мүнөттө онлайн жазылыңыз — бот кабыл алуу тууралуу эскертет 😊', book: 'Онлайн жазылуу', bookShort: 'Жазылуу',
    settingUp: '🛠 Клиника азыр даярдалып жатат — жазылуу жакында ачылат.', toCatalog: 'Tish клиникалары',
    back: 'Артка', map: '2ГИСте ачуу', doctors: 'Дарыгерлер', reviews: 'Пикирлер', contacts: 'Кантип жетүү', booking: 'Жазылуу',
    services: 'Кызматтар', sections: 'Барактын бөлүмдөрү', about: 'Клиника жөнүндө', photos: 'Сүрөттөр', faq: 'Суроолор', methods: 'Ыкмалар жана бейтаптардын жашы',
    waText: 'Саламатсызбы! Кабыл алууга жазылгым келет 🦷', whatsapp: 'WhatsApp’ка жазуу', call: 'Чалуу',
    error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    profile: 'Дарыгердин профили', bookDoctor: 'Дарыгерге жазылуу',
    experience: (n: number) => `тажрыйбасы ${n} жыл`,
  },
}

type Texts = (typeof TEXTS)['ru']

export function LangSwitch({ lang, onChange }: { lang: 'ru' | 'ky'; onChange: (l: 'ru' | 'ky') => void }) {
  return (
    <div className="lang-switch" role="group" aria-label="Тил / Язык">
      <button type="button" aria-pressed={lang === 'ru'} onClick={() => onChange('ru')}>Русский</button>
      <button type="button" aria-pressed={lang === 'ky'} onClick={() => onChange('ky')}>Кыргызча</button>
    </div>
  )
}

/** Виден ли элемент на экране (IntersectionObserver; нет его — «не виден»): прятать плавающую кнопку у блока записи. */
function useVisible(ref: React.RefObject<HTMLElement | null>, ready: boolean): boolean {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), { rootMargin: '0px 0px -10% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, ready])
  return visible
}

/** Плавно к разделу без записи в историю: «Назад» в браузере уводит со страницы, а не по якорям. */
function scrollToSection(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

/**
 * Страница клиники для пациентов (/c/<код>) — одностраничный сайт клиники: первый экран с записью, «О клинике», услуги и
 * цены, врачи, отзывы, как добраться и блок онлайн-записи; навигация по разделам и плавающая «Записаться» на телефоне.
 * Без входа: только то, что клиника сама выложила для пациентов.
 */
export function ClinicSite() {
  const [lang, setLang] = useSiteLang()
  const t = TEXTS[lang]
  const [state, setState] = useState<{ data: ClinicPage | null; failed: boolean }>({ data: null, failed: false })
  const [booking, showBooking, hideBooking] = useBookHash()
  const heroRef = useRef<HTMLElement>(null)
  const bookingRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const code = clinicCode()
    void getJson<ClinicPage>(code ? `/web/clinic?code=${encodeURIComponent(code)}` : '/web/clinic').then(({ status, data }) => {
      // Нет такой клиники (старая или неверная ссылка) — общий каталог, а не пустая страница
      if (status === 404) window.location.replace('/clinics')
      else setState({ data, failed: !data })
    })
  }, [])
  const d = state.data
  const ready = Boolean(d) && !booking
  const heroVisible = useVisible(heroRef, ready)
  const bookingVisible = useVisible(bookingRef, ready)
  useEffect(() => {
    // Как в <title> от nginx (SeoController бэкенда): поисковик видит одно и то же до и после JS
    if (d) document.title = d.name ? clinicTitle(d.name, d.city) : TEXTS.ru.title
  }, [d])
  const header = <SiteHeader back={t.toCatalog} home="/clinics"><LangSwitch lang={lang} onChange={setLang} /></SiteHeader>
  if (state.failed) return <main className="site-page">{header}<p className="site-message">{t.error}</p></main>
  if (!d) return <main className="site-page">{header}<Loading className="site-message" text={t.loading} /></main>
  const name = d.name || t.title
  // Ссылка из рекламы с ?promo=КОД — бот получит код вместе с клиникой и подставит его в форму записи
  const promo = promoCode()
  // Ссылка с меткой канала (?from=instagram) — бот запомнит канал, а форма записи передаст его сама (V232)
  const telegramUrl = withChannel(withPromo(d.telegramUrl, promo), channelSlug())
  if (booking && d.bookingUrl) {
    return (
      <main className="site-page">
        <SiteHeader back={t.back}><LangSwitch lang={lang} onChange={setLang} /></SiteHeader>
        <h1>{name}</h1>
        <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
          <WebBooking code={clinicCode()} lang={lang} onClose={hideBooking} />
        </Suspense>
      </main>
    )
  }
  const online = !d.settingUp && Boolean(d.bookingUrl || telegramUrl)
  // «Записаться онлайн»: есть форма на сайте — сразу она; нет — к блоку записи (Telegram, WhatsApp)
  const book = () => (d.bookingUrl && !d.settingUp ? showBooking() : scrollToSection('zapis'))
  const wa = d.whatsapp ? `https://wa.me/${d.whatsapp}?text=${encodeURIComponent(t.waText)}` : null
  const hasReviews = (d.reviews?.length ?? 0) > 0
  const p = d.profile
  // Слоган и вопросы: свои или стандартные с сервера на языке страницы; убраны нарочно — нет
  const texts = siteTexts(d, lang, t.tagline)
  const hasAmenities = Boolean(p?.implantBrands) || (p?.amenities ?? []).some((a) => !PAYMENT_AMENITIES.includes(a))
  const sections = ([
    [Boolean(p?.about ?? autoAbout(d, lang)), 'o-klinike', t.about],
    [d.services.length > 0, 'uslugi', t.services],
    [d.doctors.length > 0, 'vrachi', t.doctors],
    [(d.photos?.length ?? 0) > 0, 'foto', t.photos],
    [hasReviews, 'otzyvy', t.reviews],
    [texts.faq.length > 0, 'voprosy', t.faq],
    [true, 'kontakty', t.contacts],
    [true, 'zapis', t.booking],
  ] as [boolean, string, string][]).filter(([on]) => on).map(([, id, text]) => [id, text] as [string, string])
  return (
    <main className="site-page wide clinic-site">
      {header}
      <header className="cs-hero" ref={heroRef}>
        <img className="cs-logo" src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={84} height={80} />
        <div className="cs-hero-text">
          <h1>{name}</h1>
          {d.settingUp ? <p role="status">{t.settingUp}</p> : texts.slogan && <p className="cs-slogan">{texts.slogan}</p>}
          <div className="cs-hero-facts">
            <RatingBadge rating={d.rating} lang={lang} className="site-hero-rating" />
            {/* «✓ Проверена Tish» (V284) — здесь места хватает: подсказка текстом, не только во всплывающей подписи */}
            {d.verified && <p className="site-verified"><VerifiedBadge lang={lang} className="site-badge verified" /> <span className="hint small">{VERIFIED_TEXTS[lang].hint}</span></p>}
          </div>
          {d.address && <p className="cs-hero-address">📍 {d.address}</p>}
          {hoursLine(d.hours, lang) && <p className="cs-hero-address">🕘 {hoursLine(d.hours, lang)}</p>}
          <div className="cs-hero-actions">
            {online && <button type="button" className="btn primary" onClick={book}>🗓 {t.book}</button>}
            {telegramUrl && <a className="btn" href={telegramUrl} target="_blank" rel="noopener noreferrer">Telegram</a>}
            {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
          </div>
        </div>
      </header>
      <SectionNav sections={sections} label={t.sections} />
      <ClinicStats d={d} lang={lang} />
      <ClinicAbout d={d} lang={lang} id="o-klinike" />
      {hasAmenities && <ClinicAmenities d={d} lang={lang} id="v-klinike" />}
      <ClinicPrices page={d} code={clinicCode()} lang={lang} id="uslugi" />
      {d.doctors.length > 0 && (
        <section className="site-card cs-section" id="vrachi" aria-labelledby="cs-doctors-title">
          <h2 id="cs-doctors-title">{t.doctors}</h2>
          <div className="cs-doctors">
            {d.doctors.map((doc) => <DoctorCard key={doc.id ?? doc.fullName} doc={doc} t={t} lang={lang} bookingUrl={d.settingUp ? null : d.bookingUrl} />)}
          </div>
        </section>
      )}
      <ClinicGallery d={d} lang={lang} id="foto" />
      {hasReviews && <div id="otzyvy" className="cs-anchor"><ReviewList reviews={d.reviews} rating={d.rating} lang={lang} /></div>}
      <ClinicFaq d={d} lang={lang} id="voprosy" />
      <ClinicContacts d={d} lang={lang} id="kontakty" />
      <ClinicBooking ref={bookingRef} lang={lang} bookingUrl={d.settingUp ? null : d.bookingUrl} telegramUrl={d.settingUp ? null : telegramUrl}
        settingUp={d.settingUp} phones={d.phones} whatsapp={d.whatsapp} promo={promo} onBook={showBooking} />
      <footer className="site-footer">© {new Date().getFullYear()} {name} · <a href="/clinics">{t.toCatalog}</a></footer>
      {online && (
        <div className={`cs-sticky${heroVisible || bookingVisible ? ' hidden' : ''}`} aria-hidden={heroVisible || bookingVisible}>
          <button type="button" className="btn primary" tabIndex={heroVisible || bookingVisible ? -1 : 0} onClick={book}>🗓 {t.bookShort}</button>
        </div>
      )}
    </main>
  )
}

/** Чипы разделов под шапкой: на телефоне — лента с прокруткой вбок, на компьютере — ряд; липнут к верху. */
function SectionNav({ sections, label }: { sections: [string, string][]; label: string }) {
  return (
    <nav className="cs-nav" aria-label={label}>
      {sections.map(([id, text]) => (
        <a key={id} href={`#${id}`} onClick={(e) => {
          e.preventDefault()
          scrollToSection(id)
        }}>{text}</a>
      ))}
    </nav>
  )
}

/** Карточка врача: фото, специализация и опыт, рейтинг, ссылка на профиль и «Записаться к врачу» (форма с этим врачом). */
function DoctorCard({ doc, t, lang, bookingUrl, children }: { doc: SiteDoctor; t: Texts; lang: 'ru' | 'ky'; bookingUrl?: string | null; children?: ReactNode }) {
  // Профиль врача (V282): специализация, опыт, языки, рейтинг — и ссылка на его страницу
  const facts = [doc.specialty, doc.experienceYears ? t.experience(doc.experienceYears) : null].filter(Boolean).join(' · ')
  const kids = childrenBadge(doc.childrenFrom, lang)
  const bookHref = bookingUrl && doc.id != null ? bookingUrl.replace('#book', `${bookingUrl.includes('?') ? '&' : '?'}doctor=${doc.id}#book`) : null
  return (
    <article className="cs-doctor">
      <div className="site-doctor">
        {doc.photoUrl ? <img src={doc.photoUrl} alt="" width={64} height={64} loading="lazy" /> : <span className="initials" aria-hidden="true">{initials(doc.fullName)}</span>}
        <span><strong>{doc.pageUrl ? <a href={doc.pageUrl}>{doc.fullName}</a> : doc.fullName}</strong>{facts && <span className="hint">{facts}</span>}
          <RatingBadge rating={doc.rating} lang={lang} /></span>
      </div>
      {(kids || (doc.methods?.length ?? 0) > 0) && (
        <ul className="cs-doctor-tags" aria-label={t.methods}>
          {kids && <li className="kids">{kids}</li>}
          {doc.methods?.map((m) => <li key={m}>{m}</li>)}
        </ul>
      )}
      {doc.about && <p className="hint cs-doctor-about">{doc.about}</p>}
      {children}
      <div className="cs-doctor-actions">
        {bookHref && <a className="btn primary" href={bookHref}>{t.bookDoctor}</a>}
        {doc.pageUrl && <a className="btn" href={doc.pageUrl}>{t.profile} ›</a>}
      </div>
    </article>
  )
}
