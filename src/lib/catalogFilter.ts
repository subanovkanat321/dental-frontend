import { useState } from 'react'

import { fromPrice, searchClinic, sortedHits, type CatalogService } from './serviceSearch'

/**
 * Фильтры и порядок каталога клиник поверх поиска по услуге (serviceSearch): «Открыто сейчас», «Работают в выходные»,
 * «Детский врач» и цена «до N сом». Логика — та же, что у каталога сайта /clinics (src/site/Directory.tsx); отдельным
 * модулем — для поиска стоматолога в Mini App пациента (src/patient/FindScreen.tsx). Только показ: цены и признаки
 * присылает сервер (/web/clinics), фронт их не считает.
 */
export type CatalogFlag = 'open' | 'weekend' | 'kids'

/** Цены-подсказки «до N сом» под поиском по услуге — как на сайте. */
export const PRICE_CHIPS = [2000, 5000]

/** Что нужно от клиники для фильтров: текст поиска, прайс и признаки. */
export type CatalogEntry = {
  base: (string | null | undefined)[]
  services?: CatalogService[] | null
  openNow?: boolean | null
  weekends?: boolean | null
  kids?: boolean | null
}

export type CatalogRow<C> = { c: C; index: number; hits: CatalogService[]; price: number | null }

/**
 * Отфильтровать и упорядочить: нашлась услуга — с ней первыми, дешевле выше, без цены — после; «до N сом» — только
 * среди клиник с ценой. Без услуги в запросе — порядок списка.
 */
export function catalogRows<C>(shown: C[], entry: (c: C) => CatalogEntry, query: string, flags: Set<CatalogFlag>, max: number | null):
  { rows: CatalogRow<C>[]; byService: boolean } {
  const all = shown.map((c, index) => {
    const e = entry(c)
    const { hits } = searchClinic(e.base, e.services, query)
    return { c, e, index, hits: sortedHits(hits), price: fromPrice(hits) }
  })
  const byService = all.some((r) => r.hits.length)
  const rows = all
    .filter(({ e }) => (!flags.has('open') || e.openNow) && (!flags.has('weekend') || e.weekends) && (!flags.has('kids') || e.kids))
    .filter((r) => !byService || !max || (r.price != null && r.price <= max))
    .sort((a, b) => byService ? (Number(b.hits.length > 0) - Number(a.hits.length > 0)) || ((a.price ?? Infinity) - (b.price ?? Infinity)) || a.index - b.index : 0)
    .map(({ c, index, hits, price }) => ({ c, index, hits, price }))
  return { rows, byService }
}

/** Включённые фильтры и «до N сом»: переключить, сбросить. */
export function useCatalogFlags() {
  const [flags, setFlags] = useState<Set<CatalogFlag>>(() => new Set())
  const [max, setMax] = useState<number | null>(null)
  const toggle = (f: CatalogFlag) => setFlags((now) => {
    const next = new Set(now)
    if (next.has(f)) next.delete(f)
    else next.add(f)
    return next
  })
  const reset = () => {
    setFlags(new Set())
    setMax(null)
  }
  return { flags, toggle, max, setMax, reset }
}
