import { amenityFlags, doctorLanguages, type CatalogEntry } from '../lib/catalogFilter'
import type { DirectoryClinic } from './web'

/** По чему искать клинику: название, адрес, город, врачи. */
export const catalogBase = (c: DirectoryClinic) => [c.name, c.address, c.city, ...c.doctors.map((d) => d.fullName)]

/** Клиника каталога — для фильтров и порядка (lib/catalogFilter, общий с Mini App). */
export const catalogEntry = (c: DirectoryClinic): CatalogEntry => ({
  base: catalogBase(c), services: c.services, openNow: c.openNow, weekends: c.weekends, kids: c.kids, kidsClinic: c.audience === 'KIDS', languages: doctorLanguages(c.doctors),
  promo: Boolean(c.promos?.length), verified: c.verified, installments: c.installments, allOn: c.allOn, ...amenityFlags(c.amenities),
  point: c.lat != null && c.lon != null ? { lat: c.lat, lon: c.lon } : null,
})
