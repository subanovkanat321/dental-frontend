import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { whenHistorySettled } from '../lib/back'
import { cityName } from '../lib/clinicSearch'
import { useMedia } from '../lib/useMedia'
import { CityPlaces } from './CityPlaces'
import { forDoctors, isShop, mapFromUrl, mapToUrl, tabFromUrl, tabToUrl, useCityPlaces, type PlacesTab } from './cityPlacesData'
import { ClinicPicker } from './ClinicPicker'
import { HomeClinicCard } from './HomeClinicCard'
import type { HomeTexts } from './homeTexts'
import { MapPreview } from './map/MapPreview'
import { anyOnMap, catalogSpots } from './map/spots'
import { OtherClinics } from './OtherClinics'
import type { PriceTopic } from './Prices'
import { SideMap } from './SideMap'
import { bookLink, useCatalog } from './useCatalog'
import { inAppBrowser, loadClinics, type DirectoryClinic, type SiteLang } from './web'
import './homeFind.css'

/** Сколько клиник Tish и сколько остальных сразу — дальше кнопка «Показать ещё». */
const CLINICS = 12
const OTHERS = 6

/** Клиник Tish в списке больше — до «Других стоматологий» далеко листать, и сверху есть ссылка на них. */
const NEAR_OTHERS = 3

/** С этой ширины карта стоит рядом со списком; уже — картинка-карта, а сама карта во весь экран по нажатию. */
const BESIDE = '(min-width: 1000px)'

/**
 * Первый экран главной (владелец, 2026-12-31: «другие клиники… с основной страницы не видны… надо сразу, на карте, списком»):
 * заголовок, поиск, кнопки «что нужно» и «что важнее», список клиник, а рядом — карта с теми же местами. Клиники Tish первыми,
 * ниже «Другие стоматологии»; соседние вкладки — магазины и лаборатории, если они есть.
 * <p>
 * «Записаться» у карты (владелец, 2027-01-02: «кнопка записаться вроде не стало… рядом с картой где-то сделай»): на компьютере —
 * поверх карты, на телефоне — под её картинкой и на самой карте. Клиника одна — сразу её запись; несколько — к списку с подсказкой.
 */
export function HomeFind({ t, lang, topics }: { t: HomeTexts; lang: SiteLang; topics: PriceTopic[] }) {
  const [clinics, setClinics] = useState<DirectoryClinic[] | null | 'error'>(null)
  useEffect(() => {
    void loadClinics().then((all) => setClinics(all ?? 'error'))
  }, [])
  const list = Array.isArray(clinics) ? clinics : []
  const { filter, near, picked, setPick, found, others, everyOther, silent } = useCatalog(list)
  const city = useCityPlaces()
  const [tab, setTab] = useState(tabFromUrl)
  const [onMap, setOnMap] = useState(mapFromUrl)
  const [limit, setLimit] = useState(CLINICS)
  const [lit, setLit] = useState<string | null>(null)
  const [show, setShow] = useState<{ key: string; n: number } | null>(null)
  const [bookHint, setBookHint] = useState(false)
  const beside = useMedia(BESIDE)
  const inApp = inAppBrowser()
  const results = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)

  /** К списку: плавно (без анимации, если её выключили в системе) и фокус на заголовок — читалка прочтёт «Клиники 8». */
  const toList = useCallback(() => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    results.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    title.current?.focus({ preventScroll: true })
  }, [])
  // «Найти» — список и так меняется на лету; кнопка закрывает клавиатуру телефона и показывает его
  const find = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    toList()
  }
  const reset = () => {
    filter.setQuery('')
    filter.setCity('')
    near.off()
    picked?.reset()
  }

  const shops = city.places.filter(isShop).length
  const doctors = city.labs.length + city.places.filter(forDoctors).length
  const tabs = ([['clinics', t.tabClinics, found.length + others.length], ['shops', t.tabShops, shops], ['doctors', t.tabDoctors, doctors]] as [PlacesTab, string, number][])
    .filter(([key, , count]) => key === 'clinics' || count > 0)
  // Ссылка на вкладку, где сейчас пусто, — просто клиники
  const shown = tabs.some(([key]) => key === tab) ? tab : 'clinics'
  const openTab = (key: PlacesTab) => { setTab(key); tabToUrl(key); setShow(null) }
  const showMap = (on: boolean) => { setOnMap(on); mapToUrl(on) }
  const openOnMap = (key: string) => {
    setShow({ key, n: (show?.n ?? 0) + 1 })
    if (!beside) showMap(true)
  }

  // «Записаться» у карты: выбирать не из чего — сразу запись этой клиники; иначе к списку — там у каждой своя кнопка
  const toBook = () => {
    setBookHint(true)
    if (beside || !onMap) return toList()
    showMap(false)
    // Закрытая карта убирает свой шаг «назад» из истории, и браузер возвращает страницу на прежнее место — к списку едем после
    whenHistorySettled(() => window.setTimeout(toList, 60))
  }
  const only = found.length === 1 ? found[0]! : null
  const book = shown === 'clinics' && found.length > 0 && (only
    ? <a className="home-btn home-btn-primary home-book" href={bookLink(only)}>{t.book}</a>
    : <button type="button" className="home-btn home-btn-primary home-book" onClick={toBook}>{t.book}</button>)

  const places = { clinics: found, others, labs: city.labs, places: city.places }
  const spots = catalogSpots(shown, places)
  const hasMap = anyOnMap(list, everyOther, city.labs, city.places)

  const cities = filter.cities.length > 1 && (
    <div className="home-cities" role="group" aria-label={t.cities}>
      <button type="button" aria-pressed={!filter.city} onClick={() => filter.setCity('')}>{t.allCities}</button>
      {filter.cities.map((c) => (
        <button key={c.city} type="button" aria-pressed={filter.city === c.city} onClick={() => filter.setCity(filter.city === c.city ? '' : c.city)}>
          {cityName(c.city, lang)} <span className="count num">{c.count}</span>
        </button>
      ))}
    </div>
  )
  const tabButtons = tabs.length > 1 && (
    <div className="places-tabs" role="group" aria-label={t.tabs}>
      {tabs.map(([key, label, count]) => (
        <button key={key} type="button" aria-pressed={shown === key} onClick={() => openTab(key)}>{label} <span className="count num">{count}</span></button>
      ))}
    </div>
  )
  const map = (side: boolean) => (
    <SideMap lang={lang} tab={shown} {...places} tabs={side ? undefined : tabButtons} me={near.point}
      locating={near.state.status === 'asking'} denied={near.state.status === 'denied'} onLocate={() => void near.toggle()} onList={side ? undefined : () => showMap(false)}
      beside={side} lit={side ? lit : null} show={show} cta={book || undefined} wait={<div className="home-map-wait" role="status" aria-label={t.loading} />} />
  )

  const more = found.length - limit
  return (
    <>
      <section className="home-hero home-find" aria-labelledby="home-title">
        <div className="home-hero-tooth" aria-hidden="true" />
        <div className={hasMap || clinics === null ? 'home-wrap home-split' : 'home-wrap'}>
          <div className="home-side">
            <div className="home-intro">
              <h1 id="home-title">{t.title}</h1>
              <p className="home-tagline">{t.tagline}</p>
              <form className="home-search" role="search" onSubmit={find}>
                <label className="home-search-field">
                  <LineIcon name="search" className="home-search-icon" />
                  <input type="search" placeholder={t.search} aria-label={t.search} value={filter.query} enterKeyHint="search" onChange={(e) => filter.setQuery(e.target.value)} />
                </label>
                <button type="submit" className="home-btn home-btn-primary home-search-go">{t.find}</button>
              </form>
              {inApp && <p className="home-inapp">{t.inApp}</p>}
              {hasMap && !beside && <MapPreview spots={spots} label={t.openMap} count={t.places(spots.length)} onOpen={() => showMap(true)} />}
              {/* Карта рядом — кнопка на ней; иначе здесь, под картинкой карты */}
              {!(beside && hasMap) && book}
            </div>

            <section className="home-list places" ref={results} aria-labelledby="home-list-title" aria-busy={clinics === null}>
              <div className="home-list-head">
                <h2 id="home-list-title" ref={title} tabIndex={-1} className={tabButtons ? 'sr-only' : undefined}>
                  {t.list}{' '}{list.length > 0 && <span className="home-count num">{found.length + others.length}</span>}
                </h2>
                {tabButtons}
                {shown === 'clinics' && cities}
                {shown === 'clinics' && others.length > 0 && found.length > NEAR_OTHERS && <a className="home-jump" href="#others-title">{t.others} <span className="num">· {others.length}</span> ↓</a>}
              </div>
              {shown !== 'clinics' ? <CityPlaces key={shown} lang={lang} tab={shown} labs={city.labs} places={city.places} /> : (
                <>
                  {list.length > 1 && (
                    <ClinicPicker clinics={list} topics={topics} lang={lang} city={filter.city} cities={filter.cities} onCity={filter.setCity}
                      host={{ onPick: setPick, onShow: toList }} bar={{ said: silent ? filter.query : '', clear: () => filter.setQuery(''), near }} />
                  )}
                  {/* Что выбрано, видно по нажатой кнопке прямо над списком; словами — только если точного совпадения нет */}
                  {picked?.relaxText && <p className="home-picked" role="status">{picked.relaxText}</p>}
                  {bookHint && found.length > 1 && <p className="home-picked home-book-hint" role="status">{t.bookHint}</p>}
                  {clinics === 'error' ? <p className="home-message">{t.error}</p> : clinics === null ? (
                    <div className="home-cards" role="status" aria-label={t.loading}>
                      {[0, 1, 2].map((i) => <div key={i} className="home-card home-skeleton" aria-hidden="true" />)}
                    </div>
                  ) : clinics.length === 0 && others.length === 0 ? <p className="home-message">{t.empty}</p> : found.length === 0 ? (
                    <div className="home-message">
                      <p>{others.length > 0 ? t.nothingTish : t.nothing}</p>
                      <button type="button" className="home-btn" onClick={reset}>{t.showAll}</button>
                    </div>
                  ) : (
                    <div className={bookHint ? 'home-cards is-book' : 'home-cards'}>
                      {found.slice(0, limit).map((row) => (
                        <HomeClinicCard key={row.c.pageUrl} row={row} t={t} lang={lang} inApp={inApp} onLit={(on) => setLit(on ? row.c.pageUrl : null)}
                          onMap={row.c.lat != null ? () => openOnMap(row.c.pageUrl) : undefined} />
                      ))}
                    </div>
                  )}
                  {more > 0 && <button type="button" className="home-btn home-more" onClick={() => setLimit(limit + CLINICS)}>{t.moreClinics(Math.min(CLINICS, more))}</button>}
                  <OtherClinics lang={lang} rows={others} first={OTHERS} onLit={setLit} />
                </>
              )}
            </section>
          </div>
          {beside && (hasMap || clinics === null) && <div className="home-map">{map(true)}</div>}
        </div>
      </section>
      {/* Вне первого экрана: у него свой слой (isolation), и шапка легла бы поверх карты */}
      {!beside && onMap && hasMap && <div className="home-map-full">{map(false)}</div>}
    </>
  )
}
