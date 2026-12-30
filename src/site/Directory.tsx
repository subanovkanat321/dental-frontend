import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { ClinicFilters } from '../lib/ClinicFilters'
import { SEARCH_FROM, useClinicFilter, withCity } from '../lib/clinicSearch'
import { languagesText, speaksMore } from '../lib/doctorLanguages'
import { amenityFlags, CATALOG_FLAGS, catalogRows, doctorLanguages, hasFlag, kmText, LANG_LABELS, ONE_IS_ENOUGH, PRICE_CHIPS, useCatalogFlags, type CatalogEntry, type CatalogFlag } from '../lib/catalogFilter'
import { promoDetails, promoPageUrl } from '../lib/catalogPromo'
import { LOGO } from '../lib/logo'
import { useNearMe } from '../lib/nearMe'
import { VERIFIED_TEXTS } from '../lib/verified'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { priceTopicFor, searchClinic } from '../lib/serviceSearch'
import { CityPlaces } from './CityPlaces'
import { forDoctors, isShop, mapFromUrl, mapToUrl, tabFromUrl, tabToUrl, useCityPlaces, type PlacesTab } from './cityPlacesData'
import { ClinicPicker, type PickState } from './ClinicPicker'
import type { Reason } from '../lib/pick'
import { FreeToday } from './FreeToday'
import { OtherClinics } from './OtherClinics'
import { otherRows, useOtherClinics } from './otherClinicsData'
import { UI as LEGAL_UI } from './legal/labels'
import { InAppHint } from './InAppHint'
import { LangSwitch } from './LangSwitch'
import { PageToc } from './PageToc'
import { RatingBadge } from './Reviews'
import { SignupPill, SiteHeader } from './SiteHeader'
import { OFFER_I18N } from '../lib/brand'
import { TelegramPerks } from './TelegramPerks'
import { HelpFab } from './HelpFab'
import { tidyRole } from './tidyRole'
import type { PriceTopic } from './Prices'
import { getJson, inAppBrowser, initials, tgLink, useSiteLang, type DirectoryClinic } from './web'
import { LineIcon } from '../layout/LineIcon'
import { Loading } from '../layout/Loading'
// Заголовки подборки и карточек — 700 (picker.css); раньше шрифт приходил вместе с сайтом клиники
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/latin-700.css'

// Карта (Leaflet и файл городов) — своим куском, только когда её открыли
const CatalogMap = lazy(() => import('./map/CatalogMap'))

const TEXTS = {
  ru: {
    title: 'Запись к стоматологу', tagline: 'Выберите клинику или врача и запишитесь за минуту — на сайте или в Telegram. Бот напомнит о приёме 😊',
    search: 'Клиника, врач, адрес или услуга', cities: 'Город', allCities: 'Все города', showAll: 'Показать все клиники', book: 'Записаться в Telegram', bookWeb: 'Без Telegram — записаться на сайте', bookSite: 'Записаться на сайте клиники', more: 'Врачи, услуги и цены', site: 'Сайт клиники: врачи, услуги и цены', map: 'На карте', doctors: 'Врачи',
    clinic: 'Стоматология', nothing: 'Ничего не нашлось — попробуйте другое слово.', nothingTish: 'Среди клиник с онлайн-записью не нашлось — посмотрите ниже.', empty: 'Клиники скоро появятся здесь.',
    forClinics: 'Для клиник', about: 'О Tish', back: 'Назад', login: 'Вход для клиники', join: OFFER_I18N.ru.full,
    staff: 'Вы врач или руководитель клиники? Войти в CRM', staffWide: 'Для врачей → Вход в CRM', staffShort: 'Вход для врачей',
    error: 'Не удалось загрузить список — обновите страницу через минуту.', loading: 'Загрузка…',
    inAppTop: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или «📲 открыть Telegram» у клиники.', openTg: 'открыть Telegram',
    filters: 'Фильтры', price: 'Цена', anyPrice: 'Любая', upTo: (n: string) => `до ${n} сом`, from: (n: string) => `от ${n} сом`,
    openNow: 'Открыто сейчас', weekends: 'Работают в выходные', kids: 'Детский врач', noPrice: 'цену уточните в клинике',
    kyrgyz: '🗣 Кыргызча', promos: '🎁 Акции', promo: '🎁 Акция', installments: 'Рассрочка', anesthesia: '😴 Наркоз/седация', ct: '🩻 КТ на месте', kidsZone: '🧸 Детская зона', kidsClinics: '🧸 Детские клиники', kidsClinic: '🧸 Детская клиника', allOn: '🦷 All-on-4', away: (km: string) => `${km} от вас`,
    onMap: 'На карте', tabs: 'Что ищете', tabClinics: 'Клиники', tabShops: 'Магазины', tabDoctors: 'Для врачей', nearMe: '📍 Рядом со мной', nearAsking: 'Ищем, где вы…', nearDenied: 'Не получилось узнать, где вы — разрешите доступ к геопозиции в браузере.',
    nearHint: 'Ближе — выше. Где вы, знает только ваш телефон: мы это не сохраняем и никуда не отправляем.',
    picked: 'Подобрано', reset: 'Сбросить', why: 'Почему здесь',
    menu: 'Разделы страницы', menuTitle: 'На этой странице', ourClinics: 'Наши клиники', finder: 'Подобрать клинику', freeToday: 'Свободно сегодня',
    prices: 'Цены на услуги', pricesFor: (what: string, where: string) => `Цены на ${what}${where ? ` ${where}` : ''}`,
  },
  ky: {
    title: 'Тиш дарыгерине жазылуу', tagline: 'Клиниканы же дарыгерди тандап, бир мүнөттө жазылыңыз — сайтта же Telegram аркылуу. Бот эскертет 😊',
    search: 'Клиника, дарыгер, дарек же кызмат', cities: 'Шаар', allCities: 'Бардык шаарлар', showAll: 'Бардык клиникаларды көрсөтүү', book: 'Telegram аркылуу жазылуу', bookWeb: 'Telegram’сыз — сайтта жазылуу', bookSite: 'Клиниканын сайтында жазылуу', more: 'Дарыгерлер, кызматтар жана баалар', site: 'Клиниканын сайты: дарыгерлер, кызматтар жана баалар', map: 'Картада', doctors: 'Дарыгерлер',
    clinic: 'Стоматология', nothing: 'Эч нерсе табылган жок — башка сөз менен издеңиз.', nothingTish: 'Онлайн жазылуусу бар клиникалардан табылган жок — төмөндөн караңыз.', empty: 'Клиникалар жакында ушул жерде болот.',
    forClinics: 'Клиникалар үчүн', about: 'Tish жөнүндө', back: 'Артка', login: 'Клиника үчүн кирүү', join: OFFER_I18N.ky.full,
    staff: 'Сиз клиниканын дарыгерисизби же жетекчисисизби? CRMге кирүү', staffWide: 'Дарыгерлерге → CRMге кирүү', staffShort: 'Дарыгерлерге кирүү',
    error: 'Тизме жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    inAppTop: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» же клиниканын «📲 Telegram’ды ачуу» баскычын басыңыз.', openTg: 'Telegram’ды ачуу',
    filters: 'Чыпкалар', price: 'Баасы', anyPrice: 'Баары', upTo: (n: string) => `${n} сомго чейин`, from: (n: string) => `${n} сомдон баштап`,
    openNow: 'Азыр ачык', weekends: 'Дем алыш күндөрү иштейт', kids: 'Балдар дарыгери', noPrice: 'баасын клиникадан сураңыз',
    kyrgyz: '🗣 Кыргызча', promos: '🎁 Акциялар', promo: '🎁 Акция', installments: 'Бөлүп төлөө', anesthesia: '😴 Наркоз/седация', ct: '🩻 КТ ушул жерде', kidsZone: '🧸 Балдар бурчу', kidsClinics: '🧸 Балдар клиникалары', kidsClinic: '🧸 Балдар клиникасы', allOn: '🦷 All-on-4', away: (km: string) => `сизден ${km}`,
    onMap: 'Картада', tabs: 'Эмне издейсиз', tabClinics: 'Клиникалар', tabShops: 'Дүкөндөр', tabDoctors: 'Дарыгерлерге', nearMe: '📍 Мага жакын', nearAsking: 'Кайда экениңизди издеп жатабыз…', nearDenied: 'Кайда экениңиз аныкталган жок — браузерде геолокацияга уруксат бериңиз.',
    nearHint: 'Жакыныраагы — жогоруда. Кайда экениңизди телефонуңуз гана билет: сактабайбыз, эч жакка жибербейбиз.',
    // Страницы цен пока по-русски
    picked: 'Тандалды', reset: 'Тазалоо', why: 'Эмне үчүн бул жерде',
    menu: 'Барактын бөлүмдөрү', menuTitle: 'Ушул баракта', ourClinics: 'Клиникалар', finder: 'Клиника тандап берели', freeToday: 'Бүгүн бош убакыт',
    prices: 'Кызматтардын баалары', pricesFor: (what: string, where: string) => `Цены на ${what}${where ? ` ${where}` : ''}`,
  },
  en: {
    title: 'Book a dentist', tagline: 'Choose a clinic or a dentist and book in a minute — on the site or in Telegram. The bot will remind you 😊',
    search: 'Clinic, dentist, address or service', cities: 'City', allCities: 'All cities', showAll: 'Show all clinics', book: 'Book in Telegram', bookWeb: 'No Telegram — book on the site', bookSite: 'Book on the clinic’s site', more: 'Dentists, services and prices', site: 'Clinic site: dentists, services and prices', map: 'On the map', doctors: 'Dentists',
    clinic: 'Dental clinic', nothing: 'Nothing found — try another word.', nothingTish: 'No match among clinics with online booking — see below.', empty: 'Clinics will appear here soon.',
    forClinics: 'For clinics', about: 'About Tish', back: 'Back', login: 'Clinic login', join: OFFER_I18N.en.full,
    staff: 'Are you a dentist or clinic manager? Log in to the CRM', staffWide: 'For dentists → CRM login', staffShort: 'Dentist login',
    error: 'Couldn’t load the list — please refresh in a minute.', loading: 'Loading…',
    inAppTop: 'Opened from Instagram? If Telegram doesn’t open, tap ⋮ at the top → “Open in browser”, or “📲 open Telegram” on the clinic.', openTg: 'open Telegram',
    filters: 'Filters', price: 'Price', anyPrice: 'Any', upTo: (n: string) => `up to ${n} som`, from: (n: string) => `from ${n} som`,
    openNow: 'Open now', weekends: 'Open at weekends', kids: 'Kids’ dentist', noPrice: 'ask the clinic for the price',
    kyrgyz: '🗣 Kyrgyz', promos: '🎁 Offers', promo: '🎁 Offer', installments: 'Installments', anesthesia: '😴 Anesthesia/sedation', ct: '🩻 CT on site', kidsZone: '🧸 Kids’ area', kidsClinics: '🧸 Children’s clinics', kidsClinic: '🧸 Children’s clinic', allOn: '🦷 All-on-4', away: (km: string) => `${km} from you`,
    onMap: 'On the map', tabs: 'What are you looking for', tabClinics: 'Clinics', tabShops: 'Shops', tabDoctors: 'For dentists', nearMe: '📍 Near me', nearAsking: 'Finding your location…', nearDenied: 'Couldn’t find your location — allow location access in your browser.',
    nearHint: 'Closest first. Only your phone knows where you are: we don’t save it or send it anywhere.',
    // Страницы цен пока по-русски
    picked: 'Picked for you', reset: 'Reset', why: 'Why it’s here',
    menu: 'Page sections', menuTitle: 'On this page', ourClinics: 'Our clinics', finder: 'Find a clinic', freeToday: 'Free today',
    prices: 'Prices (in Russian)', pricesFor: (what: string, where: string) => `Цены на ${what}${where ? ` ${where}` : ''}`,
  },
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const base = (c: DirectoryClinic) => [c.name, c.address, c.city, ...c.doctors.map((d) => d.fullName)]

/** Клиника каталога — для фильтров и порядка (lib/catalogFilter, общий с Mini App). */
const entryOf = (c: DirectoryClinic): CatalogEntry => ({
  base: base(c), services: c.services, openNow: c.openNow, weekends: c.weekends, kids: c.kids, kidsClinic: c.audience === 'KIDS', languages: doctorLanguages(c.doctors),
  promo: Boolean(c.promos?.length), verified: c.verified, installments: c.installments, allOn: c.allOn, ...amenityFlags(c.amenities),
  point: c.lat != null && c.lon != null ? { lat: c.lat, lon: c.lon } : null,
})

/**
 * Фильтры каталога в адресе (?q=удаление&max=3000&open=1&weekend=1&kids=1) — ссылкой можно поделиться. Только
 * фильтры: ни имени, ни телефона здесь нет и не будет.
 */
function fromUrl() {
  const p = new URLSearchParams(window.location.search)
  const max = Number(p.get('max'))
  return {
    q: (p.get('q') ?? '').slice(0, 100), max: Number.isInteger(max) && max > 0 ? max : null,
    flags: new Set<CatalogFlag>(CATALOG_FLAGS.filter((f) => p.get(f) === '1')),
  }
}

function toUrl(q: string, max: number | null, flags: Set<CatalogFlag>) {
  const url = new URL(window.location.href)
  const set = (key: string, value: string | null) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key))
  set('q', q.trim() || null)
  set('max', max ? String(max) : null)
  for (const f of CATALOG_FLAGS) set(f, flags.has(f) ? '1' : null)
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
}

/**
 * Общий каталог /clinics: клиники и врачи, к кому можно записаться. Без Telegram и входа. Сверху — «Болит зуб? Свободно
 * сегодня»; поиск понимает услугу («удаление», «чистка», «детский») — тогда у клиники цена «от» и фильтр «до N сом»,
 * клиники с услугой — первыми, дешевле — выше; фильтры «Открыто сейчас», «Работают в выходные», «Детский врач», «Кыргызча» (язык приёма в профиле врача); ссылки на страницы цен.
 */
export function Directory() {
  const [lang, setLang] = useSiteLang(true)
  const t = TEXTS[lang]
  const [clinics, setClinics] = useState<DirectoryClinic[] | null | 'error'>(null)
  // «Всё для зубов» (2026-12-30): рядом с клиниками — магазины для пациентов, лаборатории и склады для врачей
  const city = useCityPlaces()
  const [tab, setTab] = useState(tabFromUrl)
  const [onMap, setOnMap] = useState(mapFromUrl)
  const allOthers = useOtherClinics()
  const [initial] = useState(fromUrl)
  const { flags, toggle, max, setMax, reset } = useCatalogFlags(initial)
  // Страницы цен (/prices): ссылка под поиском по услуге и список внизу — для пациентов и поисковиков
  const [topics, setTopics] = useState<PriceTopic[]>([])
  useEffect(() => {
    void getJson<DirectoryClinic[]>('/web/clinics').then(({ data }) => setClinics(data ?? 'error'))
    void getJson<PriceTopic[]>('/web/prices').then(({ data }) => setTopics(data ?? []))
  }, [])
  useEffect(() => {
    // Заголовок вкладки и поиска — с городом и тем, что ищут (2026-12-01: в Google было общее «Стоматологи — запись онлайн»)
    document.title = lang === 'ky' ? 'Бишкектин стоматологиялары — баалар, пикирлер, онлайн жазылуу | Tish'
      : lang === 'en' ? 'Dental clinics in Bishkek — prices, reviews, online booking | Tish' : 'Стоматологии Бишкека — цены, отзывы, онлайн-запись | Tish'
  }, [lang])
  const list = Array.isArray(clinics) ? clinics : []
  // Поиск по услуге полезен и при двух клиниках; без прайсов — как раньше, с шести клиник
  const withServices = list.some((c) => c.services?.length)
  const filter = useClinicFilter(list, base, {
    searchFrom: withServices ? 2 : SEARCH_FROM, initialQuery: initial.q,
    matches: (c, q) => searchClinic(base(c), c.services, q).match,
  })
  useEffect(() => {
    toUrl(filter.query, max, flags)
  }, [filter.query, max, flags])
  const query = filter.showSearch ? filter.query : ''
  // Нашлась услуга — фильтр цены и сортировка: с услугой первыми, дешевле выше, без цены — после
  // «📍 Рядом со мной» (V285): где пациент — только в памяти страницы, расстояние и порядок считаем здесь
  const near = useNearMe()
  const { rows: catalog, byService } = catalogRows(filter.shown, entryOf, query, flags, max, near.point)
  // «Подобрать клинику» не рисует своих карточек (2026-12-11, владелец: «почему клиники дублируются?»): выбрали кнопку, услугу
  // или описали, что беспокоит, — этот же список в порядке подборки, у карточек «почему здесь». Поиск, чипы и «до N сом»
  // сужают и его. В городе ничего — подборка из других городов (как она сама и пишет), поиск и чипы — к ним
  const [pick, setPick] = useState<PickState | null>(null)
  const picked = pick?.active ? pick : null
  const found: { c: DirectoryClinic; hits: typeof catalog[number]['hits']; km: number | null; reasons?: Reason[]; book?: string }[] = (() => {
    if (!picked) return catalog
    const source = picked.otherCities
      ? catalogRows(picked.rows.map((r) => r.c).filter((c) => !query.trim() || searchClinic(base(c), c.services, query).match), entryOf, query, flags, max, near.point).rows
      : catalog
    const byUrl = new Map(source.map((r) => [r.c.pageUrl, r]))
    return picked.rows.flatMap(({ c, reasons, book }) => {
      const row = byUrl.get(c.pageUrl)
      // Оценку карточка и так показывает (RatingBadge) — в «почему здесь» она только главной причиной («Лучшая оценка»)
      return row ? [{ c: row.c, hits: row.hits, km: row.km, reasons: reasons.filter((r) => r.main || !r.text.startsWith('★')), book }] : []
    })
  })()
  // Клиники не из Tish — ниже своих. Включили фильтр, цену или подборку — про них мы этого не знаем и не показываем
  const others = !picked && flags.size === 0 && !max ? otherRows(allOthers, query, filter.city, near.point) : []
  const listRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  /** «Посмотреть клиники (N)» и «Подобрать» — плавно к списку и фокус на «Наши клиники · N» (читалка прочтёт число). */
  const toList = () => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    listRef.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    titleRef.current?.focus({ preventScroll: true })
  }
  // Чип — только если хоть одна клиника под него подходит (или он уже включён, например из ссылки). «Открыто сейчас» и
  // подобные — от двух клиник; «Кыргызча» (V282) и «Акции» (V283) — когда есть хоть у одной
  const labels: Partial<Record<CatalogFlag, string>> = { open: t.openNow, weekend: t.weekends, kids: t.kids, ky: t.kyrgyz, ...LANG_LABELS, promo: t.promos,
    verified: VERIFIED_TEXTS[lang].filter, installments: t.installments, anesthesia: t.anesthesia, ct: t.ct, kidsZone: t.kidsZone, kidsClinic: t.kidsClinics, allOn: t.allOn }
  const entries = list.map(entryOf)
  const flagChips = CATALOG_FLAGS.filter((f) => labels[f])
    .filter((f) => flags.has(f) || ((ONE_IS_ENOUGH.has(f) || list.length > 1) && entries.some((e) => hasFlag(e, f))))
    .map((f) => [f, labels[f]!] as [CatalogFlag, string])
  const topic = priceTopicFor(query, topics)
  const topicCity = topic?.cities.find((c) => c.name === filter.city)
  const topicLink = topic && (topicCity && topic.cities.length > 1
    ? { url: `${topic.url}/${topicCity.slug}`, where: topicCity.where }
    : { url: topic.url, where: topic.cities.length === 1 ? topic.cities[0]!.where : '' })
  const priceChips = [...new Set([...PRICE_CHIPS, ...(max ? [max] : [])])].sort((a, b) => a - b)
  const resetAll = () => {
    filter.setQuery('')
    filter.setCity('')
    reset()
    near.off()
    pick?.reset()
  }
  const withPoints = entries.some((e) => e.point)
  const tabs: [PlacesTab, string][] = [['clinics', t.tabClinics]]
  if (city.places.some(isShop)) tabs.push(['shops', t.tabShops])
  if (city.labs.length > 0 || city.places.some(forDoctors)) tabs.push(['doctors', t.tabDoctors])
  // Ссылка на вкладку, где сейчас пусто (показ выключен), — просто каталог клиник
  const shownTab = tabs.some(([key]) => key === tab) ? tab : 'clinics'
  const tabButtons = tabs.length > 1 && (
    <div className="places-tabs" role="group" aria-label={t.tabs}>
      {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={shownTab === key} onClick={() => { setTab(key); tabToUrl(key) }}>{label}</button>)}
    </div>
  )
  const hasMap = withPoints || [...allOthers, ...city.labs, ...city.places.flatMap((p) => p.spots)].some((p) => p.lat != null)
  const mapOpen = onMap && hasMap
  const showMap = (on: boolean) => { setOnMap(on); mapToUrl(on) }
  return (
    // Ноутбук: карточки клиник сеткой в 2–3 колонки (site.css, .site-grid)
    <main className="site-page wide has-fab tish-look">
      {/* Сотрудники клиник набирают tish.kg и попадают сюда — вход в CRM видно сразу, маленькой ссылкой в шапке (2026-12-04,
          владелец: «слишком много места заняли» — отдельной полосы и большой шапки больше нет, «Подобрать клинику» — на первом экране) */}
      <SiteHeader back={t.back}>
        <span className="site-top-right">
          <a className="site-about dir-staff" href="/login" title={t.staff}>
            {t.staffWide}
          </a>
          {/* «Регистрация клиники» — в шапке сайта на всех страницах (2026-12-11); на телефоне коротко «Регистрация» */}
          <SignupPill lang={lang} />
          <LangSwitch lang={lang} onChange={setLang} compact en />
          {/* ≡ — разделы этой страницы; на телефоне сюда же уходит «Вход для врачей» (в шапке не помещался — страница ездила вбок) */}
          <PageToc label={t.menu} title={t.menuTitle}
            items={[{ id: 'finder-title', label: t.finder }, { id: 'free-today-title', label: t.freeToday }, { id: 'clinics-title', label: t.ourClinics },
              { id: 'catalog-prices', label: t.prices }]}
            links={[{ href: '/about', label: `${t.forClinics}: ${t.about}` }, { href: '/login', label: t.staffShort }]} />
        </span>
      </SiteHeader>
      <div className="dir-hero">
        <img src={LOGO} alt="" width={44} height={44} />
        <div><h1>{t.title}</h1><p>{t.tagline}</p></div>
      </div>
      <InAppHint text={t.inAppTop} link="" />
      {mapOpen ? (
        <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
          <CatalogMap lang={lang} tab={shownTab} clinics={found} others={others} labs={city.labs} places={city.places} tabs={tabButtons} me={near.point}
            locating={near.state.status === 'asking'} denied={near.state.status === 'denied'} onLocate={() => void near.toggle()} onList={() => showMap(false)} />
        </Suspense>
      ) : (tabButtons || hasMap) && (
        <div className="catalog-views">
          {tabButtons}
          {hasMap && <button type="button" className="btn map-open" onClick={() => showMap(true)}><LineIcon name="pin" size={18} />{t.onMap}</button>}
        </div>
      )}
      {/* «Подобрать клинику» (2026-12-02): город крупно — общий со списком ниже, кнопки «дешевле всего», «лучшая оценка»… */}
      {shownTab !== 'clinics' && <CityPlaces key={shownTab} lang={lang} tab={shownTab} labs={city.labs} places={city.places} />}
      {!mapOpen && shownTab === 'clinics' && list.length > 1 && <ClinicPicker clinics={list} topics={topics} lang={lang} city={filter.city} cities={filter.cities} onCity={filter.setCity}
        host={{ onPick: setPick, onShow: toList }} />}
      {!mapOpen && shownTab === 'clinics' && <FreeToday lang={lang} city={filter.city} />}
      {shownTab !== 'clinics' ? null : clinics === 'error' ? <p className="site-message">{t.error}</p> : clinics === null ? <Loading className="site-message" text={t.loading} /> : (
        <section className="catalog-list" aria-labelledby="clinics-title" ref={listRef}>
          {/* Явное начало списка (2026-12-08, владелец: при прокрутке незаметно, где начинаются клиники): «Наши клиники · 7» — сколько сейчас показано */}
          {clinics.length > 0 && <h2 id="clinics-title" className="catalog-title" ref={titleRef} tabIndex={-1}>{t.ourClinics} <span className="catalog-count num">· {found.length}</span></h2>}
          {picked && (
            <div className="catalog-picked" role="status">
              <p>{t.picked}{picked.chosen && <>: <strong>{picked.chosen}</strong></>}</p>
              <button type="button" className="btn" onClick={picked.reset}>{t.reset}</button>
              {picked.relaxText && <p className="catalog-picked-note">{picked.relaxText}</p>}
            </div>
          )}
          <ClinicFilters filter={filter} texts={t} lang={lang} cities={list.length <= 1} />
          {(flagChips.length > 0 || byService || withPoints) && (
            <div className="catalog-chips">
              {(flagChips.length > 0 || withPoints) && (
                <div className="city-chips" role="group" aria-label={t.filters}>
                  {withPoints && (
                    <button type="button" aria-pressed={near.state.status === 'on'} aria-busy={near.state.status === 'asking'}
                      onClick={() => void near.toggle()}>{near.state.status === 'asking' ? t.nearAsking : t.nearMe}</button>
                  )}
                  {flagChips.map(([f, label]) => (
                    <button key={f} type="button" aria-pressed={flags.has(f)} onClick={() => toggle(f)}>{label}</button>
                  ))}
                </div>
              )}
              {byService && (
                <div className="city-chips" role="group" aria-label={t.price}>
                  <button type="button" aria-pressed={!max} onClick={() => setMax(null)}>{t.anyPrice}</button>
                  {priceChips.map((n) => (
                    <button key={n} type="button" aria-pressed={max === n} onClick={() => setMax(max === n ? null : n)}>{t.upTo(som(n))}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {near.state.status === 'denied' && <p className="hint small" role="status">{t.nearDenied}</p>}
          {near.state.status === 'on' && <p className="hint small" role="status">{t.nearHint}</p>}
          {topic && topicLink && (
            <a className="price-link" href={topicLink.url}>{t.pricesFor(topic.genitive, topicLink.where)}
              {/* Полная цена по этапам (имплант под ключ…): самая низкая сумма среди клиник — считает сервер */}
              {topic.fullMinSom != null && <span className="price-link-full">· {lang === 'en' ? `≈ full treatment from ${som(topic.fullMinSom)} som` : `≈ всё лечение от ${som(topic.fullMinSom)} сом`}</span>} ›</a>
          )}
          {clinics.length === 0 ? <p className="site-message">{t.empty}</p> : found.length === 0 ? (
            <div className="site-message">
              <p>{others.length > 0 ? t.nothingTish : t.nothing}</p>
              <button type="button" className="btn" onClick={resetAll}>{t.showAll}</button>
            </div>
          ) : (
            <div className="site-grid">
              {found.map(({ c, hits, km, reasons, book }) => (
                <article key={c.pageUrl} className="site-card">
                  {/* Название — ссылка на сайт клиники (2026-12-04, владелец: «как перейти к сайту клиники? не кликабельно») */}
                  <h3 className="catalog-name"><a href={c.pageUrl}>{c.name || t.clinic}</a></h3>
                  <RatingBadge rating={c.rating} lang={lang} />
                  {/* Из «Подобрать клинику» — почему клиника здесь (главная причина полужирная) */}
                  {reasons && reasons.length > 0 && (
                    <ul className="catalog-why" aria-label={t.why}>
                      {reasons.map((r) => <li key={r.text} className={r.main ? 'main' : undefined}>{r.text}</li>)}
                    </ul>
                  )}
                  {(c.openNow || c.kids || c.promos?.length || c.verified || c.installments) && (
                    <p className="site-badges">
                      {c.verified && <VerifiedBadge lang={lang} className="site-badge verified" />}
                      {c.promos?.length ? <span className="site-badge promo">{t.promo}</span> : null}
                      {c.openNow && <span className="site-badge ok">{t.openNow}</span>}
                      {c.audience === 'KIDS' ? <span className="site-badge kids-clinic">{t.kidsClinic}</span> : c.kids && <span className="site-badge">{t.kids}</span>}
                      {c.installments && <span className="site-badge">{t.installments}</span>}
                    </p>
                  )}
                  {c.promos?.slice(0, 1).map((p) => (
                    <a key={p.code} className="catalog-promo" href={promoPageUrl(c.pageUrl, p)}>
                      <strong>🎁 {p.title}</strong><span>{promoDetails(p, lang)}</span>
                    </a>
                  ))}
                  {hits.length > 0 && (
                    <ul className="site-hits">
                      {hits.slice(0, 2).map((s) => (
                        <li key={s.name}><span>{s.name}</span>
                          <strong className="num">{s.priceSom != null ? t.from(som(s.priceSom)) : <span className="hint">{t.noPrice}</span>}</strong></li>
                      ))}
                    </ul>
                  )}
                  {(c.address || c.city || km != null) && <p>📍 {withCity(c.address, c.city)}
                    {km != null && <>{c.address || c.city ? ' · ' : ''}<strong className="num site-km">{t.away(kmText(km))}</strong></>}{c.mapUrl && <> · <a href={c.mapUrl} target="_blank" rel="noopener noreferrer">{t.map}</a></>}</p>}
                  <a className="catalog-site" href={c.pageUrl}>{t.site} →</a>
                  {c.doctors.length > 0 && (
                    <ul className="site-list" aria-label={t.doctors}>
                      {c.doctors.map((d) => (
                        <li key={d.fullName}>
                          {/* Вся строка врача — ссылка: на страницу врача, а нет её — к врачам на сайте клиники */}
                          <a className="site-doctor small site-doctor-link catalog-doctor" href={d.pageUrl || `${c.pageUrl}#vrachi`}>
                            {d.photoUrl ? <img src={d.photoUrl} alt="" width={40} height={40} /> : <span className="initials" aria-hidden="true">{initials(d.fullName)}</span>}
                            <span><strong>{d.fullName}</strong>
                              {(tidyRole(d.specialty) || d.about) && <span className="hint">{tidyRole(d.specialty) ?? d.about}</span>}
                              {speaksMore(d.languages) && <span className="hint small">🗣 {languagesText(d.languages, lang)}</span>}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="site-actions">
                    {c.telegramUrl && <a className="btn primary" href={c.telegramUrl} target="_blank" rel="noopener noreferrer">📲 {t.book}</a>}
                    {c.bookingUrl && <a className={c.telegramUrl ? 'btn' : 'btn primary'} href={book ?? c.bookingUrl}>🌐 {t.bookWeb}</a>}
                    {/* Запись на своём сайте клиники (V439): бота и формы Tish у неё нет */}
                    {!c.telegramUrl && !c.bookingUrl && c.ownBookingUrl && <a className="btn primary" href={c.ownBookingUrl} target="_blank" rel="noopener">🌐 {t.bookSite}</a>}
                  </div>
                  {c.telegramUrl && inAppBrowser() && tgLink(c.telegramUrl) && <a className="site-inapp-link" href={tgLink(c.telegramUrl)!}>📲 {t.openTg}</a>}
                </article>
              ))}
            </div>
          )}
          <OtherClinics lang={lang} rows={others} />
          {/* Записался на сайте без Telegram — как подключить бота (одна строка, под списком: верх остаётся «Подобрать клинику») */}
          {clinics.length > 0 && <TelegramPerks lang={lang} compact className="catalog-tg-perks" />}
        </section>
      )}
      {shownTab === 'clinics' && topics.length > 0 && (
        <nav className="price-related" aria-labelledby="catalog-prices">
          <h2 id="catalog-prices">{t.prices}</h2>
          <ul className="price-related-list">
            {topics.map((p) => <li key={p.slug}><a href={p.url}>{p.title}</a></li>)}
            {/* Статьи «Полезно знать» (/articles): сколько стоит имплант, болит зуб… — с ценами клиник */}
            <li><a href="/articles">📖 {lang === 'ky' ? 'Пайдалуу маалымат' : lang === 'en' ? 'Good to know (in Russian)' : 'Полезно знать'}</a></li>
          </ul>
        </nav>
      )}
      <HelpFab lang={lang} />
      <footer className="site-footer">{t.forClinics}: <a href="/about">{t.about}</a> · <a href="/login">{t.login}</a> · <a href="/start">{t.join}</a> · <a href="/privacy">{LEGAL_UI[lang].privacy}</a></footer>
    </main>
  )
}
