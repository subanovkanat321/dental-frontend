import { useState, type ReactNode } from 'react'

import type { GeoPoint } from '../../lib/catalogFilter'
import { PlaceCard, TishLab } from '../CityPlaces'
import type { PlacesTab } from '../cityPlacesData'
import { OtherCard } from '../OtherClinics'
import type { OtherClinic } from '../otherClinicsData'
import { PlaceAddress } from '../placeBits'
import { RatingBadge } from '../Reviews'
import type { DirectoryClinic } from '../web'
import PlacesMap, { type MapSpot, type ShowSpot } from './PlacesMap'
import { catalogSpots, type CatalogPlaces, type CatalogSpot } from './spots'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: { route: 'Маршрут', book: 'Записаться', site: 'Цены, врачи и отзывы', openNow: 'Открыто сейчас', clinic: 'Стоматология' },
  ky: { route: 'Жол', book: 'Жазылуу', site: 'Баалар, дарыгерлер, пикирлер', openNow: 'Азыр ачык', clinic: 'Стоматология' },
  en: { route: 'Directions', book: 'Book', site: 'Prices, dentists and reviews', openNow: 'Open now', clinic: 'Dental clinic' },
}

/** Что показать на карте: открытая вкладка каталога — с тем же поиском, городом и фильтрами, что и список. */
export default function CatalogMap({ lang, tab, clinics, others, labs, places, tabs, ...map }: CatalogPlaces & {
  lang: Lang
  tab: PlacesTab
  tabs?: ReactNode
  me: GeoPoint | null
  locating: boolean
  denied: boolean
  onLocate: () => void
  onList?: () => void
  beside?: boolean
  lit?: string | null
  show?: ShowSpot | null
  cta?: ReactNode
}) {
  const spots = catalogSpots(tab, { clinics, others, labs, places }).map((s): MapSpot => ({ ...s, name: s.name || TEXTS[lang].clinic, card: card(lang, s) }))
  return <PlacesMap spots={spots} lang={lang} {...map}>{tabs}</PlacesMap>
}

/** Карточка места — та же, что в списке. У магазина с несколькими точками нажатая — первой. */
function card(lang: Lang, { of }: CatalogSpot): ReactNode {
  if ('clinic' in of) return <TishClinic lang={lang} clinic={of.clinic} book={of.book} />
  if ('other' in of) return <Other lang={lang} clinic={of.other} />
  if ('lab' in of) return <TishLab lang={lang} lab={of.lab} />
  return <PlaceCard lang={lang} place={{ ...of.place, spots: [of.at, ...of.place.spots.filter((o) => o !== of.at)] }} doctors={of.doctors} />
}

/** Клиника Tish на карте — коротко: оценка, адрес и запись; врачи и цены — на её странице. */
function TishClinic({ lang, clinic: c, book }: { lang: Lang; clinic: DirectoryClinic; book?: string }) {
  const t = TEXTS[lang]
  const url = book ?? c.bookingUrl ?? c.ownBookingUrl ?? c.telegramUrl
  return (
    <article className="site-card">
      <h3 className="catalog-name"><a href={c.pageUrl}>{c.name || t.clinic}</a></h3>
      <RatingBadge rating={c.rating} lang={lang} />
      {c.openNow && <p className="site-badges"><span className="site-badge ok">{t.openNow}</span></p>}
      <PlaceAddress address={c.address} city={c.city} route={t.route} />
      <div className="other-actions">
        {url && <a className="btn primary other-book" href={url}>{t.book}</a>}
        <a className="btn" href={c.pageUrl}>{t.site}</a>
      </div>
    </article>
  )
}

function Other({ lang, clinic }: { lang: Lang; clinic: OtherClinic }) {
  const [asking, setAsking] = useState(false)
  return <OtherCard lang={lang} clinic={clinic} asking={asking} onAsk={setAsking} />
}
