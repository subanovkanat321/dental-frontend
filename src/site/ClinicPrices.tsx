import { useEffect, useId, useState } from 'react'

import { groupLabel, SERVICE_GROUPS, type ServiceGroup } from '../clinic/services'
import { LineIcon } from '../layout/LineIcon'
import { popularServices } from '../lib/clinicSite'
import { plural } from '../lib/plural'
import { textMatches } from '../lib/search'
import { Band, SectionHead } from './ClinicSections'
import { bookGroup } from './bookingPreset'
import { servicePrice } from './doctorPrice'
import { EstimateDetails, PriceFootnote, UnitNote, type Estimate } from './PriceHonesty'
import { ReportPrice } from './ReportPrice'
import { getJson, type ClinicPage } from './web'
import { waLink } from '../lib/phone'

const TEXTS = {
  ru: {
    services: 'Цены на услуги', min: 'мин', full: 'Сколько стоит всё лечение',
    fullSub: 'Цена в прайсе — за одну услугу. Лечение складывается из этапов — сложили цены клиники:',
    fullHint: (n: number) => `${n} ${n === 1 ? 'расчёт' : n < 5 ? 'расчёта' : 'расчётов'} по этапам — имплант, коронка, каналы`,
    from: (n: string) => `от ${n} сом`, eyebrow: (n: number) => `Прайс клиники · ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'услуга' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'услуги' : 'услуг'}`,
    exam: 'Записаться на осмотр', free: 'бесплатно', noPrice: 'по консультации', bookService: (name: string) => `Записаться: ${name}`, ask: 'Спросить в WhatsApp', askText: (what: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться: ${what}`,
    popular: 'Популярное', groups: 'Разделы прайса', showAll: (n: number) => `Показать все ${n} ${plural(n, 'услугу', 'услуги', 'услуг')}`, collapse: 'Свернуть',
    search: 'Найти услугу', searchPh: 'Например, чистка или имплант', none: 'Такой услуги в прайсе нет — спросите клинику.',
  },
  ky: {
    services: 'Кызматтардын баалары', min: 'мүн.', full: 'Толук дарылоо канча турат',
    fullSub: 'Прайстагы баа — бир кызмат үчүн. Дарылоо бир нече этаптан турат — клиниканын бааларын кошуп чыктык:',
    fullHint: (n: number) => `Этаптар боюнча ${n} эсеп — имплант, коронка, каналдар`,
    from: (n: string) => `${n} сомдон баштап`, eyebrow: (n: number) => `Клиниканын прайсы · ${n} кызмат`,
    exam: 'Кароого жазылуу', free: 'акысыз', noPrice: 'консультация боюнча', bookService: (name: string) => `Жазылуу: ${name}`, ask: 'WhatsApp’тан суроо', askText: (what: string) => `Саламатсызбы! tish.kg сайтынан жазып жатам. Жазылгым келет: ${what}`,
    popular: 'Популярдуу', groups: 'Прайстын бөлүмдөрү', showAll: (n: number) => `Бардык ${n} кызматты көрсөтүү`, collapse: 'Жыйноо',
    search: 'Кызмат издөө', searchPh: 'Мисалы, тазалоо же имплант', none: 'Мындай кызмат прайста жок — клиникадан сураңыз.',
  },
  en: {
    services: 'Prices', min: 'min', full: 'How much the whole treatment costs',
    fullSub: 'A price list item is for one service. Treatment has several stages — we added up the clinic’s prices:',
    fullHint: (n: number) => `${n} stage-by-stage ${n === 1 ? 'estimate' : 'estimates'} — implant, crown, root canal`,
    from: (n: string) => `from ${n} som`, eyebrow: (n: number) => `Clinic price list · ${n} ${n === 1 ? 'service' : 'services'}`,
    // Сообщение в WhatsApp читает администратор клиники — по-русски, название услуги — как в прайсе
    exam: 'Book a check-up', free: 'free', noPrice: 'after consultation', bookService: (name: string) => `Book: ${name}`, ask: 'Ask on WhatsApp', askText: (what: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться: ${what}`,
    popular: 'Popular', groups: 'Price list sections', showAll: (n: number) => `Show all ${n} services`, collapse: 'Show less',
    search: 'Find a service', searchPh: 'For example, cleaning or implant', none: 'This service isn’t in the price list — ask the clinic.',
  },
}

/** Сколько услуг видно, пока список свёрнут; поиск — когда услуг больше SEARCH_FROM. */
const SHOWN = 8
const SEARCH_FROM = 12

type Service = ClinicPage['services'][number]

/**
 * Раздел «Услуги и цены» страницы клиники (/c/<код>): вкладки-чипы разделов прайса (V169: сервер присылает group у каждой
 * услуги), по умолчанию — «Популярное» (осмотр и консультация первыми, затем по первой услуге каждого раздела), «Показать
 * все N услуг» и поиск, если услуг больше 12; на компьютере разделы и поиск — колонкой слева. Строка — как на странице врача:
 * длительность чипом и цена справа, нажатие — запись с разделом услуги. Ниже — «Сколько стоит всё лечение» (бэклог 2026-12-01 «Идеи с сайта olio.kg»):
 * имплант под ключ, коронка, каналы по этапам — GET /web/prices/clinic/{code}, считает сервер; свёрнутой карточкой.
 */
export function ClinicPrices({ page: d, code, lang, id, onBook }: { page: ClinicPage; code: string | null; lang: 'ru' | 'ky' | 'en'; id?: string; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [tab, setTab] = useState<'popular' | ServiceGroup>('popular')
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')
  const searchId = useId()
  useEffect(() => {
    if (!code) return
    let cancelled = false
    void getJson<Estimate[]>(`/web/prices/clinic/${encodeURIComponent(code)}${lang === 'ky' ? '?lang=ky' : ''}`).then(({ data }) => { if (!cancelled) setEstimates(data ?? []) })
    return () => { cancelled = true }
  }, [code, lang])
  if (!d.services.length) return null
  const services = d.services
  const order = SERVICE_GROUPS.map(([g]) => g)
  const groups = order.map((g) => ({ group: g, items: services.filter((s) => (s.group ?? 'OTHER') === g) })).filter((g) => g.items.length)
  const webBooking = Boolean(d.bookingUrl) && !d.settingUp
  // Нажатие на услугу — запись сразу с её разделом (как карточки «Услуги»); записи на сайте нет — к другим способам записи
  const book = onBook ? (s: Service) => (webBooking ? bookGroup(s.group ?? 'OTHER') : onBook()) : null
  // «Спросить в WhatsApp» с готовым текстом про услугу — только если у клиники есть WhatsApp
  const wa = (what: string) => (d.whatsapp ? waLink(d.whatsapp, t.askText(what)) : null)
  const ask = (what: string, label = false) => {
    const href = wa(what)
    return href ? (
      <a className={label ? 'btn small wa-ask' : 'wa-ask-icon'} href={href} target="_blank" rel="noopener noreferrer"
        aria-label={`${t.ask}: ${what}`}><LineIcon name="whatsapp" size={18} />{label && t.ask}</a>
    ) : null
  }
  // Строка прайса как на странице врача: название, длительность чипом и цена справа без переноса; 0 — «бесплатно», нет — «по консультации»
  const row = (s: Service) => {
    const price = servicePrice(s.priceSom, t)
    const inner = (
      <>
        <strong className="cs-svc-name">{s.name}</strong>
        <span className="cs-svc-meta">
          <span className="cs-dur num">{s.durationMinutes} {t.min}</span>
          <span className={`cs-price num${price.none ? ' none' : ''}`}>{price.text}<UnitNote unit={s.unit} block /></span>
        </span>
        {book && <span className="cs-svc-go" aria-hidden="true">›</span>}
      </>
    )
    return (
      <li key={s.name} className="cs-svc-row">
        {book ? <button type="button" className="cs-svc" title={t.bookService(s.name)} onClick={() => book(s)}>{inner}</button> : <div className="cs-svc">{inner}</div>}
        {ask(s.name)}
      </li>
    )
  }
  const searching = query.trim().length > 0
  // Что показать: поиск — по всем услугам; «Популярное» свёрнуто — до 8; развёрнуто или раздел — всё по разделам
  const list: { group?: ServiceGroup; items: Service[] }[] = searching
    ? groups.map((g) => ({ group: g.group, items: g.items.filter((s) => textMatches(s.name, query)) })).filter((g) => g.items.length)
    : tab !== 'popular' ? groups.filter((g) => g.group === tab)
      : all || services.length <= SHOWN ? groups : [{ items: popularServices(services, order, SHOWN) }]
  const titled = list.length > 1 || (searching && list.length > 0)
  // Мало услуг (всё и так видно) — без чипов разделов: четыре чипа на три услуги только мешают
  const chips = groups.length > 1 && services.length > SHOWN
  const tools = chips || services.length > SEARCH_FROM
  return (
    <Band id={id} labelledBy="cs-services-title" className={`clinic-prices${tools ? ' with-tools' : ''}`}>
      <SectionHead id="cs-services-title" eyebrow={t.eyebrow(services.length)} title={t.services} />
      <div className="cs-prices-layout">
        {tools && (
          <div className="cs-services-tools">
            {chips && (
              <div className="cs-chips" role="group" aria-label={t.groups}>
                <button type="button" aria-pressed={tab === 'popular' && !searching} onClick={() => { setTab('popular'); setQuery('') }}>{t.popular}</button>
                {groups.map((g) => (
                  <button key={g.group} type="button" aria-pressed={tab === g.group && !searching} onClick={() => { setTab(g.group); setQuery('') }}>
                    {groupLabel(g.group, lang)} <span className="cs-chip-n">{g.items.length}</span></button>
                ))}
              </div>
            )}
            {services.length > SEARCH_FROM && (
              <div className="cs-search">
                <label className="sr-only" htmlFor={searchId}>{t.search}</label>
                <LineIcon name="search" />
                <input id={searchId} type="search" value={query} placeholder={t.searchPh} onChange={(e) => setQuery(e.target.value)} />
              </div>
            )}
          </div>
        )}
        <div className="cs-prices-main">
          {list.length === 0 && <p className="hint cs-none">{t.none}</p>}
          <div className={`cs-service-groups cs-glass${titled ? ' titled' : ''}${list.length === 0 ? ' empty' : ''}`}>
            {list.map((g, i) => (
              <div key={g.group ?? `popular-${i}`} className="cs-service-group">
                {titled && g.group && <h3>{groupLabel(g.group, lang)}</h3>}
                <ul className="site-list site-services">{g.items.map(row)}</ul>
              </div>
            ))}
          </div>
          {!searching && tab === 'popular' && services.length > SHOWN && (
            <button type="button" className="btn cs-show-all" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t.collapse : t.showAll(services.length)}</button>
          )}
        </div>
        <div className="cs-price-note cs-glass"><PriceFootnote lang={lang} />
          {onBook && <button type="button" className="btn primary cs-pill" onClick={onBook}>{t.exam}</button>}</div>
      </div>
      <ReportPrice lang={lang} />
      {estimates.length > 0 && (
        <section className="clinic-full-prices" aria-labelledby="clinic-full-title">
          <details>
            <summary>
              <span className="cs-full-icon" aria-hidden="true">🧾</span>
              <span><h3 id="clinic-full-title">{t.full}</h3><span className="hint small">{t.fullHint(estimates.length)}</span></span>
            </summary>
            <div className="cs-full-body">
              <p className="hint">{t.fullSub}</p>
              {estimates.map((e) => (
                <div key={e.slug} className="clinic-estimate">
                  <EstimateDetails estimate={e} lang={lang} title />
                  {ask(e.title, true)}
                </div>
              ))}
            </div>
          </details>
        </section>
      )}
    </Band>
  )
}
