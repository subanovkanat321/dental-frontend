import { Fragment, lazy, Suspense, useEffect, useRef, useState } from 'react'

import { LangSwitch } from './LangSwitch'
import { SiteHeader } from './SiteHeader'
import { Festive } from '../lib/Festive'
import { languagesText, speaksMore } from '../lib/doctorLanguages'
import { clinicCode, getJson, initials, channelSlug, promoCode, useSiteLang, withChannel, withPromo, type ClinicPage, type SiteDoctor, type SiteLang } from './web'
import { cityName } from '../lib/clinicSearch'
import { Loading } from '../layout/Loading'
import { RatingBadge } from './Reviews'
import { VERIFIED_TEXTS } from '../lib/verified'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { ClinicBooking } from './ClinicBooking'
import { ClinicPrices } from './ClinicPrices'
import { ClinicTreat3d } from './ClinicTreat3d'
import { ClinicWorks } from './ClinicWorks'
import { ClinicWhy } from './ClinicExtras'
import { ClinicFirstVisit, KidsFromNote } from './ClinicKids'
import { Band, ClinicAbout, ClinicContacts, ClinicFaq, ClinicGallery, ClinicReviews, ClinicServiceCards, ClinicStats, SampleBadge, SectionHead } from './ClinicSections'
import { photoAlt, sitePhotos } from '../lib/samplePhotos'
import { DoctorArt } from '../lib/DoctorArt'
import { ClinicFooter, ContactWidget, IgIcon } from './ClinicContact'
import { useActiveSection, useReveal } from './motion'
import type { FreeWindow } from './FreeToday'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { brandInitial, nameSize, siteAbout, sloganParts, childrenBadge, clinicTitle, doctorShort, openState, openText, PAYMENT_AMENITIES, audienceOf, siteColorSuffix, siteTexts } from '../lib/clinicSite'
import { waLink } from '../lib/phone'
// Сайт клиники — один шрифт и плотные заголовки 700 (как olio.kg); файл шрифта грузится, только когда он нужен странице
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/latin-700.css'
import './clinicSite.css'
import { tidyRole } from './tidyRole'
import { ClinicAwards } from './ClinicAwards'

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
    services: 'Услуги', sections: 'Разделы страницы', about: 'О клинике', photos: 'Фото', awards: 'Сертификаты', faq: 'Вопросы', methods: 'Методики и возраст пациентов',
    waText: 'Здравствуйте! Хочу записаться на приём 🦷', whatsapp: 'Написать в WhatsApp', call: 'Позвонить',
    error: 'Не удалось загрузить страницу — обновите её через минуту.', loading: 'Загрузка…',
    profile: 'Профиль врача', bookDoctor: 'Записаться к врачу',
    experience: (n: number) => `опыт ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'год' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'года' : 'лет'}`,
    expShort: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'год' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'года' : 'лет'} опыта`,
    kicker: (city?: string | null) => (city ? `Стоматология · ${city}` : 'Стоматология'),
    kidsKicker: (city?: string | null) => (city ? `Детская стоматология · ${city}` : 'Детская стоматология'), firstVisit: 'Первый визит',
    free: 'Ближайшее свободное время', freeToday: 'Свободно сегодня', freeTomorrow: 'Свободно завтра', freeAt: 'в', freeWith: 'у',
    freeBook: 'Записаться на это время', doctorsEyebrow: 'Команда клиники', doctorsSub: 'Выберите врача — запись сразу к нему.',
    promo: (code: string) => `Промокод ${code} — скидка по акции клиники. Он сам подставится в запись, а скидку применят на приёме.`,
    promoTitle: 'Акция клиники', more: 'Ещё', min: 'мин',
    prices: 'Цены', waClinic: 'WhatsApp клиники', formTitle: 'Онлайн-запись', formSub: 'Выберите нажатием — набрать нужно только имя и телефон',
    details: 'Подробнее', doctorsLead: 'Врачи клиники — выберите своего, запись сразу к нему.', home: 'Главная',
    team: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'врач' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'врача' : 'врачей'}`,
    teamSub: 'запись к любому онлайн',
    bookWith: (name: string) => `Записаться к ${name}`,
  },
  ky: {
    title: 'Стоматология', tagline: 'Бир мүнөттө онлайн жазылыңыз — бот кабыл алуу тууралуу эскертет 😊', book: 'Онлайн жазылуу', bookShort: 'Жазылуу',
    settingUp: '🛠 Клиника азыр даярдалып жатат — жазылуу жакында ачылат.', toCatalog: 'Tish клиникалары',
    back: 'Артка', map: '2ГИСте ачуу', doctors: 'Дарыгерлер', reviews: 'Пикирлер', contacts: 'Кантип жетүү', booking: 'Жазылуу',
    services: 'Кызматтар', sections: 'Барактын бөлүмдөрү', about: 'Клиника жөнүндө', photos: 'Сүрөттөр', awards: 'Сертификаттар', faq: 'Суроолор', methods: 'Ыкмалар жана бейтаптардын жашы',
    waText: 'Саламатсызбы! Кабыл алууга жазылгым келет 🦷', whatsapp: 'WhatsApp’ка жазуу', call: 'Чалуу',
    error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    profile: 'Дарыгердин профили', bookDoctor: 'Дарыгерге жазылуу',
    experience: (n: number) => `тажрыйбасы ${n} жыл`,
    expShort: (n: number) => `${n} жыл тажрыйба`,
    kicker: (city?: string | null) => (city ? `Стоматология · ${city}` : 'Стоматология'),
    kidsKicker: (city?: string | null) => (city ? `Балдар стоматологиясы · ${city}` : 'Балдар стоматологиясы'), firstVisit: 'Биринчи келүү',
    free: 'Жакынкы бош убакыт', freeToday: 'Бүгүн бош', freeTomorrow: 'Эртең бош', freeAt: 'саат', freeWith: 'дарыгер:',
    freeBook: 'Ушул убакытка жазылуу', doctorsEyebrow: 'Клиниканын командасы', doctorsSub: 'Дарыгерди тандаңыз — ошол замат ага жазыласыз.',
    promo: (code: string) => `${code} промокоду — клиниканын акциясы боюнча арзандатуу. Жазылууда өзү коюлат, арзандатууну кабыл алууда колдонушат.`,
    promoTitle: 'Клиниканын акциясы', more: 'Дагы', min: 'мүн',
    prices: 'Баалар', waClinic: 'Клиниканын WhatsApp’ы', formTitle: 'Онлайн жазылуу', formSub: 'Басып тандаңыз — атыңызды жана телефонуңузду гана жазасыз',
    details: 'Кененирээк', doctorsLead: 'Клиниканын дарыгерлери — өзүңүздүкүн тандаңыз, ошол замат ага жазыласыз.', home: 'Башкы',
    team: (n: number) => `${n} дарыгер`,
    teamSub: 'каалаганына онлайн жазылуу',
    bookWith: (name: string) => `Жазылуу: ${name}`,
  },
  en: {
    title: 'Dental clinic', tagline: 'Book online in a minute — the bot will remind you of your visit 😊', book: 'Book online', bookShort: 'Book',
    settingUp: '🛠 The clinic is still setting up — booking opens soon.', toCatalog: 'Tish clinics',
    back: 'Back', map: 'Open in 2GIS', doctors: 'Dentists', reviews: 'Reviews', contacts: 'How to get there', booking: 'Booking',
    services: 'Services', sections: 'Page sections', about: 'About', photos: 'Photos', awards: 'Certificates', faq: 'Questions', methods: 'Methods and patient ages',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    waText: 'Здравствуйте! Хочу записаться на приём 🦷', whatsapp: 'Message on WhatsApp', call: 'Call',
    error: 'Couldn’t load the page — please refresh in a minute.', loading: 'Loading…',
    profile: 'Dentist profile', bookDoctor: 'Book with this dentist',
    experience: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`,
    expShort: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`,
    kicker: (city?: string | null) => (city ? `Dental clinic · ${cityName(city, 'en')}` : 'Dental clinic'),
    kidsKicker: (city?: string | null) => (city ? `Children’s dentistry · ${cityName(city, 'en')}` : 'Children’s dentistry'), firstVisit: 'First visit',
    free: 'Next free time', freeToday: 'Free today', freeTomorrow: 'Free tomorrow', freeAt: 'at', freeWith: 'with',
    freeBook: 'Book this time', doctorsEyebrow: 'Clinic team', doctorsSub: 'Choose a dentist — you book straight with them.',
    promo: (code: string) => `Promo code ${code} — a discount from the clinic’s offer. It’s added to your booking automatically, and the discount is applied at the visit.`,
    promoTitle: 'Clinic offer', more: 'More', min: 'min',
    prices: 'Prices', waClinic: 'Clinic WhatsApp', formTitle: 'Online booking', formSub: 'Just tap to choose — you only type your name and phone',
    details: 'Details', doctorsLead: 'The clinic’s dentists — choose yours and book straight with them.', home: 'Home',
    team: (n: number) => `${n} ${n === 1 ? 'dentist' : 'dentists'}`,
    teamSub: 'book any of them online',
    bookWith: (name: string) => `Book with ${name}`,
  },
}

type Texts = (typeof TEXTS)['ru']



/** Виден ли элемент на экране (IntersectionObserver; нет его — «не виден»): прятать «Записаться» внизу у первого экрана и блока записи. */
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
 * Ближайшее свободное время этой клиники (GET /web/free-today?code=, сервер — то же, что у самой записи): самое раннее окно
 * сегодня или завтра. Старый сервер без ?code= присылает окна всех клиник — берём только свои. Нет — null (блока нет).
 */
function useNearestSlot(code: string | null, enabled: boolean): FreeWindow | null {
  const [slot, setSlot] = useState<FreeWindow | null>(null)
  useEffect(() => {
    if (!code || !enabled) return
    let cancelled = false
    void getJson<FreeWindow[]>(`/web/free-today?code=${encodeURIComponent(code)}`).then(({ data }) => {
      if (cancelled || !Array.isArray(data)) return
      const own = data.filter((w) => w.clinicCode === code).sort((a, b) => a.startAt.localeCompare(b.startAt))
      setSlot(own[0] ?? null)
    })
    return () => { cancelled = true }
  }, [code, enabled])
  return slot
}

/**
 * Страница клиники для пациентов (/c/<код>, короткий tish.kg/<код>) — длинный одностраничный сайт клиники по системе
 * «как olio.kg» (владелец, 2026-12-02): один общий мягкий фон на всю страницу, разделы без своих фонов, контент — колонка
 * 1120px (цены и вопросы — 720px), карточки — «стекло» с размытием и мягкой длинной тенью, кнопки-«таблетки». Первый
 * экран: слева бейдж, название, слоган и 4 плитки фактов, справа — онлайн-запись прямо на странице (тот же мастер и API,
 * что #book: всё нажатием, набрать — только имя и телефон). Дальше — о клинике, услуги карточками, цены, врачи, фото,
 * отзывы, вопросы, как добраться и другие способы записи; липкая шапка, виджет «Связаться» и подвал. Только данные самой
 * клиники: раздела без данных нет. Без входа.
 */
export function ClinicSite() {
  const [lang, setLang] = useSiteLang(true)
  const t = TEXTS[lang]
  const [state, setState] = useState<{ data: ClinicPage | null; failed: boolean }>({ data: null, failed: false })
  const [booking, , hideBooking] = useBookHash()
  // Врач, выбранный лицом в «команде» первого экрана; n — номер выбора (новый мастер записи даже при том же враче)
  const [pick, setPick] = useState<{ doctor: number | null; n: number }>({ doctor: null, n: 0 })
  const heroRef = useRef<HTMLElement>(null)
  const bookingRef = useRef<HTMLElement>(null)
  const pageRef = useRef<HTMLElement>(null)
  const code = clinicCode()
  useEffect(() => {
    void getJson<ClinicPage>(code ? `/web/clinic?code=${encodeURIComponent(code)}` : '/web/clinic').then(({ status, data }) => {
      // Нет такой клиники (старая или неверная ссылка) — общий каталог, а не пустая страница
      if (status === 404) window.location.replace('/clinics')
      else setState({ data, failed: !data })
    })
  }, [code])
  const d = state.data
  const ready = Boolean(d) && !booking
  const heroVisible = useVisible(heroRef, ready)
  const bookingVisible = useVisible(bookingRef, ready)
  const slot = useNearestSlot(code, Boolean(d?.bookingUrl) && !d?.settingUp && !booking)
  useReveal(pageRef, ready)
  useEffect(() => {
    // Как в <title> от nginx (SeoController бэкенда): поисковик видит одно и то же до и после JS
    if (d) document.title = d.name ? clinicTitle(d.name, d.city, lang) : TEXTS[lang].title
  }, [d, lang])
  const p = d?.profile
  const texts = d ? siteTexts(d, lang, t.tagline) : { slogan: null, faq: [] }
  const hasAmenities = Boolean(p?.implantBrands) || (p?.amenities ?? []).some((a) => !PAYMENT_AMENITIES.includes(a))
  const hasAbout = Boolean(d && siteAbout(d, lang))
  const kidsOnly = audienceOf(p) === 'KIDS'
  const sections = d ? ([
    [hasAbout || hasAmenities, 'o-klinike', t.about],
    // Врачи — сразу после «О клинике» (владелец 2026-12-03: «врачей чуть выше»): пациент выбирает врача раньше, чем цены
    [d.doctors.length > 0, 'vrachi', t.doctors],
    [kidsOnly, 'pervyj-vizit', t.firstVisit],
    [d.services.length > 0, 'uslugi', t.services],
    [d.services.length > 0, 'ceny', t.prices],
    // Галерея есть всегда: свои фото или фото-примеры (lib/samplePhotos)
    [true, 'foto', t.photos],
    // «Сертификаты и награды» (V471) — только если клиника показала хоть один
    [(d.awards?.length ?? 0) > 0, 'nagrady', t.awards],
    [(d.reviews?.length ?? 0) > 0, 'otzyvy', t.reviews],
    [texts.faq.length > 0, 'voprosy', t.faq],
    [true, 'kontakty', t.contacts],
  ] as [boolean, string, string][]).filter(([on]) => on).map(([, id, text]) => [id, text] as [string, string]) : []
  const active = useActiveSection(sections.map(([id]) => id), ready)
  const langSwitch = <LangSwitch lang={lang} onChange={setLang} compact en />
  if (state.failed) return <main className="site-page"><SiteHeader back={t.toCatalog} home="/clinics">{langSwitch}</SiteHeader><p className="site-message">{t.error}</p></main>
  // Та же раскладка, что у готовой страницы (clinic-site — во всю ширину): иначе шапка прыгала из колонки 560px к краям (CLS 0,3)
  if (!d) {
    return (
      <main className="site-page clinic-site">
        <header className="cs-header"><div className="cs-wrap cs-header-row"><SiteHeader back={t.toCatalog} home="/clinics">{langSwitch}</SiteHeader></div></header>
        <Loading className="site-message" text={t.loading} />
      </main>
    )
  }
  const name = d.name || t.title
  // Ссылка из рекламы с ?promo=КОД — бот получит код вместе с клиникой и подставит его в форму записи
  const promo = promoCode()
  // Ссылка с меткой канала (?from=instagram) — бот запомнит канал, а форма записи передаст его сама (V232)
  const telegramUrl = withChannel(withPromo(d.telegramUrl, promo), channelSlug())
  if (booking && d.bookingUrl) {
    return (
      <main className="site-page">
        <SiteHeader back={t.back}>{langSwitch}</SiteHeader>
        <h1>{name}</h1>
        <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
          <WebBooking code={code} lang={lang} onClose={hideBooking} />
        </Suspense>
      </main>
    )
  }
  const webBooking = Boolean(d.bookingUrl) && !d.settingUp
  // Запись на своём сайте клиники (V439, клиника со своей CRM): все «Записаться» страницы открывают её сайт
  const own = d.settingUp ? null : d.ownBookingUrl ?? null
  const online = !d.settingUp && Boolean(d.bookingUrl || telegramUrl || own)
  // «Записаться»: форма записи — в первом экране (к ней, как якорь #book у olio); формы нет — к блоку других способов
  const book = () => {
    if (own && !webBooking && !telegramUrl) window.open(own, '_blank', 'noopener')
    else scrollToSection(webBooking ? 'forma' : 'zapis')
  }
  // «3 врача · запись к любому онлайн» и шапка формы: к форме записи и фокус на неё (шаг остаётся, где был: врача выбирают
  // после услуги — список врачей зависит от неё); лицо врача — запись заново с ним (key пересоздаёт мастер)
  const toForm = () => {
    scrollToSection('forma')
    document.getElementById('forma')?.focus({ preventScroll: true })
  }
  const bookWith = (id: number) => {
    setPick((p) => ({ doctor: id, n: p.n + 1 }))
    toForm()
  }
  const wa = d.whatsapp ? waLink(d.whatsapp, t.waText) : null
  const open = openText(openState(d.hours), lang)
  const isOpen = openState(d.hours)?.open
  const contact = { name, whatsapp: d.whatsapp, telegramUrl: d.settingUp ? null : telegramUrl, phones: d.phones, hours: d.hours, instagram: d.instagram, mapUrl: d.mapUrl }
  return (
    <main className={`site-page clinic-site${siteColorSuffix(d.profile?.siteColor)}`} ref={pageRef}>
      {/* Новогоднее оформление с 1.12 по 10.01; руководитель может выключить для сайта клиники («О клинике») */}
      <Festive clinicOff={d.festiveOff} />
      <div className="cs-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <header className="cs-header">
        <div className="cs-wrap cs-header-row">
          <SiteHeader back={t.toCatalog} home="/clinics">
            <span className="cs-header-right">
              {langSwitch}
              {d.instagram && <a className="cs-round ig" href={d.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><IgIcon /></a>}
              {wa && <a className="cs-round wa" href={wa} target="_blank" rel="noopener noreferrer" aria-label={t.waClinic}><WaGlyph /></a>}
            </span>
          </SiteHeader>
        </div>
        <SectionNav sections={sections} label={t.sections} active={heroVisible ? null : active} name={name} logo={d.logoUrl} />
      </header>
      <section className={`cs-hero${webBooking ? ' with-form' : ''}`} ref={heroRef} aria-labelledby="cs-name">
        <div className="cs-hero-glow" aria-hidden="true" />
        <div className="cs-wrap cs-hero-grid">
          <div className="cs-hero-intro cs-reveal">
            <p className="cs-kicker">{kidsOnly ? t.kidsKicker(d.city) : t.kicker(d.city)}{d.verified && <> · <VerifiedBadge lang={lang} className="cs-verified" /></>}</p>
            <div className={`cs-title size-${nameSize(name)}`}>
              <BrandMark className="cs-monogram" logo={d.logoUrl} name={name} />
              <h1 id="cs-name"><NameText name={name} /></h1>
            </div>
            {d.settingUp ? <p role="status" className="cs-slogan">{t.settingUp}</p> : texts.slogan && <Slogan text={texts.slogan} />}
            {d.verified && <p className="sr-only">{VERIFIED_TEXTS[lang].hint}</p>}
          </div>
          {webBooking ? (
            <div className="cs-hero-side cs-reveal">
              <HeroVisual d={d} t={t} lang={lang} onTeam={toForm} onDoctor={bookWith} />
              <div className="cs-form cs-glass" id="forma" tabIndex={-1}>
                <button type="button" className="cs-form-head" onClick={toForm}>
                  <span className="cs-form-icon" aria-hidden="true">🗓</span>
                  <span className="cs-form-head-text"><strong>{t.formTitle}</strong><span>{t.formSub}</span></span>
                  <span className="cs-go" aria-hidden="true">›</span>
                </button>
                <div className="cs-form-body">
                  <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
                    <WebBooking code={code} lang={lang} embedded doctor={pick.doctor} pickKey={pick.n} />
                  </Suspense>
                </div>
              </div>
            </div>
          ) : <HeroPhoto d={d} lang={lang} />}
          <div className="cs-hero-more cs-reveal">
            <ClinicStats d={d} lang={lang} />
            <div className="cs-hero-facts">
              {open && <p className={`cs-open ${isOpen ? 'is-open' : 'is-closed'}`}><span className="cs-open-dot" aria-hidden="true" />{open}</p>}
              {d.address && <p className="cs-hero-address">📍 {d.address}</p>}
              <KidsFromNote d={d} lang={lang} />
            </div>
            {slot && <NearestSlot slot={slot} t={t} />}
            {!webBooking && (
              <div className="cs-hero-actions">
                {online && <button type="button" className="btn primary" onClick={book}>🗓 {t.book}</button>}
                {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              </div>
            )}
          </div>
        </div>
      </section>
      {promo && (
        <div className="cs-wrap"><div className="cs-promo cs-glass" role="note" aria-label={t.promoTitle}>
          <span className="cs-promo-icon" aria-hidden="true">🎁</span><p><strong>{t.promoTitle}.</strong> {t.promo(promo)}</p>
        </div></div>
      )}
      {(hasAbout || hasAmenities) && <ClinicAbout d={d} lang={lang} id="o-klinike" onBook={online ? book : null} />}
      {d.doctors.length > 0 && (
        <Band id="vrachi" labelledBy="cs-doctors-title">
          <SectionHead id="cs-doctors-title" eyebrow={t.doctorsEyebrow} title={t.doctors} lead={t.doctorsLead} />
          <div className="cs-doctors">
            {d.doctors.map((doc) => <DoctorCard key={doc.id ?? doc.fullName} doc={doc} t={t} lang={lang} bookingUrl={d.settingUp ? null : d.bookingUrl} />)}
          </div>
        </Band>
      )}
      <ClinicFirstVisit d={d} lang={lang} id="pervyj-vizit" onBook={online ? book : null} />
      <ClinicWhy d={d} lang={lang} onBook={online ? book : null} />
      <ClinicServiceCards d={d} lang={lang} onBook={online ? book : null} />
      <ClinicTreat3d d={d} code={code} lang={lang} onBook={online ? book : null} />
      <ClinicWorks d={d} lang={lang} id="do-i-posle" />
      <ClinicPrices page={d} code={code} lang={lang} id="ceny" onBook={online ? book : null} />
      <ClinicGallery d={d} lang={lang} id="foto" />
      <ClinicAwards d={d} lang={lang} id="nagrady" />
      <ClinicReviews reviews={d.reviews} rating={d.rating} lang={lang} id="otzyvy" />
      <ClinicFaq d={d} lang={lang} id="voprosy" />
      <ClinicContacts d={d} lang={lang} id="kontakty" onBook={online ? book : null} />
      <ClinicBooking ref={bookingRef} lang={lang} bookingUrl={d.settingUp ? null : d.bookingUrl} telegramUrl={d.settingUp ? null : telegramUrl}
        ownBookingUrl={own} settingUp={d.settingUp} phones={d.phones} whatsapp={d.whatsapp} promo={promo} onBook={book} />
      <ClinicFooter info={contact} slogan={d.settingUp ? null : texts.slogan} address={d.address} lang={lang} />
      <ContactWidget info={contact} lang={lang} online={online} showBook={!(heroVisible || bookingVisible)} onBook={book} />
    </main>
  )
}

const WaGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="20" height="20"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.1-.2Z" /></svg>
)

/** Обложка первого экрана: первое фото клиники; своих нет — фото-пример с плашкой «Фото-пример» (lib/samplePhotos). */
function coverOf(d: ClinicPage, lang: SiteLang) {
  return sitePhotos(d.photos, lang, audienceOf(d.profile) === 'KIDS').photos[0]!
}

/** Самозаписи на сайте нет — справа в первом экране первое фото клиники (или фото-пример), чтобы экран не пустел. */
function HeroPhoto({ d, lang }: { d: ClinicPage; lang: SiteLang }) {
  const cover = coverOf(d, lang)
  return (
    <div className="cs-hero-photo cs-glass cs-reveal">
      <img src={cover.url} srcSet={cover.srcSet} sizes="(min-width: 1000px) 560px, 100vw" alt={photoAlt(cover, lang)} width={1200} height={900}
        loading="eager" fetchPriority="high" decoding="async" />
      {cover.sample && <SampleBadge lang={lang} />}
    </div>
  )
}

/** Врачи для «команды» в первом экране — до 4: сначала с фото, без фото — рисунком (DoctorArt). */
function teamFaces(doctors: SiteDoctor[]): SiteDoctor[] {
  return [...doctors.filter((doc) => doc.photoUrl), ...doctors.filter((doc) => !doc.photoUrl)].slice(0, 4)
}

/**
 * Картинка первого экрана рядом с формой записи (как фото кабинета с плашкой врача у olio.kg): первое фото клиники, поверх —
 * лица врачей «командой» (без фото — рисунком); форма записи наезжает на фото снизу. Своих фото нет — фото-пример с плашкой.
 * «Команда» нажимается (владелец 2026-12-03: «три врача онлайн запись может сделаем кликабельными?»): вся плашка — кнопка
 * «к форме записи» (растянута на плашку через ::before), лицо врача поверх неё — своя кнопка «Записаться к …» с этим врачом.
 */
function HeroVisual({ d, t, lang, onTeam, onDoctor }: { d: ClinicPage; t: Texts; lang: SiteLang; onTeam: () => void; onDoctor: (id: number) => void }) {
  const cover = coverOf(d, lang)
  const faces = teamFaces(d.doctors)
  const team = faces.length >= 2 && (
    <div className="cs-team">
      <span className="cs-team-faces">{faces.map((doc) => {
        const face = doc.photoUrl
          ? <img src={doc.photoUrl} alt="" width={40} height={40} loading="eager" decoding="async" />
          : <DoctorArt doc={doc} className="cs-team-art" />
        const key = doc.id ?? doc.fullName
        return doc.id != null
          ? <button key={key} type="button" className="cs-team-face" aria-label={t.bookWith(doc.fullName)} onClick={() => onDoctor(doc.id!)}>{face}</button>
          : <span key={key} className="cs-team-face" aria-hidden="true">{face}</span>
      })}</span>
      <button type="button" className="cs-team-main" aria-label={`${t.team(d.doctors.length)} · ${t.teamSub}`} onClick={onTeam}>
        <span className="cs-team-text"><b>{t.team(d.doctors.length)}</b>{t.teamSub}</span>
        <span className="cs-go" aria-hidden="true">›</span>
      </button>
    </div>
  )
  return (
    <div className="cs-hero-visual">
      <img className="cs-hero-cover" src={cover.url} srcSet={cover.srcSet} sizes="(min-width: 1000px) 560px, 100vw" alt={photoAlt(cover, lang)} width={1200} height={900}
        loading="eager" fetchPriority="high" decoding="async" />
      {cover.sample && <SampleBadge lang={lang} />}
      {team}
    </div>
  )
}

/** «Свободно сегодня в 15:30 у Айгерим Т.» и «Записаться на это время» — запись сразу с выбранными услугой, врачом и временем. */
function NearestSlot({ slot, t }: { slot: FreeWindow; t: Texts }) {
  const today = todayIn()
  const date = dateOf(slot.startAt)
  const day = date === today ? t.freeToday : date === addDays(today, 1) ? t.freeTomorrow : `${t.free}: ${date.split('-').reverse().slice(0, 2).join('.')}`
  return (
    <aside className="cs-slot cs-glass" aria-label={t.free}>
      {slot.doctorPhotoUrl ? <img src={slot.doctorPhotoUrl} alt="" width={44} height={44} loading="lazy" /> : <span className="initials" aria-hidden="true">{initials(slot.doctorName)}</span>}
      <span className="cs-slot-text">
        <span className="cs-slot-label"><span className="cs-live" aria-hidden="true" />{t.free}</span>
        <span className="cs-slot-when">{day} {t.freeAt} <b className="num">{timeOf(slot.startAt)}</b> {t.freeWith} <strong>{doctorShort(slot.doctorName)}</strong></span>
        <span className="hint small">{slot.serviceName} · {slot.durationMinutes} {t.min}</span>
      </span>
      <a className="btn primary" href={slot.bookingUrl}>{t.freeBook}</a>
    </aside>
  )
}

/**
 * Знак клиники: её логотип (загружает руководитель в «Настройки → сайт и документы», тот же, что в шапке документов), нет
 * логотипа или картинка не открылась — первая буква названия на цвете сайта. Логотип — как есть, без обрезки: высота знака,
 * ширина по пропорциям (не шире трёх высот), на белой «плашке» — читается на любом цвете сайта. Рядом всегда название
 * текстом, поэтому alt пустой.
 */
function BrandMark({ className, logo, name }: { className: string; logo?: string | null; name: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (logo && broken !== logo) {
    return <img className={`${className} is-logo`} src={logo} alt="" decoding="async" onError={() => setBroken(logo)} />
  }
  return <span className={className} aria-hidden="true">{brandInitial(name)}</span>
}

/** Разделы в липкой шапке: текущий подсвечен; на телефоне — лента с прокруткой вбок. */
function SectionNav({ sections, label, active, name, logo }: { sections: [string, string][]; label: string; active: string | null; name: string; logo?: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Активный пункт — в видимую часть ленты (телефон: лента листается вбок)
    const chip = ref.current?.querySelector<HTMLElement>('[aria-current="true"]')
    const box = ref.current
    if (chip && box && typeof box.scrollTo === 'function') box.scrollTo({ left: chip.offsetLeft - 16, behavior: 'smooth' })
  }, [active])
  return (
    <nav className="cs-nav" aria-label={label}>
      <div className="cs-wrap cs-nav-inner">
        <a className="cs-nav-name" href="#cs-name" onClick={(e) => {
          e.preventDefault()
          window.scrollTo?.({ top: 0, behavior: 'smooth' })
        }}><BrandMark className="cs-nav-logo" logo={logo} name={name} />{name}</a>
        <div className="cs-nav-links" ref={ref}>
          {sections.map(([id, text]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined} onClick={(e) => {
              e.preventDefault()
              scrollToSection(id)
            }}>{text}</a>
          ))}
        </div>
      </div>
    </nav>
  )
}

/** Карточка врача: фото во всю ширину (или заглушка с инициалами), имя, должность, одна строка и «Подробнее» с остальным. */
function DoctorCard({ doc, t, lang, bookingUrl }: { doc: SiteDoctor; t: Texts; lang: SiteLang; bookingUrl?: string | null }) {
  const kids = childrenBadge(doc.childrenFrom, lang)
  const bookHref = bookingUrl && doc.id != null ? bookingUrl.replace('#book', `${bookingUrl.includes('?') ? '&' : '?'}doctor=${doc.id}#book`) : null
  const more = Boolean(doc.about) || (doc.methods?.length ?? 0) > 0 || Boolean(kids)
  return (
    <article className="cs-doctor cs-glass">
      <div className="cs-doctor-photo">
        {/* Нет фото — рисунок врача (не стоковое фото чужого человека) */}
        {doc.photoUrl ? <img src={doc.photoUrl} alt="" width={480} height={400} loading="lazy" decoding="async" /> : <DoctorArt doc={doc} />}
        {doc.experienceYears ? <span className="cs-doctor-exp">{t.expShort(doc.experienceYears)}</span> : null}
      </div>
      <div className="cs-doctor-body">
        <h3>{doc.pageUrl ? <a href={doc.pageUrl}>{doc.fullName}</a> : doc.fullName}</h3>
        {tidyRole(doc.specialty) && <p className="cs-doctor-role">{tidyRole(doc.specialty)}</p>}
        {speaksMore(doc.languages) && <p className="cs-doctor-langs">🗣 {languagesText(doc.languages, lang)}</p>}
        <RatingBadge rating={doc.rating} lang={lang} />
        {kids && <p className="cs-doctor-kids">{kids}</p>}
        {more && (
          <details className="cs-doctor-more">
            <summary>{t.details}</summary>
            {doc.experienceYears ? <p className="hint">{t.experience(doc.experienceYears)}</p> : null}
            {(doc.methods?.length ?? 0) > 0 && (
              <ul className="cs-doctor-tags" aria-label={t.methods}>{doc.methods!.map((m) => <li key={m}>{m}</li>)}</ul>
            )}
            {doc.about && <p className="cs-doctor-about">{doc.about}</p>}
          </details>
        )}
        <div className="cs-doctor-actions">
          {bookHref && <a className="btn primary small" href={bookHref}>{t.bookDoctor}</a>}
          {doc.pageUrl && <a className="btn small" href={doc.pageUrl}>{t.profile} ›</a>}
        </div>
      </div>
    </article>
  )
}

/** Слоган первого экрана: основная мысль — тёмным, хвост после « — » (как «запись онлайн за минуту») — акцентным цветом. */
function Slogan({ text }: { text: string }) {
  const { lead, tail } = sloganParts(text)
  return <p className="cs-slogan">{lead}{tail && <> <span className="cs-slogan-dash" aria-hidden="true">—</span> <span className="cs-slogan-tail">{tail}</span></>}</p>
}

/** Название без разрыва внутри слова через дефис: «Ак-Тиш» не делится на «Ак-» и «Тиш» в конце строки. */
function NameText({ name }: { name: string }) {
  const words = name.split(' ')
  return <>{words.map((w, i) => <Fragment key={i}>{i > 0 && ' '}{w.includes('-') ? <span className="cs-nowrap">{w}</span> : w}</Fragment>)}</>
}
