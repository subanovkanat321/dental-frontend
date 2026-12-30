import { useState, type ReactNode } from 'react'

import type { GeoPoint } from '../../lib/catalogFilter'
import { withCity } from '../../lib/clinicSearch'
import { PlaceCard, TishLab } from '../CityPlaces'
import { forDoctors, isShop, type LabCard, type Place, type PlacesTab } from '../cityPlacesData'
import { OtherCard } from '../OtherClinics'
import type { OtherClinic, OtherRow } from '../otherClinicsData'
import { PlaceAddress } from '../placeBits'
import { RatingBadge } from '../Reviews'
import type { DirectoryClinic } from '../web'
import PlacesMap, { type MapSpot } from './PlacesMap'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: { route: 'Маршрут', book: 'Записаться', site: 'Цены, врачи и отзывы', openNow: 'Открыто сейчас', clinic: 'Стоматология' },
  ky: { route: 'Жол', book: 'Жазылуу', site: 'Баалар, дарыгерлер, пикирлер', openNow: 'Азыр ачык', clinic: 'Стоматология' },
  en: { route: 'Directions', book: 'Book', site: 'Prices, dentists and reviews', openNow: 'Open now', clinic: 'Dental clinic' },
}

/** Что показать на карте: открытая вкладка каталога — с тем же поиском, городом и фильтрами, что и список. */
export default function CatalogMap({ lang, tab, clinics, others, labs, places, tabs, ...map }: {
  lang: Lang
  tab: PlacesTab
  clinics: { c: DirectoryClinic; book?: string }[]
  others: OtherRow[]
  labs: LabCard[]
  places: Place[]
  tabs: ReactNode
  me: GeoPoint | null
  locating: boolean
  denied: boolean
  onLocate: () => void
  onList: () => void
}) {
  const spots: MapSpot[] = []
  const add = (at: { lat?: number | null; lon?: number | null }, spot: Omit<MapSpot, 'lat' | 'lon'>) => {
    if (at.lat != null && at.lon != null) spots.push({ ...spot, lat: at.lat, lon: at.lon })
  }
  if (tab === 'clinics') {
    for (const { c, book } of clinics) {
      add(c, { key: c.pageUrl, tone: 'tish', name: c.name || TEXTS[lang].clinic, address: withCity(c.address, c.city) ?? '', card: <TishClinic lang={lang} clinic={c} book={book} /> })
    }
    for (const { c } of others) add(c, { key: `o${c.id}`, tone: 'other', name: c.name, address: c.address, card: <Other lang={lang} clinic={c} /> })
  } else {
    const doctors = tab === 'doctors'
    if (doctors) for (const l of labs) add(l, { key: `l${l.code}`, tone: 'lab', name: l.name, address: withCity(l.address, l.city) ?? '', card: <TishLab lang={lang} lab={l} /> })
    for (const p of places.filter(doctors ? forDoctors : isShop)) {
      // У магазина несколько точек — на карте каждая, в карточке нажатая первой
      p.spots.forEach((s, i) => add(s, {
        key: `p${p.id}-${i}`, tone: doctors ? 'lab' : 'shop', name: p.name, address: s.address,
        card: <PlaceCard lang={lang} place={{ ...p, spots: [s, ...p.spots.filter((o) => o !== s)] }} doctors={doctors} />,
      }))
    }
  }
  return <PlacesMap spots={spots} lang={lang} {...map}>{tabs}</PlacesMap>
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
