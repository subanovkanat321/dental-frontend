import { useEffect, useId, useState } from 'react'

import { groupLabel, SERVICE_GROUPS, type ServiceGroup } from '../clinic/services'
import { popularServices } from '../lib/clinicSite'
import { plural } from '../lib/plural'
import { textMatches } from '../lib/search'
import { Band, SectionHead } from './ClinicSections'
import { EstimateDetails, PriceFootnote, UnitNote, type Estimate } from './PriceHonesty'
import { ReportPrice } from './ReportPrice'
import { getJson, type ClinicPage } from './web'

const TEXTS = {
  ru: {
    services: 'Цены на услуги', min: 'мин', full: 'Сколько стоит всё лечение',
    fullSub: 'Цена в прайсе — за одну услугу. Лечение складывается из этапов — сложили цены клиники:',
    fullHint: (n: number) => `${n} ${n === 1 ? 'расчёт' : n < 5 ? 'расчёта' : 'расчётов'} по этапам — имплант, коронка, каналы`,
    from: (n: string) => `от ${n} сом`, eyebrow: (n: number) => `Прайс клиники · ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'услуга' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'услуги' : 'услуг'}`,
    exam: 'Записаться на осмотр', free: 'бесплатно', ask: 'Спросить в WhatsApp', askText: (what: string) => `Здравствуйте! Хочу записаться: ${what}`,
    popular: 'Популярное', groups: 'Разделы прайса', showAll: (n: number) => `Показать все ${n} ${plural(n, 'услугу', 'услуги', 'услуг')}`, collapse: 'Свернуть',
    search: 'Найти услугу', searchPh: 'Например, чистка или имплант', none: 'Такой услуги в прайсе нет — спросите клинику.',
  },
  ky: {
    services: 'Кызматтардын баалары', min: 'мүн.', full: 'Толук дарылоо канча турат',
    fullSub: 'Прайстагы баа — бир кызмат үчүн. Дарылоо бир нече этаптан турат — клиниканын бааларын кошуп чыктык:',
    fullHint: (n: number) => `Этаптар боюнча ${n} эсеп — имплант, коронка, каналдар`,
    from: (n: string) => `${n} сомдон баштап`, eyebrow: (n: number) => `Клиниканын прайсы · ${n} кызмат`,
    exam: 'Кароого жазылуу', free: 'акысыз', ask: 'WhatsApp’тан суроо', askText: (what: string) => `Саламатсызбы! Жазылгым келет: ${what}`,
    popular: 'Популярдуу', groups: 'Прайстын бөлүмдөрү', showAll: (n: number) => `Бардык ${n} кызматты көрсөтүү`, collapse: 'Жыйноо',
    search: 'Кызмат издөө', searchPh: 'Мисалы, тазалоо же имплант', none: 'Мындай кызмат прайста жок — клиникадан сураңыз.',
  },
}

/** Сколько услуг видно, пока список свёрнут; поиск — когда услуг больше SEARCH_FROM. */
const SHOWN = 8
const SEARCH_FROM = 12

type Service = ClinicPage['services'][number]

/**
 * Раздел «Услуги и цены» страницы клиники (/c/<код>): вкладки-чипы разделов прайса (V169: сервер присылает group у каждой
 * услуги), по умолчанию — «Популярное» (осмотр и консультация первыми, затем по первой услуге каждого раздела), «Показать
 * все N услуг» и поиск, если услуг больше 12. Ниже — «Сколько стоит всё лечение» (бэклог 2026-12-01 «Идеи с сайта olio.kg»):
 * имплант под ключ, коронка, каналы по этапам — GET /web/prices/clinic/{code}, считает сервер; свёрнутой карточкой.
 */
export function ClinicPrices({ page: d, code, lang, id, onBook }: { page: ClinicPage; code: string | null; lang: 'ru' | 'ky'; id?: string; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [tab, setTab] = useState<'popular' | ServiceGroup>('popular')
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')
  const searchId = useId()
  useEffect(() => {
    if (!code) return
    let cancelled = false
    void getJson<Estimate[]>(`/web/prices/clinic/${encodeURIComponent(code)}`).then(({ data }) => { if (!cancelled) setEstimates(data ?? []) })
    return () => { cancelled = true }
  }, [code])
  if (!d.services.length) return null
  const services = d.services
  const order = SERVICE_GROUPS.map(([g]) => g)
  const groups = order.map((g) => ({ group: g, items: services.filter((s) => (s.group ?? 'OTHER') === g) })).filter((g) => g.items.length)
  const price = (som: number) => t.from(new Intl.NumberFormat('ru-RU').format(som))
  // «Спросить в WhatsApp» с готовым текстом про услугу — только если у клиники есть WhatsApp
  const wa = (what: string) => (d.whatsapp ? `https://wa.me/${d.whatsapp}?text=${encodeURIComponent(t.askText(what))}` : null)
  const ask = (what: string, label = false) => {
    const href = wa(what)
    return href ? (
      <a className={label ? 'btn small wa-ask' : 'wa-ask-icon'} href={href} target="_blank" rel="noopener noreferrer"
        aria-label={`${t.ask}: ${what}`}>{label ? `💬 ${t.ask}` : '💬'}</a>
    ) : null
  }
  const row = (s: Service) => (
    <li key={s.name}><span><strong>{s.name}</strong><span className="hint"> ⏱ {s.durationMinutes} {t.min}</span></span>
      <span className="site-price">{s.priceSom != null && <><b className="nowrap">{s.priceSom === 0 ? t.free : price(s.priceSom)}</b><UnitNote unit={s.unit} block /></>}
        {ask(s.name)}</span></li>
  )
  const searching = query.trim().length > 0
  // Что показать: поиск — по всем услугам; «Популярное» свёрнуто — до 8; развёрнуто или раздел — всё по разделам
  const list: { group?: ServiceGroup; items: Service[] }[] = searching
    ? groups.map((g) => ({ group: g.group, items: g.items.filter((s) => textMatches(s.name, query)) })).filter((g) => g.items.length)
    : tab !== 'popular' ? groups.filter((g) => g.group === tab)
      : all || services.length <= SHOWN ? groups : [{ items: popularServices(services, order, SHOWN) }]
  const titled = list.length > 1 || (searching && list.length > 0)
  return (
    <Band id={id} labelledBy="cs-services-title" className="clinic-prices" narrow>
      <SectionHead id="cs-services-title" eyebrow={t.eyebrow(services.length)} title={t.services} />
      {(groups.length > 1 || services.length > SEARCH_FROM) && (
        <div className="cs-services-tools">
          {groups.length > 1 && (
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
              <span aria-hidden="true">🔍</span>
              <input id={searchId} type="search" value={query} placeholder={t.searchPh} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
        </div>
      )}
      {list.length === 0 && <p className="hint cs-none">{t.none}</p>}
      <div className={`cs-service-groups cs-glass${titled ? ' titled' : ''}`}>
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
      <div className="cs-price-note cs-glass"><PriceFootnote lang={lang} />
        {onBook && <button type="button" className="btn primary cs-pill" onClick={onBook}>{t.exam}</button>}</div>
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
