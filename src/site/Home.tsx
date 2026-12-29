import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'

import { Festive } from '../lib/Festive'
import { LineIcon } from '../layout/LineIcon'
import { cityName, useClinicFilter, withCity } from '../lib/clinicSearch'
import { ClinicPicker, type PickState } from './ClinicPicker'
import { LOGO, LOGO_TOOTH } from '../lib/logo'
import { PICK_TEXTS, ratingLine, type Reason } from '../lib/pick'
import { fromPrice, searchClinic, sortedHits, type CatalogService } from '../lib/serviceSearch'
import { LAB_CABINET, LAB_PAGE, LAB_SIGNUP, legalLine, localPhone, OFFER_I18N, TISH_INSTAGRAM, TISH_INSTAGRAM_NAME, TISH_PHONE, TISH_TELEGRAM, TISH_WHATSAPP, tgHandle, tishWhatsapp } from '../lib/brand'
import { homeSignupLink } from '../lib/referral'
import { FreeToday } from './FreeToday'
import { HomeForClinics } from './HomeForClinics'
import { HomeForLabs } from './HomeForLabs'
import { HomeLogin } from './HomeLogin'
import { HomeMenu } from './HomeMenu'
import { HomeStats } from './HomeStats'
import { useReveal, useScrolled } from './homeMotion'
import { UI as LEGAL_UI } from './legal/labels'
import type { PriceTopic } from './Prices'
import { langHref, langParam } from './priceLang'
import { getJson, homeLangOf, homePath, inAppBrowser, initials, tgLink, useSiteLang, type DirectoryClinic, type Links, type SiteLang } from './web'
import './home.css'
import { SiteBg } from './SiteBg'
import { TelegramPerks } from './TelegramPerks'

type Lang = 'ru' | 'ky' | 'en'

/** «Мой кабинет» пациента (/my): в шапке и в подвале одна подпись. */
const MY = { ru: 'Мой кабинет', ky: 'Менин кабинетим', en: 'My account' } as const

const TEXTS = {
  ru: {
    docTitle: 'Tish (Тиш) — онлайн-запись к стоматологу в Бишкеке',
    strip: 'Вы стоматология?', stripLink: 'Всё о Tish для клиник — подробно',
    labStrip: 'Зубной техник или лаборатория?', labStripShort: 'Зубной техник?', labStripLink: 'Tish для лабораторий — подробно',
    labStripLinkShort: 'Tish для лабораторий', forLabs: 'Для лабораторий', labs: 'Лабораториям', labAbout: 'Что умеет кабинет', labLogin: 'Вход в кабинет', labSignup: 'Регистрация',
    forClinics: 'Для клиник', login: 'Вход для клиник', openApp: 'Открыть Tish', openAppShort: 'Открыть', nav: 'Главное меню', connect: OFFER_I18N.ru.full, connectShort: OFFER_I18N.ru.short,
    clinicAsk: 'Вы клиника?', whatTish: 'Что умеет Tish ↓',
    banner: ['Вы клиника? ', 'Tish сейчас бесплатный', ': расписание, касса и запись через бота в одном месте →'],
    eyebrow: 'Онлайн-запись к стоматологу', title: 'Запишитесь к стоматологу без звонков',
    tagline: 'Выберите клинику и врача, посмотрите свободное время и запишитесь за минуту — на сайте или в Telegram.',
    search: 'Клиника, врач, адрес или услуга', find: 'Найти', cities: 'Город', allCities: 'Все города',
    prices: 'Цены', allFilters: 'Все фильтры и клиники', from: (n: string) => `от ${n} сом`,
    list: 'Клиники', book: 'Записаться', telegram: 'В Telegram', more: 'Врачи, услуги и цены', map: 'На карте', doctors: 'Врачи',
    picked: 'Подобрано', reset: 'Сбросить', why: 'Почему здесь',
    clinic: 'Стоматология', more_doctors: (n: number) => `ещё ${n}`,
    nothing: 'Ничего не нашлось — попробуйте другое слово или город.', showAll: 'Показать все клиники',
    empty: 'Клиники скоро появятся здесь.', error: 'Не удалось загрузить список — обновите страницу через минуту.', loading: 'Загрузка…',
    inApp: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или запишитесь на сайте.',
    stepsTitle: 'Как записаться',
    steps: [
      ['Найдите клинику', 'По названию, врачу или адресу — рядом с домом или работой.'],
      ['Выберите врача и время', 'Показываем только свободные окна — без звонков и ожидания на линии.'],
      ['Подтвердите запись', 'Оставьте имя и телефон — клиника сразу увидит запись. В Telegram бот ещё и напомнит о приёме.'],
    ],
    join: OFFER_I18N.ru.full,
    patients: 'Пациентам', allClinics: 'Все клиники', clinics: 'Клиникам', about: 'О Tish', tour: 'Тур по Tish', guide: 'Руководство',
    made: 'Сделано в Кыргызстане', footerAbout: 'Онлайн-запись к стоматологу для пациентов и бесплатная программа для стоматологий.', faq: 'Частые вопросы', articles: 'Статьи о зубах', contact: 'Связаться с нами', waText: 'Здравствуйте! Вопрос про Tish', call: 'Позвонить', tgSupport: 'Telegram — поддержка', tgWrite: 'написать',
    preview: { doctor: 'Врач-стоматолог', days: ['Пн', 'Вт', 'Ср', 'Чт'], free: 'Свободно сегодня', example: 'Пример',
      label: 'Пример записи: выберите день и время', hint: 'Выберите клинику — и запишитесь к её врачу',
      floats: ['🔔 Напомним накануне вечером', '✅ Клиника подтвердила запись', '📄 Отчёт о зубах — PDF от врача'] },
    ticker: ['🔔 Напомним о приёме', '🔁 Перенос в один тап', '⏰ Время раньше — сразу вам', '🦷 Зубы в 3D', '📋 План лечения с ценами',
      '📄 Отчёт о зубах от врача', '🎁 Бонусы клиник', '⭐ Оценки после приёма'],
  },
  ky: {
    docTitle: 'Tish (Тиш) — Бишкекте тиш дарыгерине онлайн жазылуу',
    strip: 'Сиз стоматологиясызбы?', stripLink: 'Клиникалар үчүн Tish жөнүндө — толук',
    labStrip: 'Тиш техниги же лабораториясызбы?', labStripShort: 'Тиш техниги?', labStripLink: 'Лабораториялар үчүн Tish — толугу менен',
    labStripLinkShort: 'Лабораториялар үчүн Tish', forLabs: 'Лабораторияларга', labs: 'Лабораторияларга', labAbout: 'Кабинет эмне кыла алат', labLogin: 'Кабинетке кирүү', labSignup: 'Каттоо',
    forClinics: 'Клиникаларга', login: 'Клиникалар үчүн кирүү', openApp: 'Tish ачуу', openAppShort: 'Ачуу', nav: 'Башкы меню', connect: OFFER_I18N.ky.full, connectShort: OFFER_I18N.ky.short,
    clinicAsk: 'Сиз клиникасызбы?', whatTish: 'Tish эмне кыла алат ↓',
    banner: ['Клиникасызбы? ', 'Tish азыр акысыз', ': график, касса жана бот аркылуу жазылуу бир жерде →'],
    eyebrow: 'Тиш дарыгерине онлайн жазылуу', title: 'Тиш дарыгерине чалбай эле жазылыңыз',
    tagline: 'Клиниканы жана дарыгерди тандап, бош убакытты көрүп, бир мүнөттө жазылыңыз — сайтта же Telegram аркылуу.',
    search: 'Клиника, дарыгер, дарек же кызмат', find: 'Издөө', cities: 'Шаар', allCities: 'Бардык шаарлар',
    prices: 'Баалар', allFilters: 'Бардык чыпкалар жана клиникалар', from: (n: string) => `${n} сомдон`,
    list: 'Клиникалар', book: 'Жазылуу', telegram: 'Telegram’да', more: 'Дарыгерлер, кызматтар жана баалар', map: 'Картада', doctors: 'Дарыгерлер',
    picked: 'Тандалды', reset: 'Тазалоо', why: 'Эмне үчүн бул жерде',
    clinic: 'Стоматология', more_doctors: (n: number) => `дагы ${n}`,
    nothing: 'Эч нерсе табылган жок — башка сөз же шаар менен издеңиз.', showAll: 'Бардык клиникаларды көрсөтүү',
    empty: 'Клиникалар жакында ушул жерде болот.', error: 'Тизме жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    inApp: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» басыңыз же сайтта жазылыңыз.',
    stepsTitle: 'Кантип жазылуу керек',
    steps: [
      ['Клиниканы табыңыз', 'Аталышы, дарыгери же дареги боюнча — үйүңүзгө же жумушуңузга жакын.'],
      ['Дарыгерди жана убакытты тандаңыз', 'Бош убакыттар гана көрсөтүлөт — чалуусуз жана күтүүсүз.'],
      ['Жазылууну ырастаңыз', 'Атыңызды жана телефонуңузду калтырыңыз — клиника жазылууну дароо көрөт. Telegram’да бот кабыл алууну эскертет.'],
    ],
    join: OFFER_I18N.ky.full,
    patients: 'Бейтаптарга', allClinics: 'Бардык клиникалар', clinics: 'Клиникаларга', about: 'Tish жөнүндө', tour: 'Tish боюнча тур', guide: 'Колдонмо',
    made: 'Кыргызстанда жасалган', footerAbout: 'Бейтаптар үчүн тиш дарыгерине онлайн жазылуу жана стоматологиялар үчүн акысыз программа.', faq: 'Көп берилүүчү суроолор', articles: 'Тиштер жөнүндө макалалар', contact: 'Биз менен байланышуу', waText: 'Саламатсызбы! Tish боюнча суроо бар', call: 'Чалуу', tgSupport: 'Telegram — колдоо', tgWrite: 'жазуу',
    preview: { doctor: 'Тиш дарыгери', days: ['Дш', 'Шш', 'Шр', 'Бш'], free: 'Бүгүн бош', example: 'Үлгү',
      label: 'Жазылуу үлгүсү: күндү жана убакытты тандаңыз', hint: 'Клиниканы тандаңыз — анан анын дарыгерине жазылыңыз',
      floats: ['🔔 Бир күн мурун кечинде эскертебиз', '✅ Клиника жазылууну ырастады', '📄 Тиштер боюнча отчёт — дарыгерден PDF'] },
    ticker: ['🔔 Кабыл алууну эскертебиз', '🔁 Бир басуу менен жылдыруу', '⏰ Эртерээк убакыт — сизге', '🦷 Тиштер 3D-де', '📋 Баалары менен дарылоо планы',
      '📄 Дарыгерден тиштер боюнча отчёт', '🎁 Клиникалардын бонустары', '⭐ Кабыл алуудан кийинки баалар'],
  },
  en: {
    docTitle: 'Tish — book a dentist online in Bishkek',
    strip: 'Are you a dental clinic?', stripLink: 'All about Tish for clinics',
    labStrip: 'Dental technician or lab?', labStripShort: 'Dental technician?', labStripLink: 'All about Tish for labs',
    labStripLinkShort: 'Tish for labs', forLabs: 'For labs', labs: 'For dental labs', labAbout: 'What it does', labLogin: 'Lab sign-in', labSignup: 'Register a lab',
    forClinics: 'For clinics', login: 'Clinic login', openApp: 'Open Tish', openAppShort: 'Open', nav: 'Main menu', connect: OFFER_I18N.en.full, connectShort: OFFER_I18N.en.short,
    clinicAsk: 'Are you a clinic?', whatTish: 'What Tish can do ↓',
    banner: ['Are you a clinic? ', 'Tish is free for now', ': schedule, cash desk and booking via the bot in one place →'],
    eyebrow: 'Book a dentist online', title: 'Book a dentist without calling',
    tagline: 'Choose a clinic and a dentist, see free times and book in a minute — on the site or in Telegram.',
    search: 'Clinic, dentist, address or service', find: 'Search', cities: 'City', allCities: 'All cities',
    prices: 'Prices', allFilters: 'All filters and clinics', from: (n: string) => `from ${n} som`,
    list: 'Clinics', book: 'Book', telegram: 'In Telegram', more: 'Dentists, services and prices', map: 'On the map', doctors: 'Dentists',
    picked: 'Picked for you', reset: 'Reset', why: 'Why it’s here',
    clinic: 'Dental clinic', more_doctors: (n: number) => `${n} more`,
    nothing: 'Nothing found — try another word or city.', showAll: 'Show all clinics',
    empty: 'Clinics will appear here soon.', error: 'Couldn’t load the list — please refresh in a minute.', loading: 'Loading…',
    inApp: 'Opened from Instagram? If Telegram doesn’t open, tap ⋮ at the top → “Open in browser”, or book on the site.',
    stepsTitle: 'How to book',
    steps: [
      ['Find a clinic', 'By name, dentist or address — near your home or work.'],
      ['Choose a dentist and time', 'We only show free slots — no calls and no waiting on the line.'],
      ['Confirm the booking', 'Leave your name and phone — the clinic sees the booking right away. In Telegram the bot also reminds you of the visit.'],
    ],
    join: OFFER_I18N.en.full,
    // Связь с Tish — поддержка отвечает по-русски и по-кыргызски
    patients: 'For patients', allClinics: 'All clinics', clinics: 'For clinics', about: 'About Tish', tour: 'Tish tour', guide: 'Guide',
    made: 'Made in Kyrgyzstan', footerAbout: 'Online dentist booking for patients and a free program for dental clinics.', faq: 'FAQ', articles: 'Articles about teeth (in Russian)', contact: 'Contact us', waText: 'Здравствуйте! Вопрос про Tish', call: 'Call', tgSupport: 'Telegram — support', tgWrite: 'message',
    preview: { doctor: 'Dentist', days: ['Mon', 'Tue', 'Wed', 'Thu'], free: 'Free today', example: 'Example',
      label: 'Booking example: choose a day and time', hint: 'Choose a clinic — and book with its dentist',
      floats: ['🔔 Reminder the evening before', '✅ The clinic confirmed your visit', '📄 Teeth report — a PDF from the dentist'] },
    ticker: ['🔔 Appointment reminders', '🔁 Reschedule in one tap', '⏰ Earlier time — offered to you', '🦷 Your teeth in 3D', '📋 Treatment plan with prices',
      '📄 Teeth report from the dentist', '🎁 Clinic bonuses', '⭐ Ratings after visits'],
  },
}

/**
 * Цвет главной: 'turquoise' (по умолчанию с 2026-12-10, владелец: «все по умолчанию бирюзовое / и сайт и прила»; с 2026-12-03
 * по 2026-12-09 был 'blue'), 'blue' или 'kids' — запасные;
 * один класс на .home, токены — home.css («Цвет главной»). Переключателя на странице нет: цвет — решение бренда, а не посетителя.
 */
type HomeColor = 'blue' | 'turquoise' | 'kids'
const HOME_COLOR = 'turquoise' as HomeColor
const HOME_COLOR_CLASS = HOME_COLOR === 'turquoise' ? '' : ` home-color-${HOME_COLOR}`

/** Сколько врачей показать именами на карточке; остальные — «ещё N». */
const DOCTOR_TAGS = 3

/**
 * Главная tish.kg для пациентов: шапка с входом для клиник, поиск клиники
 * или врача с выбором города, карточки клиник с «Записаться» (запись на сайте /c/<код>#book или страница
 * клиники), «Как записаться» в три шага и полоса для врачей и руководителей клиник. Без входа и без Telegram.
 * Её показывает App на «/» браузеру без входа. Запись — наша прежняя (страница клиники, WebBooking, бот): сюда
 * только ссылки на неё; каталог /clinics (Directory.tsx) — как был, с той же логикой поиска (useClinicFilter).
 */
/** signedIn — вошедший в Tish видит сайт и кнопку «Открыть Tish» вместо «Вход» (tish.kg — главная для всех). */
export function Home({ signedIn }: { signedIn?: () => void } = {}) {
  const [lang, setSiteLang] = useSiteLang(true)
  // Сменили язык на главной — и адрес: «/», «/ky», «/en» (им можно поделиться, обновление страницы язык не сбросит)
  const setLang = (next: SiteLang) => {
    setSiteLang(next)
    const { pathname, search, hash } = window.location
    if (pathname !== '/' && !homeLangOf(pathname)) return
    try {
      window.history.replaceState(window.history.state, '', `${homePath(next)}${search.replace(/([?&])lang=[^&]*&?/, '$1').replace(/[?&]$/, '')}${hash}`)
    } catch {
      // адрес не поменять (фрейм) — язык всё равно сменится
    }
  }
  const t = TEXTS[lang]
  const [clinics, setClinics] = useState<DirectoryClinic[] | null | 'error'>(null)
  useEffect(() => {
    void getJson<DirectoryClinic[]>('/web/clinics').then(({ data }) => setClinics(data ?? 'error'))
  }, [])
  // Связь — из «Сведений о платформе»; пусто или нет ответа — адреса Tish по умолчанию (lib/brand.ts)
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {}))
  }, [])
  useEffect(() => {
    document.title = t.docTitle
  }, [t.docTitle])
  const list = Array.isArray(clinics) ? clinics : []
  const base = (c: DirectoryClinic) => [c.name, c.address, ...c.doctors.map((d) => d.fullName)]
  // Поиск понимает и услуги («удаление», «чистка», «тиш жулдуруу»), как каталог /clinics (2026-12-01, владелец: главное — на
  // главной, просто); нашлась услуга — у клиники цена «от», такие клиники выше, дешевле — первыми
  const filter = useClinicFilter(list, base, { searchFrom: 0, matches: (c, q) => searchClinic(base(c), c.services, q).match })
  // «Подобрать клинику» не рисует своих карточек (2026-12-11, владелец: «почему клиники дублируются?»): выбрали кнопку,
  // услугу или описали, что беспокоит, — этот же список в порядке подборки, у карточек «почему здесь»; поиск сверху
  // сужает и его. Ничего не выбрано — обычный список (город и поиск — useClinicFilter)
  const [pick, setPick] = useState<PickState | null>(null)
  const picked = pick?.active ? pick : null
  const hitsOf = (c: DirectoryClinic) => filter.query.trim() ? sortedHits(searchClinic(base(c), c.services, filter.query).hits) : []
  const rows: Row[] = picked
    ? picked.rows.filter(({ c }) => !filter.query.trim() || searchClinic(base(c), c.services, filter.query).match)
      .map(({ c, reasons, book }, index) => ({ c, index, hits: hitsOf(c), price: null, reasons, book }))
    : filter.shown.map((c, index) => {
      const hits = hitsOf(c)
      return { c, index, hits, price: fromPrice(hits) }
    })
  if (!picked && rows.some((r) => r.hits.length > 0)) {
    rows.sort((a, b) => Number(b.hits.length > 0) - Number(a.hits.length > 0)
      || (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
  }
  // Популярные страницы цен (/prices) — строкой ссылок под поиском: где больше клиник, те и показываем
  // null — ещё грузятся: на месте строки — пустое место её высоты, иначе строка приезжала позже и сдвигала первый экран (CLS)
  const [topics, setTopics] = useState<PriceTopic[] | null>(null)
  // Кыргызская главная — названия и ссылки цен по-кыргызски (?lang=ky), как на самих страницах цен
  const priceLang = lang === 'ky' ? 'ky' : 'ru'
  useEffect(() => {
    void getJson<PriceTopic[]>(`/web/prices${langParam(priceLang)}`).then(({ data }) => setTopics(data ?? []))
  }, [priceLang])
  const popular = [...(topics ?? [])].filter((p) => p.count > 0).sort((a, b) => b.count - a.count).slice(0, 4)
  const results = useRef<HTMLElement>(null)
  const listTitle = useRef<HTMLHeadingElement>(null)
  /** К списку клиник: плавно (без анимации, если её выключили в системе) и фокус на заголовок — читалка прочтёт «Клиники N». */
  const toList = () => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    results.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    listTitle.current?.focus({ preventScroll: true })
  }
  // «Найти» — фильтр и так живой; кнопка закрывает клавиатуру телефона и показывает список
  const find = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    toList()
  }
  const reset = () => { filter.setQuery(''); filter.setCity(''); pick?.reset() }
  /** «Записаться» в примере: пример не настоящий — плавно к списку клиник с подсказкой, куда нажать. */
  const [pickHint, setPickHint] = useState(false)
  const showClinics = () => {
    setPickHint(true)
    toList()
  }
  const inApp = inAppBrowser()
  // Шапка: прокрутили больше 24px — линия и мягкая тень под ней; разделы ниже первого экрана плавно проявляются
  const scrolled = useScrolled(24)
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  return (
    <div className={`home home-main${HOME_COLOR_CLASS}`} ref={root}>
      {/* Дизайн /about на главной (владелец 2026-12-16): полоска прокрутки, зуб на фоне героя, перелив бирюза → индиго */}
      <div className="home-progress" aria-hidden="true" />
      <SiteBg />
      <Festive />
      <header className={scrolled ? 'home-top scrolled' : 'home-top'}>
        <div className="home-wrap home-top-row">
          <a className="home-brand" href="/" aria-label="Tish — на главную">
            <img src={LOGO} alt="" width={32} height={32} />
            <span>Tish</span>
          </a>
          <nav className="home-nav" aria-label={t.nav}>
            <a className="home-btn home-nav-link" href="/about">{t.forClinics}</a>
            <a className="home-btn home-nav-link home-nav-labs" href={LAB_PAGE}>{t.forLabs}</a>
            {/* Instagram Tish прямо в шапке (владелец 2026-12-09), значок без подписи — подпись в подвале */}
            <a className="home-insta" href={TISH_INSTAGRAM} target="_blank" rel="noopener noreferrer"
              aria-label={`Tish в Instagram ${TISH_INSTAGRAM_NAME}`} title={TISH_INSTAGRAM_NAME}><InstagramIcon /></a>
            {/* «Мой кабинет» пациента вне Telegram (ADR 0011 бэкенда) — в шапке, а не только в подвале: вернувшийся пациент ищет
                свою запись сверху. На телефоне места мало — там «Пациент» первым в окошке «Вход» (HomeLogin) */}
            <a className="home-insta home-my" href="/my"><LineIcon name="user" />{MY[lang]}</a>
            <HomeLang lang={lang} onChange={setLang} />
            {/* «Регистрация клиники» — в шапке на любом экране (2026-12-11, владелец: «добавь ещё что-то заметнее, типа
                регистрация»): рамка цвета действия, не заливка — первый экран остаётся пациентам, залита только их «Найти».
                «Для клиник» → /about (владелец 2026-12-16: с главной туда было не попасть). На телефоне коротко «Регистрация» вместо «Для клиник»: глава для клиник — по «Что умеет Tish ↓» под поиском */}
            <a className="home-btn home-join" href={homeSignupLink('header')} aria-label={t.connect}>
              <span className="home-join-wide">{t.connect}</span><span className="home-join-narrow" aria-hidden="true">{t.connectShort}</span>
            </a>
            {signedIn
              ? <button type="button" className="home-btn home-login" onClick={signedIn}><span className="home-wide">{t.openApp}</span><span className="home-narrow">{t.openAppShort}</span></button>
              : <HomeLogin lang={lang} />}
            <HomeMenu lang={lang}><HomeLang lang={lang} onChange={setLang} /></HomeMenu>
          </nav>
        </div>
      </header>

      <main>
        {/* Владелец 2026-12-17: «Всё о Tish — подробно» было незаметно (только в разделе для клиник ниже) — строка в самом верху */}
        {/* Владелец 2026-12-25: «как зайти техникам? нигде нету регистрация или вход» — вторая строка, лабораториям: рассказ о
            кабинете с входом и регистрацией (/labs). На ноутбуке обе строки в один ряд, на телефоне — коротко, одной строкой каждая */}
        <div className="home-strips">
          <a className="home-clinics-strip" href="/about">
            <span aria-hidden="true">🏥</span> {t.strip} <b>{t.stripLink} →</b>
          </a>
          <a className="home-clinics-strip home-lab-strip" href={LAB_PAGE}>
            <span aria-hidden="true">🦷</span> <span className="home-wide">{t.labStrip}</span><span className="home-narrow">{t.labStripShort}</span>{' '}
            <b><span className="home-wide">{t.labStripLink}</span><span className="home-narrow">{t.labStripLinkShort}</span> →</b>
          </a>
        </div>
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-tooth" aria-hidden="true" />
          <div className="home-wrap home-hero-grid">
            <div className="home-hero-copy">
              <p className="home-eyebrow"><span className="home-dot" aria-hidden="true" />{t.eyebrow}</p>
              <h1 id="home-title">{t.title}</h1>
              <p className="home-tagline">{t.tagline}</p>
              <form className="home-search" role="search" onSubmit={find}>
                <label className="home-search-field">
                  <SearchIcon />
                  <input type="search" placeholder={t.search} aria-label={t.search} value={filter.query} enterKeyHint="search"
                    onChange={(e) => filter.setQuery(e.target.value)} />
                </label>
                <button type="submit" className="home-btn home-btn-primary home-search-go">{t.find}</button>
              </form>
              {topics === null && lang !== 'en' && <div className="home-prices home-prices-wait" aria-hidden="true" />}
              {/* Страницы цен — по-русски и по-кыргызски, английских нет: на английской главной строку не показываем */}
              {popular.length > 0 && lang !== 'en' && (
                <nav className="home-prices" aria-label={t.prices}>
                  <span>{t.prices}:</span>
                  {popular.map((p) => <a key={p.slug} href={langHref(p.url, priceLang)}>{p.title}</a>)}
                </nav>
              )}
              <HomeStats lang={lang} />
              <HomeTicker items={t.ticker} />
              <p className="home-clinic-cta">{t.clinicAsk} <a href="#for-clinics">{t.whatTish}</a></p>
            </div>
            <BookingPreview t={t.preview} book={t.book} onBook={showClinics} />
          </div>
        </section>

        {inApp && <p className="home-wrap home-inapp">{t.inApp}</p>}

        {/* «Подобрать клинику» (2026-12-02): город крупно, «опишите, что беспокоит», «дешевле всего», «лучшая оценка»… с «почему здесь» */}
        {Array.isArray(clinics) && clinics.length > 1 && (
          <div className="home-wrap">
            <ClinicPicker clinics={clinics} topics={topics ?? []} lang={lang} city={filter.city} cities={filter.cities} onCity={filter.setCity}
              host={{ onPick: setPick, onShow: toList }} />
          </div>
        )}

        {/* «Болит зуб? Свободно сегодня» — сразу под первым экраном: человеку к врачу сегодня — есть что нажать. Пусто — блока нет */}
        <div className="home-wrap home-free-today"><FreeToday lang={lang} city={filter.city} /></div>

        <section className="home-wrap home-list" ref={results} aria-labelledby="home-list-title" aria-busy={clinics === null}>
          <div className="home-list-head">
            <h2 id="home-list-title" ref={listTitle} tabIndex={-1}>{t.list}{Array.isArray(clinics) && clinics.length > 0 && <span className="home-count">{rows.length}</span>}</h2>
            <a className="home-all-filters" href="/clinics">{t.allFilters} →</a>
          </div>
          {picked && (
            <div className="home-picked" role="status">
              <p>{t.picked}{picked.chosen && <>: <strong>{picked.chosen}</strong></>}</p>
              <button type="button" className="home-btn" onClick={picked.reset}>{t.reset}</button>
              {picked.relaxText && <p className="home-picked-note">{picked.relaxText}</p>}
            </div>
          )}
          {pickHint && <p className="home-pick-hint" role="status">👇 {t.preview.hint}</p>}
          {clinics === 'error' ? <p className="home-message">{t.error}</p> : clinics === null ? (
            <div className="home-grid" role="status" aria-label={t.loading}>
              {[0, 1, 2].map((i) => <div key={i} className="home-card home-skeleton" aria-hidden="true" />)}
            </div>
          ) : clinics.length === 0 ? <p className="home-message">{t.empty}</p> : rows.length === 0 ? (
            <div className="home-message">
              <p>{t.nothing}</p>
              <button type="button" className="home-btn" onClick={reset}>{t.showAll}</button>
            </div>
          ) : (
            <div className="home-grid">
              {rows.map(({ c, hits, reasons, book }) => <ClinicCard key={c.pageUrl} c={c} t={t} lang={lang} inApp={inApp} hits={hits} reasons={reasons} book={book} />)}
            </div>
          )}
        </section>

        <section className="home-wrap home-steps reveal" aria-labelledby="home-steps-title">
          <h2 id="home-steps-title">{t.stepsTitle}</h2>
          <ol>
            {t.steps.map(([title, text], i) => (
              <li key={title}><span className="home-step-n" aria-hidden="true">{i + 1}</span><strong>{title}</strong><span>{text}</span></li>
            ))}
          </ol>
          {/* Записался на сайте без Telegram — как подключить бота: «Поделиться номером» подтянет запись (PatientPhoneLink) */}
          <TelegramPerks lang={lang} compact className="home-tg-perks" />
        </section>

        {/* Плашка со скосом и зубом (как на /about) — перед главой «Для клиник» */}
        <div className="home-wrap home-banner-wrap reveal">
          <a className="home-banner" href="/about">
            <span>{t.banner[0]}<strong>{t.banner[1]}</strong>{t.banner[2]}</span>
            <img src={LOGO_TOOTH} alt="" width={85} height={120} loading="lazy" />
          </a>
        </div>

        {/* Раздел для клиник — только ru и ky (клиники Кыргызстана): с English страницы — по-русски */}
        <HomeForClinics lang={lang === 'en' ? 'ru' : lang} links={links} />
        <HomeForLabs lang={lang === 'en' ? 'ru' : lang} />
      </main>

      <footer className="home-footer">
        <div className="home-wrap home-footer-grid">
          <div className="home-footer-brand">
            <span className="home-brand"><img src={LOGO} alt="" width={28} height={28} /><span>Tish</span></span>
            <span>{t.made} 🇰🇬</span>
            <span>{t.footerAbout}</span>
          </div>
          <nav aria-label={t.patients}>
            <strong>{t.patients}</strong>
            <a href="/clinics">{t.allClinics}</a>
            <a href="/prices">{t.prices}</a>
            {/* «Мои записи» вне Telegram — вход подтверждением в боте (ADR 0011 бэкенда) */}
            <a href="/my">{lang === 'en' ? 'My account (in Russian)' : MY[lang]}</a>
            <a href="#faq">{t.faq}</a>
          </nav>
          {/* «Клиникам» и под ними «Лабораториям» — в одной колонке: пятая колонка на 768px не помещается */}
          <div className="home-footer-col">
            <nav aria-label={t.clinics}>
              <strong>{t.clinics}</strong>
              <a href="/about">{t.about}</a>
              <a href="/tour">{t.tour}</a>
              <a href="/guide">{t.guide}</a>
              <a href={homeSignupLink('home')}>{t.join}</a>
              {signedIn ? <button type="button" className="link" onClick={signedIn}>{t.openApp}</button> : <a href="/login">{t.login}</a>}
            </nav>
            <nav aria-label={t.labs}>
              <strong>{t.labs}</strong>
              <a href={LAB_PAGE}>{t.labAbout}</a>
              <a href={LAB_CABINET}>{t.labLogin}</a>
              <a href={LAB_SIGNUP}>{t.labSignup}</a>
            </nav>
          </div>
          <section className="home-contact" aria-labelledby="home-contact-title">
            <strong id="home-contact-title">{t.contact}</strong>
            <TishContacts t={t} links={links} />
          </section>
        </div>
        <div className="home-wrap home-legal">
          <span>© {new Date().getFullYear()} Tish</span>
          <a href="/privacy">{LEGAL_UI[lang].privacy}</a>
          <a href="/terms">{LEGAL_UI[lang].terms}</a>
          <a href="/articles">{t.articles}</a>
          <span className="legal-entity">{legalLine(lang)}</span>
        </div>
      </footer>
    </div>
  )
}

type Texts = (typeof TEXTS)[Lang]

/** Строка списка: клиника, найденные услуги по поиску; из подборки — «почему здесь» и ссылка на запись (окно «Свободно сегодня»). */
type Row = { c: DirectoryClinic; index: number; hits: CatalogService[]; price: number | null; reasons?: Reason[]; book?: string }

/**
 * Связь с Tish в подвале (2026-12-04, владелец: «снизу нету данных меня»): не просто кнопки, а сами контакты — номер
 * WhatsApp, «Позвонить» с номером, Instagram @tish.app.kg, Telegram поддержки и канал. Номера и Telegram — из «Сведений о
 * платформе» (/web/links), пусто — адреса Tish по умолчанию (lib/brand.ts). Почты нет: её нет ни в /web/links, ни в коде.
 */
function TishContacts({ t, links }: { t: Texts; links: Links }) {
  const wa = links.supportWhatsapp || TISH_WHATSAPP
  const phone = links.supportPhone || TISH_PHONE
  const support = links.supportUrl || TISH_TELEGRAM
  const out = { target: '_blank', rel: 'noopener noreferrer' }
  const row = (icon: ReactNode, label: string, value: string, num = false) => (
    <>{icon}<span><small>{label}</small>{' '}<strong className={num ? 'num' : undefined}>{value}</strong></span></>
  )
  return (
    <ul className="home-contacts">
      <li><a href={tishWhatsapp(t.waText, wa)} {...out}>{row(<WhatsAppIcon />, 'WhatsApp', localPhone(wa), true)}</a></li>
      <li><a href={`tel:+${phone.replace(/\D/g, '')}`}>{row(<PhoneIcon />, t.call, localPhone(phone), true)}</a></li>
      <li><a href={TISH_INSTAGRAM} {...out}>{row(<InstagramIcon />, 'Instagram', TISH_INSTAGRAM_NAME)}</a></li>
      <li><a href={support} {...out}>{row(<TelegramIcon />, t.tgSupport, tgHandle(support) ?? t.tgWrite)}</a></li>
    </ul>
  )
}

/**
 * Карточка клиники: буква-аватар, название, адрес, оценка «★ 5,0 по 18 проверенным отзывам» и «✓ Проверена Tish» одной строкой,
 * врачи метками, «Записаться». Из подборки — вместо строки оценки «почему здесь» (оценка — среди причин).
 */
function ClinicCard({ c, t, lang, inApp, hits = [], reasons, book }: {
  c: DirectoryClinic; t: Texts; lang: Lang; inApp: boolean; hits?: CatalogService[]; reasons?: Reason[]; book?: string
}) {
  const name = c.name || t.clinic
  const address = withCity(c.address, c.city ? cityName(c.city, lang) : c.city)
  const shown = c.doctors.slice(0, DOCTOR_TAGS)
  const rest = c.doctors.length - shown.length
  // Instagram и похожие: t.me там часто не открывает Telegram — сразу tg://
  const telegram = c.telegramUrl ? (inApp && tgLink(c.telegramUrl)) || c.telegramUrl : null
  const rating = ratingLine(c.rating, lang)
  const why: Reason[] = reasons ?? (rating ? [{ text: rating }] : [])
  return (
    <article className="home-card">
      <div className="home-card-head">
        <ClinicAvatar name={name} logo={c.logoUrl} />
        <div className="home-card-title">
          <h3><a href={c.pageUrl}>{name}</a></h3>
          {address && (
            <p className="home-address">
              <PinIcon />{address}
              {c.mapUrl && /^https?:/i.test(c.mapUrl) && <> · <a href={c.mapUrl} target="_blank" rel="noopener noreferrer">{t.map}</a></>}
            </p>
          )}
          <a className="home-card-more" href={c.pageUrl}>{t.more} →</a>
        </div>
      </div>
      {(why.length > 0 || c.verified) && (
        <ul className={reasons ? 'home-why picked' : 'home-why'} aria-label={reasons ? t.why : undefined}>
          {why.map((r) => <li key={r.text} className={r.main ? 'main' : undefined}>{r.text}</li>)}
          {c.verified && <li className="ok">{PICK_TEXTS[lang].verified}</li>}
        </ul>
      )}
      {/* Нашлась услуга по поиску — она с ценой «от» (из прайса клиники) */}
      {hits.length > 0 && (
        <ul className="home-hits">
          {hits.slice(0, 3).map((h) => (
            <li key={h.name}><span>{h.name}</span>{h.priceSom != null && <span className="num">{t.from(new Intl.NumberFormat('ru-RU').format(h.priceSom))}</span>}</li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <ul className="home-tags" aria-label={t.doctors}>
          {shown.map((d) => (
            <li key={d.fullName}>
              {d.photoUrl ? <img src={d.photoUrl} alt="" width={22} height={22} /> : <span className="home-tag-ini" aria-hidden="true">{initials(d.fullName)}</span>}
              {d.fullName}
            </li>
          ))}
          {rest > 0 && <li className="home-tag-more">{t.more_doctors(rest)}</li>}
        </ul>
      )}
      <div className="home-card-actions">
        <a className="home-btn home-btn-primary" href={book ?? c.bookingUrl ?? c.pageUrl}>{t.book}</a>
        {telegram && <a className="home-btn" href={telegram} target={telegram.startsWith('tg:') ? undefined : '_blank'} rel="noopener noreferrer">{t.telegram}</a>}
      </div>
    </article>
  )
}

/** Переключатель языка шапки: коротко «Рус | Кыр», чтобы влезал в телефон рядом со входом. */
function HomeLang({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div className="home-lang" role="group" aria-label="Тил / Язык / Language">
      <button type="button" lang="ru" aria-pressed={lang === 'ru'} aria-label="Русский" onClick={() => onChange('ru')}>Рус</button>
      <button type="button" lang="ky" aria-pressed={lang === 'ky'} aria-label="Кыргызча" onClick={() => onChange('ky')}>Кыр</button>
      <button type="button" lang="en" aria-pressed={lang === 'en'} aria-label="English" onClick={() => onChange('en')}>Eng</button>
    </div>
  )
}

/** Время в примере — вымышленные окна, не данные врача; у каждого дня свои. */
const PREVIEW_TIMES = [
  ['09:00', '10:30', '12:00', '14:30', '16:00', '17:30'],
  ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00'],
  ['10:00', '11:30', '13:00', '15:00', '16:30', '18:00'],
  ['09:00', '09:30', '11:30', '13:30', '15:00', '16:30'],
]

/**
 * Бегущая строка первого экрана: что даёт запись через Tish (те же пункты, что в TelegramPerks и «Что видит пациент»).
 * Список дважды — лента бесшовная; второй — только для глаз. «Уменьшить движение» — стоит и переносится (home.css).
 */
function HomeTicker({ items }: { items: readonly string[] }) {
  return (
    <div className="home-ticker">
      <ul className="home-ticker-track">
        {items.map((x) => <li key={x}>{x}</li>)}
        {items.map((x) => <li key={`2-${x}`} aria-hidden="true">{x}</li>)}
      </ul>
    </div>
  )
}

/**
 * Пример записи справа в шапке (компьютер): день и время можно выбрать, как в настоящей записи, а «Записаться» — плавно
 * к списку клиник с подсказкой «Выберите клинику…»: врач тут вымышленный, поэтому в углу метка «Пример».
 */
function BookingPreview({ t, book, onBook }: { t: Texts['preview']; book: string; onBook: () => void }) {
  const [day, setDay] = useState(1)
  const [time, setTime] = useState(3)
  return (
    <div className="home-preview">
      <div className="home-preview-card" role="group" aria-label={t.label}>
        <span className="home-preview-example">{t.example}</span>
        <div className="home-preview-doc">
          <span className="home-avatar small" aria-hidden="true">Д</span>
          <span><strong>{t.doctor}</strong><span>{t.free}</span></span>
        </div>
        <div className="home-preview-days">
          {t.days.map((d, i) => (
            <button key={d} type="button" aria-pressed={day === i} className={day === i ? 'on' : undefined}
              onClick={() => { setDay(i); setTime(-1) }}><small>{d}</small>{i + 8}</button>
          ))}
        </div>
        <div className="home-preview-times">
          {(PREVIEW_TIMES[day] ?? []).map((x, i) => (
            <button key={x} type="button" aria-pressed={time === i} className={time === i ? 'on' : undefined} onClick={() => setTime(i)}>{x}</button>
          ))}
        </div>
        <button type="button" className="home-preview-btn" onClick={onBook}>{book}</button>
      </div>
      <img className="home-preview-tooth" src={LOGO_TOOTH} alt="" width={92} height={130} />
      {/* Плашки того, что пациент получит после записи — всплывают и мягко парят вокруг примера */}
      <ul className="home-floats" aria-hidden="true">
        {t.floats.map((f, i) => <li key={f} style={{ '--i': i } as CSSProperties}>{f}</li>)}
      </ul>
    </div>
  )
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z" /><path d="M9.2 8.6c.2-.5.5-.5.8-.5h.5l.9 2.1-.6.8c.5 1 1.3 1.8 2.3 2.3l.8-.6 2.1.9v.5c0 .3 0 .6-.5.8-.8.4-1.8.3-3.4-.7a9 9 0 0 1-2.4-2.4c-1-1.6-1.1-2.6-.7-3.4Z" />
    </svg>
  )
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M21 4 3 11l6 2.5L11.5 20l3-4.2 4.5 3.2L21 4Z" /><path d="m9 13.5 7.5-5.5" />
    </svg>
  )
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg className="home-search-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
  )
}

function PinIcon() {
  return (
    <svg className="home-pin" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

/**
 * Значок клиники в карточке: её логотип (V368, «Настройки → сайт/документы»), если загружен, на белой плашке целиком;
 * нет логотипа или не загрузился — первая буква названия (владелец 2026-12-17: «в аватарку клиник поставь лого»).
 */
function ClinicAvatar({ name, logo }: { name: string; logo?: string | null }) {
  const [broken, setBroken] = useState(false)
  if (logo && !broken) {
    return <img className="home-avatar is-logo" src={logo} alt="" width={52} height={52} loading="lazy" decoding="async" onError={() => setBroken(true)} />
  }
  return <span className="home-avatar" aria-hidden="true">{initials(name).charAt(0) || 'T'}</span>
}
