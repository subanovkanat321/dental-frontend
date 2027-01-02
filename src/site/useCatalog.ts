import { useState } from 'react'

import { catalogRows, type CatalogFlag } from '../lib/catalogFilter'
import { useClinicFilter } from '../lib/clinicSearch'
import { useNearMe } from '../lib/nearMe'
import type { Reason } from '../lib/pick'
import { searchClinic, type CatalogService } from '../lib/serviceSearch'
import { catalogBase, catalogEntry } from './catalogEntry'
import type { PickState } from './ClinicPicker'
import { otherRows, useOtherClinics, type OtherRow } from './otherClinicsData'
import type { DirectoryClinic } from './web'

/** Строка списка: клиника, найденные услуги, расстояние; из подборки — «почему здесь» и ссылка на запись с временем. */
export type FoundClinic = { c: DirectoryClinic; hits: CatalogService[]; km: number | null; reasons?: Reason[]; book?: string }

/** Куда ведёт «Записаться» у клиники: время из подборки, запись в Tish, своя запись клиники; нет ничего — её страница. */
export const bookLink = ({ c, book }: FoundClinic) => book ?? c.bookingUrl ?? c.ownBookingUrl ?? c.pageUrl

const NO_FLAGS: Set<CatalogFlag> = new Set()

/**
 * Каталог клиник — один на главную tish.kg и /clinics: поиск (название, врач, адрес, услуга), город, «Рядом со мной», подборка и
 * «Другие стоматологии». Список и карта показывают одно и то же.
 *
 * «Подобрать клинику» не рисует своих карточек (2026-12-11, владелец: «почему клиники дублируются?»): выбрали кнопку, услугу или
 * описали, что беспокоит, — этот же список в порядке подборки, у карточек «почему здесь». Поиск, чипы и «до N сом» сужают и его. В
 * городе ничего — подборка из других городов (как она сама и пишет), поиск и чипы — к ним.
 */
export function useCatalog(list: DirectoryClinic[], { searchFrom = 0, initialQuery = '', flags = NO_FLAGS, max = null }: {
  searchFrom?: number; initialQuery?: string; flags?: Set<CatalogFlag>; max?: number | null
} = {}) {
  const filter = useClinicFilter(list, catalogBase, { searchFrom, initialQuery, matches: (c, q) => searchClinic(catalogBase(c), c.services, q).match })
  const query = filter.showSearch ? filter.query : ''
  const near = useNearMe()
  const everyOther = useOtherClinics()
  const [pick, setPick] = useState<PickState | null>(null)
  const picked = pick?.active ? pick : null
  const { rows, byService } = catalogRows(filter.shown, catalogEntry, query, flags, max, near.point)
  const known = otherRows(everyOther, query, filter.city, near.point)
  // По словам не нашлось ничего («ночью болит зуб») — подборка понимает их по смыслу, искать эти слова в клиниках уже не нужно
  const silent = Boolean(query.trim()) && list.length > 0 && rows.length === 0 && known.length === 0
  const heard = silent && Boolean(picked?.heard)
  const words = heard ? '' : query

  const found = ((): FoundClinic[] => {
    if (!picked) return rows
    const source = picked.otherCities || heard
      ? catalogRows(picked.rows.map((r) => r.c).filter((c) => !words.trim() || searchClinic(catalogBase(c), c.services, words).match), catalogEntry, words, flags, max, near.point).rows
      : rows
    const byUrl = new Map(source.map((r) => [r.c.pageUrl, r]))
    return picked.rows.flatMap(({ c, reasons, book }) => {
      const row = byUrl.get(c.pageUrl)
      // Оценку карточка и так показывает — в «почему здесь» она только главной причиной («Лучшая оценка»)
      return row ? [{ c: row.c, hits: row.hits, km: row.km, reasons: reasons.filter((r) => r.main || !r.text.startsWith('★')), book }] : []
    })
  })()
  // Клиники не из Tish — ниже своих. Включили фильтр, цену или подборку — про них мы этого не знаем и не показываем
  const others: OtherRow[] = !picked && flags.size === 0 && !max ? known : []

  return { filter, query, near, picked, setPick, found, others, everyOther, byService, silent }
}
