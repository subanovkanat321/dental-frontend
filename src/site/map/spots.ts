import { withCity } from '../../lib/clinicSearch'
import { forDoctors, isShop, type LabCard, type Place, type PlacesTab } from '../cityPlacesData'
import type { OtherClinic, OtherRow } from '../otherClinicsData'
import type { DirectoryClinic } from '../web'
import type { Spot } from './cluster'

/** Всё, из чего складывается каталог: клиники Tish и остальные (как в списке), лаборатории в Tish, места справочника. */
export type CatalogPlaces = { clinics: { c: DirectoryClinic; book?: string }[]; others: OtherRow[]; labs: LabCard[]; places: Place[] }

type At = Place['spots'][number]
export type CatalogSpot = Spot & { address: string; of: { clinic: DirectoryClinic; book?: string } | { other: OtherClinic } | { lab: LabCard } | { place: Place; at: At; doctors: boolean } }

/** Места открытой вкладки, у которых есть точка на карте, — в том же порядке, что в списке. У магазина точек несколько: каждая отдельно. */
export function catalogSpots(tab: PlacesTab, { clinics, others, labs, places }: CatalogPlaces): CatalogSpot[] {
  const spots: CatalogSpot[] = []
  const add = (at: { lat?: number | null; lon?: number | null }, spot: Omit<CatalogSpot, 'lat' | 'lon'>) => {
    if (at.lat != null && at.lon != null) spots.push({ ...spot, lat: at.lat, lon: at.lon })
  }
  if (tab === 'clinics') {
    for (const { c, book } of clinics) add(c, { key: c.pageUrl, tone: 'tish', name: c.name ?? '', address: withCity(c.address, c.city) ?? '', of: { clinic: c, book } })
    for (const { c } of others) add(c, { key: `o${c.id}`, tone: 'other', name: c.name, address: c.address, of: { other: c } })
    return spots
  }
  const doctors = tab === 'doctors'
  if (doctors) for (const l of labs) add(l, { key: `l${l.code}`, tone: 'lab', name: l.name, address: withCity(l.address, l.city) ?? '', of: { lab: l } })
  for (const p of places.filter(doctors ? forDoctors : isShop)) {
    p.spots.forEach((s, i) => add(s, { key: `p${p.id}-${i}`, tone: doctors ? 'lab' : 'shop', name: p.name, address: s.address, of: { place: p, at: s, doctors } }))
  }
  return spots
}

/** Есть ли что показать на карте хоть в одной вкладке. */
export const anyOnMap = (clinics: DirectoryClinic[], others: OtherClinic[], labs: LabCard[], places: Place[]) =>
  [...clinics, ...others, ...labs, ...places.flatMap((p) => p.spots)].some((p) => p.lat != null)
