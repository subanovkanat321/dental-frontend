import { useState } from 'react'

import type { Schemas } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { cityName, matchesQuery } from '../lib/clinicSearch'
import { waLink } from '../lib/phone'
import { plural } from '../lib/plural'
import { siteLinks } from '../lib/siteLinks'
import { waHello } from '../lib/waHello'
import { forDoctors, isShop, type LabCard, type Place } from './cityPlacesData'
import { CallButton, PlaceAddress } from './placeBits'

type Lang = 'ru' | 'ky' | 'en'
type Kind = Schemas['CityPlacesPlace']['kinds'][number]

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const TEXTS = {
  ru: {
    shops: 'Магазины для зубов', shopsHint: 'Щётки, ирригаторы, уход за брекетами и протезами.', doctors: 'Лаборатории и склады', doctorsHint: 'Зубные техники, материалы и инструменты для стоматологий.',
    search: 'Название, что нужно или улица', cities: 'Город', allCities: 'Все города', kinds: 'Что показать', all: 'Все', kind: { LAB: 'Лаборатории', INSTRUMENTS: 'Инструменты', MATERIALS: 'Материалы', SHOP: 'Для пациентов' },
    delivery: 'Доставка', write: 'Написать', call: 'Позвонить', route: 'Маршрут', open: 'Цены и фото работ', works: (n: number) => `${n} ${plural(n, 'работа', 'работы', 'работ')} в прайсе`, from: (n: string) => `от ${n} сом`,
    more: (n: number) => `Ещё ${n} ${plural(n, 'адрес', 'адреса', 'адресов')}`, nothing: 'Ничего не нашлось — попробуйте другое слово.', reset: 'Показать всё',
  },
  ky: {
    shops: 'Тиш үчүн дүкөндөр', shopsHint: 'Щёткалар, ирригаторлор, брекет жана протез багуу.', doctors: 'Лабораториялар жана кампалар', doctorsHint: 'Тиш техниктери, стоматологиялар үчүн материалдар жана аспаптар.',
    search: 'Аты, эмне керек же көчө', cities: 'Шаар', allCities: 'Бардык шаарлар', kinds: 'Эмнени көрсөтүү', all: 'Баары', kind: { LAB: 'Лабораториялар', INSTRUMENTS: 'Аспаптар', MATERIALS: 'Материалдар', SHOP: 'Бейтаптар үчүн' },
    delivery: 'Жеткирүү', write: 'Жазуу', call: 'Чалуу', route: 'Жол', open: 'Баалар жана жумуштар', works: (n: number) => `прайста ${n} жумуш`, from: (n: string) => `${n} сомдон баштап`,
    more: (n: number) => `Дагы ${n} дарек`, nothing: 'Эч нерсе табылган жок — башка сөз менен издеңиз.', reset: 'Баарын көрсөтүү',
  },
  en: {
    shops: 'Dental shops', shopsHint: 'Brushes, water flossers, care for braces and dentures.', doctors: 'Labs and suppliers', doctorsHint: 'Dental technicians, materials and instruments for clinics.',
    search: 'Name, what you need or street', cities: 'City', allCities: 'All cities', kinds: 'Show', all: 'All', kind: { LAB: 'Labs', INSTRUMENTS: 'Instruments', MATERIALS: 'Materials', SHOP: 'For patients' },
    delivery: 'Delivery', write: 'Message', call: 'Call', route: 'Directions', open: 'Prices and photos', works: (n: number) => `${n} ${n === 1 ? 'item' : 'items'} in the price list`, from: (n: string) => `from ${n} som`,
    more: (n: number) => `${n} more ${n === 1 ? 'address' : 'addresses'}`, nothing: 'Nothing found — try another word.', reset: 'Show all',
  },
}

const DOCTOR_KINDS: Kind[] = ['LAB', 'INSTRUMENTS', 'MATERIALS']

/**
 * Вкладки «Магазины» и «Для врачей» каталога /clinics (владелец, 2026-12-30: «заходишь и находишь всё, что касается зубов»).
 * Места — из справочника города, который ведёт команда Tish; лаборатории со своей страницей в Tish — первыми, с ценами и фото.
 * Оценок здесь нет: подтвердить их нечем. Телефон — кнопкой, как у клиник.
 */
export function CityPlaces({ lang, tab, labs, places }: { lang: Lang; tab: 'shops' | 'doctors'; labs: LabCard[]; places: Place[] }) {
  const t = TEXTS[lang]
  const [query, setQuery] = useState('')
  const [city, setCity] = useState('')
  const [kind, setKind] = useState<Kind | null>(null)
  const doctors = tab === 'doctors'
  const mine = places.filter(doctors ? forDoctors : isShop)
  const tishLabs = doctors ? labs : []
  const kinds = doctors ? DOCTOR_KINDS.filter((k) => mine.some((p) => p.kinds.includes(k)) || (k === 'LAB' && tishLabs.length > 0)) : []
  const cities = [...new Set([...tishLabs.map((l) => l.city), ...mine.map((p) => p.city)].filter((c): c is string => Boolean(c)))]
  const shownLabs = kind && kind !== 'LAB' ? [] : tishLabs.filter((l) => (!city || l.city === city) && matchesQuery([l.name, l.address, l.city, l.about], query))
  const shown = mine.filter((p) => (!kind || p.kinds.includes(kind)) && (!city || p.city === city)
    && matchesQuery([p.name, p.what, p.city, ...p.spots.map((s) => s.address)], query))
  const count = shownLabs.length + shown.length
  return (
    <section className="catalog-list city-places" aria-labelledby="places-title">
      <h2 id="places-title" className="catalog-title">{doctors ? t.doctors : t.shops} <span className="catalog-count num">· {count}</span></h2>
      <p className="hint">{doctors ? t.doctorsHint : t.shopsHint}</p>
      {tishLabs.length + mine.length > 5 && (
        <label className="clinic-search-box">
          <span className="clinic-search-icon" aria-hidden="true"><LineIcon name="search" size={18} /></span>
          <input type="search" className="clinic-search" placeholder={t.search} aria-label={t.search} value={query} enterKeyHint="search"
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        </label>
      )}
      {(cities.length > 1 || kinds.length > 1) && (
        <div className="catalog-chips">
          {cities.length > 1 && (
            <div className="city-chips" role="group" aria-label={t.cities}>
              <button type="button" aria-pressed={!city} onClick={() => setCity('')}>{t.allCities}</button>
              {cities.map((c) => <button key={c} type="button" aria-pressed={city === c} onClick={() => setCity(city === c ? '' : c)}>{cityName(c, lang)}</button>)}
            </div>
          )}
          {kinds.length > 1 && (
            <div className="city-chips" role="group" aria-label={t.kinds}>
              <button type="button" aria-pressed={!kind} onClick={() => setKind(null)}>{t.all}</button>
              {kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{t.kind[k]}</button>)}
            </div>
          )}
        </div>
      )}
      {count === 0 ? (
        <div className="site-message">
          <p>{t.nothing}</p>
          <button type="button" className="btn" onClick={() => { setQuery(''); setCity(''); setKind(null) }}>{t.reset}</button>
        </div>
      ) : (
        <div className="site-grid">
          {shownLabs.map((l) => <TishLab key={l.code} lang={lang} lab={l} />)}
          {shown.map((p) => <PlaceCard key={p.id} lang={lang} place={p} doctors={doctors} />)}
        </div>
      )}
    </section>
  )
}

/** Лаборатория в Tish: фото работ, сколько работ в прайсе и цена «от» — как карточка клиники, подробности на её странице. */
export function TishLab({ lang, lab: l }: { lang: Lang; lab: LabCard }) {
  const t = TEXTS[lang]
  const facts = [l.works > 0 && t.works(l.works), l.fromSom != null && t.from(som(l.fromSom))].filter(Boolean).join(' · ')
  return (
    <article className="site-card place-card">
      {l.photo && <img className="place-photo" src={l.photo} alt="" loading="lazy" />}
      <h3 className="catalog-name"><a href={`/lab/${l.code}`}>{l.name}</a></h3>
      {l.about && <p className="place-what">{l.about}</p>}
      {facts && <p><strong>{facts}</strong></p>}
      <PlaceAddress address={l.address} city={l.city} hours={l.hours} route={t.route} />
      <div className="other-actions"><a className="btn primary" href={`/lab/${l.code}`} aria-label={`${t.open}: ${l.name}`}>{t.open}</a></div>
    </article>
  )
}

export function PlaceCard({ lang, place: p, doctors }: { lang: Lang; place: Place; doctors: boolean }) {
  const t = TEXTS[lang]
  const [main, ...rest] = p.spots
  const whatsapp = p.spots.find((s) => s.whatsapp)?.whatsapp
  const phone = p.spots.find((s) => s.phone)?.phone
  const badges = [...(doctors ? p.kinds.filter((k) => k !== 'SHOP').map((k) => t.kind[k]) : []), p.delivery && t.delivery].filter((b): b is string => Boolean(b))
  return (
    <article className="site-card place-card">
      <h3 className="catalog-name">{p.name}</h3>
      {badges.length > 0 && <p className="site-badges">{badges.map((b) => <span key={b} className="site-badge">{b}</span>)}</p>}
      {p.what && <p className="place-what">{p.what}</p>}
      {main && <PlaceAddress address={main.address} city={p.city} hours={main.hours} route={t.route} />}
      {rest.length > 0 && (
        <details className="place-more">
          <summary>{t.more(rest.length)}</summary>
          {rest.map((s) => <PlaceAddress key={s.address} address={s.address} city={p.city} hours={s.hours} route={t.route} />)}
        </details>
      )}
      <div className="other-actions">
        {whatsapp && (
          <a className="btn" data-own-icons data-tone="wa" href={waLink(whatsapp, waHello(lang))} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${p.name}`}>
            <LineIcon name="whatsapp" size={18} />{t.write}
          </a>
        )}
        {phone && <CallButton label={t.call} name={p.name} phone={phone} />}
        {siteLinks(p.site).map((s) => {
          const label = s.text.startsWith('instagram.com') ? 'Instagram' : s.text.replace(/\/$/, '')
          return <a key={s.href} className="btn" data-own-icons href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${p.name}`}>{label}</a>
        })}
      </div>
    </article>
  )
}
