import { useEffect, useState } from 'react'

import { ClinicFilters } from '../lib/ClinicFilters'
import { SEARCH_FROM, useClinicFilter, withCity } from '../lib/clinicSearch'
import { fromPrice, priceTopicFor, searchClinic, sortedHits } from '../lib/serviceSearch'
import { FreeToday } from './FreeToday'
import { InAppHint, LangSwitch } from './ClinicSite'
import { RatingBadge } from './Reviews'
import { SiteHeader } from './SiteHeader'
import type { PriceTopic } from './Prices'
import { getJson, inAppBrowser, initials, tgLink, useSiteLang, type DirectoryClinic } from './web'
import { Loading } from '../layout/Loading'

const TEXTS = {
  ru: {
    title: 'Запись к стоматологу', tagline: 'Выберите клинику или врача и запишитесь в Telegram за минуту — бот напомнит о приёме 😊',
    search: 'Клиника, врач, адрес или услуга', cities: 'Город', allCities: 'Все города', showAll: 'Показать все клиники', book: 'Записаться в Telegram', bookWeb: 'Без Telegram — записаться на сайте', more: 'Врачи, услуги и цены', map: 'На карте', doctors: 'Врачи',
    clinic: 'Стоматология', nothing: 'Ничего не нашлось — попробуйте другое слово.', empty: 'Клиники скоро появятся здесь.',
    forClinics: 'Для клиник', about: 'О Tish', back: 'Назад', login: 'Вход для клиники', join: 'Подключить клинику',
    staff: 'Вы врач или руководитель клиники?', staffLogin: 'Войти в CRM',
    error: 'Не удалось загрузить список — обновите страницу через минуту.', loading: 'Загрузка…',
    inAppTop: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или «📲 открыть Telegram» у клиники.', openTg: 'открыть Telegram',
    filters: 'Фильтры', price: 'Цена', anyPrice: 'Любая', upTo: (n: string) => `до ${n} сом`, from: (n: string) => `от ${n} сом`,
    openNow: 'Открыто сейчас', weekends: 'Работают в выходные', kids: 'Детский врач', noPrice: 'цену уточните в клинике',
    kyrgyz: '🗣 Кыргызча', speaksKy: 'кыргызча',
    prices: 'Цены на услуги', pricesFor: (what: string, where: string) => `Цены на ${what}${where ? ` ${where}` : ''}`,
  },
  ky: {
    title: 'Тиш дарыгерине жазылуу', tagline: 'Клиниканы же дарыгерди тандап, Telegram аркылуу бир мүнөттө жазылыңыз — бот эскертет 😊',
    search: 'Клиника, дарыгер, дарек же кызмат', cities: 'Шаар', allCities: 'Бардык шаарлар', showAll: 'Бардык клиникаларды көрсөтүү', book: 'Telegram аркылуу жазылуу', bookWeb: 'Telegram’сыз — сайтта жазылуу', more: 'Дарыгерлер, кызматтар жана баалар', map: 'Картада', doctors: 'Дарыгерлер',
    clinic: 'Стоматология', nothing: 'Эч нерсе табылган жок — башка сөз менен издеңиз.', empty: 'Клиникалар жакында ушул жерде болот.',
    forClinics: 'Клиникалар үчүн', about: 'Tish жөнүндө', back: 'Артка', login: 'Клиника үчүн кирүү', join: 'Клиниканы туташтыруу',
    staff: 'Сиз клиниканын дарыгерисизби же жетекчисисизби?', staffLogin: 'CRMге кирүү',
    error: 'Тизме жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    inAppTop: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» же клиниканын «📲 Telegram’ды ачуу» баскычын басыңыз.', openTg: 'Telegram’ды ачуу',
    filters: 'Чыпкалар', price: 'Баасы', anyPrice: 'Баары', upTo: (n: string) => `${n} сомго чейин`, from: (n: string) => `${n} сомдон баштап`,
    openNow: 'Азыр ачык', weekends: 'Дем алыш күндөрү иштейт', kids: 'Балдар дарыгери', noPrice: 'баасын клиникадан сураңыз',
    kyrgyz: '🗣 Кыргызча', speaksKy: 'кыргызча',
    // Страницы цен пока по-русски
    prices: 'Кызматтардын баалары', pricesFor: (what: string, where: string) => `Цены на ${what}${where ? ` ${where}` : ''}`,
  },
}

/** Цены-подсказки «до N сом» под поиском по услуге. */
const PRICE_CHIPS = [2000, 5000]

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

type Flag = 'open' | 'weekend' | 'kids' | 'ky'

/** В клинике есть врач, который принимает на кыргызском (профиль врача, V282). */
const kyrgyz = (c: DirectoryClinic) => c.doctors.some((d) => d.languages?.includes('ky'))

/**
 * Фильтры каталога в адресе (?q=удаление&max=3000&open=1&weekend=1&kids=1) — ссылкой можно поделиться. Только
 * фильтры: ни имени, ни телефона здесь нет и не будет.
 */
function fromUrl() {
  const p = new URLSearchParams(window.location.search)
  const max = Number(p.get('max'))
  return {
    q: (p.get('q') ?? '').slice(0, 100), max: Number.isInteger(max) && max > 0 ? max : null,
    flags: new Set<Flag>((['open', 'weekend', 'kids', 'ky'] as Flag[]).filter((f) => p.get(f) === '1')),
  }
}

function toUrl(q: string, max: number | null, flags: Set<Flag>) {
  const url = new URL(window.location.href)
  const set = (key: string, value: string | null) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key))
  set('q', q.trim() || null)
  set('max', max ? String(max) : null)
  for (const f of ['open', 'weekend', 'kids', 'ky'] as Flag[]) set(f, flags.has(f) ? '1' : null)
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
}

/**
 * Общий каталог /clinics: клиники и врачи, к кому можно записаться. Без Telegram и входа. Сверху — «Болит зуб? Свободно
 * сегодня»; поиск понимает услугу («удаление», «чистка», «детский») — тогда у клиники цена «от» и фильтр «до N сом»,
 * клиники с услугой — первыми, дешевле — выше; фильтры «Открыто сейчас», «Работают в выходные», «Детский врач», «Кыргызча» (язык приёма в профиле врача); ссылки на страницы цен.
 */
export function Directory() {
  const [lang, setLang] = useSiteLang()
  const t = TEXTS[lang]
  const [clinics, setClinics] = useState<DirectoryClinic[] | null | 'error'>(null)
  const [initial] = useState(fromUrl)
  const [max, setMax] = useState<number | null>(initial.max)
  const [flags, setFlags] = useState<Set<Flag>>(initial.flags)
  // Страницы цен (/prices): ссылка под поиском по услуге и список внизу — для пациентов и поисковиков
  const [topics, setTopics] = useState<PriceTopic[]>([])
  useEffect(() => {
    void getJson<DirectoryClinic[]>('/web/clinics').then(({ data }) => setClinics(data ?? 'error'))
    void getJson<PriceTopic[]>('/web/prices').then(({ data }) => setTopics(data ?? []))
  }, [])
  useEffect(() => {
    document.title = t.title
  }, [t.title])
  const list = Array.isArray(clinics) ? clinics : []
  const base = (c: DirectoryClinic) => [c.name, c.address, c.city, ...c.doctors.map((d) => d.fullName)]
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
  const rows = filter.shown.map((c, index) => {
    const { hits } = searchClinic(base(c), c.services, query)
    return { c, index, hits: sortedHits(hits), price: fromPrice(hits) }
  })
  // Нашлась услуга — фильтр цены и сортировка: с услугой первыми, дешевле выше, без цены — после
  const byService = rows.some((r) => r.hits.length)
  const found = rows
    .filter((r) => (!flags.has('open') || r.c.openNow) && (!flags.has('weekend') || r.c.weekends) && (!flags.has('kids') || r.c.kids)
      && (!flags.has('ky') || kyrgyz(r.c)))
    .filter((r) => !byService || !max || (r.price != null && r.price <= max))
    .sort((a, b) => byService ? (Number(b.hits.length > 0) - Number(a.hits.length > 0)) || ((a.price ?? Infinity) - (b.price ?? Infinity)) || a.index - b.index : 0)
  const toggle = (f: Flag) => setFlags((now) => {
    const next = new Set(now)
    if (next.has(f)) next.delete(f)
    else next.add(f)
    return next
  })
  // Чип — только если хоть одна клиника под него подходит (или он уже включён, например из ссылки)
  const flagChips = ([['open', t.openNow, 'openNow'], ['weekend', t.weekends, 'weekends'], ['kids', t.kids, 'kids']] as const)
    .filter(([f, , key]) => flags.has(f) || (list.length > 1 && list.some((c) => c[key])))
    .map(([f, label]) => [f, label] as [Flag, string])
  // «Кыргызча» — врачи отметили язык приёма в профиле (V282); чип — когда хоть у одного врача отмечен
  if (flags.has('ky') || list.some(kyrgyz)) flagChips.push(['ky', t.kyrgyz])
  const topic = priceTopicFor(query, topics)
  const topicCity = topic?.cities.find((c) => c.name === filter.city)
  const topicLink = topic && (topicCity && topic.cities.length > 1
    ? { url: `${topic.url}/${topicCity.slug}`, where: topicCity.where }
    : { url: topic.url, where: topic.cities.length === 1 ? topic.cities[0]!.where : '' })
  const priceChips = [...new Set([...PRICE_CHIPS, ...(max ? [max] : [])])].sort((a, b) => a - b)
  const resetAll = () => {
    filter.setQuery('')
    filter.setCity('')
    setMax(null)
    setFlags(new Set())
  }
  return (
    // Ноутбук: карточки клиник сеткой в 2–3 колонки (site.css, .site-grid)
    <main className="site-page wide">
      <SiteHeader back={t.back}><LangSwitch lang={lang} onChange={setLang} /></SiteHeader>
      {/* Сотрудники клиник набирают tish.kg и попадают сюда — вход в CRM сразу видно, а не только внизу */}
      <a className="site-staff" href="/login"><span>{t.staff}</span><strong>{t.staffLogin} →</strong></a>
      <div className="site-hero">
        <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={84} height={80} />
        <div><h1>{t.title}</h1><p>{t.tagline}</p></div>
      </div>
      <InAppHint text={t.inAppTop} link="" />
      <FreeToday lang={lang} city={filter.city} />
      {clinics === 'error' ? <p className="site-message">{t.error}</p> : clinics === null ? <Loading className="site-message" text={t.loading} /> : (
        <>
          <ClinicFilters filter={filter} texts={t} lang={lang} />
          {(flagChips.length > 0 || byService) && (
            <div className="catalog-chips">
              {flagChips.length > 0 && (
                <div className="city-chips" role="group" aria-label={t.filters}>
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
          {topic && topicLink && (
            <a className="price-link" href={topicLink.url}>{t.pricesFor(topic.genitive, topicLink.where)} ›</a>
          )}
          {clinics.length === 0 ? <p className="site-message">{t.empty}</p> : found.length === 0 ? (
            <div className="site-message">
              <p>{t.nothing}</p>
              <button type="button" className="btn" onClick={resetAll}>{t.showAll}</button>
            </div>
          ) : (
            <div className="site-grid">
              {found.map(({ c, hits }) => (
                <article key={c.pageUrl} className="site-card">
                  <h2>{c.name || t.clinic}</h2>
                  <RatingBadge rating={c.rating} lang={lang} />
                  {(c.openNow || c.kids) && (
                    <p className="site-badges">
                      {c.openNow && <span className="site-badge ok">{t.openNow}</span>}
                      {c.kids && <span className="site-badge">{t.kids}</span>}
                    </p>
                  )}
                  {hits.length > 0 && (
                    <ul className="site-hits">
                      {hits.slice(0, 2).map((s) => (
                        <li key={s.name}><span>{s.name}</span>
                          <strong className="num">{s.priceSom != null ? t.from(som(s.priceSom)) : <span className="hint">{t.noPrice}</span>}</strong></li>
                      ))}
                    </ul>
                  )}
                  {(c.address || c.city) && <p>📍 {withCity(c.address, c.city)}{c.mapUrl && <> · <a href={c.mapUrl} target="_blank" rel="noopener noreferrer">{t.map}</a></>}</p>}
                  {c.doctors.length > 0 && (
                    <ul className="site-list" aria-label={t.doctors}>
                      {c.doctors.map((d) => (
                        <li key={d.fullName} className="site-doctor small">
                          {d.photoUrl ? <img src={d.photoUrl} alt="" width={40} height={40} /> : <span className="initials" aria-hidden="true">{initials(d.fullName)}</span>}
                          <span>{d.pageUrl ? <a className="site-doctor-name" href={d.pageUrl}><strong>{d.fullName}</strong></a> : <strong>{d.fullName}</strong>}
                            {(d.specialty || d.about) && <span className="hint">{d.specialty ?? d.about}</span>}
                            {d.languages?.includes('ky') && <span className="hint small">🗣 {t.speaksKy}</span>}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="site-actions">
                    {c.telegramUrl && <a className="btn primary" href={c.telegramUrl} target="_blank" rel="noopener noreferrer">📲 {t.book}</a>}
                    {c.bookingUrl && <a className={c.telegramUrl ? 'btn' : 'btn primary'} href={c.bookingUrl}>🌐 {t.bookWeb}</a>}
                    <a className="btn" href={c.pageUrl}>🦷 {t.more}</a>
                  </div>
                  {c.telegramUrl && inAppBrowser() && tgLink(c.telegramUrl) && <a className="site-inapp-link" href={tgLink(c.telegramUrl)!}>📲 {t.openTg}</a>}
                </article>
              ))}
            </div>
          )}
        </>
      )}
      {topics.length > 0 && (
        <nav className="price-related" aria-labelledby="catalog-prices">
          <h2 id="catalog-prices">{t.prices}</h2>
          <ul className="price-related-list">
            {topics.map((p) => <li key={p.slug}><a href={p.url}>{p.title}</a></li>)}
          </ul>
        </nav>
      )}
      <footer className="site-footer">{t.forClinics}: <a href="/about">{t.about}</a> · <a href="/login">{t.login}</a> · <a href="/join">{t.join}</a></footer>
    </main>
  )
}
