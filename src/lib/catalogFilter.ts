import { useState } from 'react'

import { fromPrice, searchClinic, sortedHits, type CatalogService } from './serviceSearch'

/**
 * Фильтры и порядок каталога клиник поверх поиска по услуге (serviceSearch): «Открыто сейчас», «Работают в выходные»,
 * «Детский врач», языки приёма («Кыргызча», «English»), «Наркоз/седация», «КТ на месте», «Детская зона», «All-on-4», «Акции», «Проверенные», «Рассрочка», цена «до N сом» и
 * «📍 Рядом со мной». Одна логика
 * для каталога сайта /clinics (src/site/Directory.tsx) и поиска стоматолога в Mini App (src/patient/FindScreen.tsx).
 * Только показ: цены и признаки присылает сервер (/web/clinics), фронт их не считает. Расстояние «N км» — на клиенте:
 * где пациент, на сервер не уходит.
 */
export type CatalogFlag = 'open' | 'weekend' | 'kidsClinic' | 'kids' | LangFlag | 'promo' | 'verified' | 'installments' | 'anesthesia' | 'ct' | 'kidsZone' | 'allOn'

/**
 * Языки приёма врача (профиль врача, V282 и V299 бэкенда) — фильтры «🗣 Кыргызча» и «🗣 English». Русский не фильтр: на нём
 * принимают все. Узбекский, казахский и турецкий врач может отметить в профиле, но фильтром их нет (владелец 2026-12-14:
 * в каталоге только кыргызский, русский и английский).
 */
export type LangFlag = 'ky' | 'en'

export const LANG_FLAGS: readonly LangFlag[] = ['ky', 'en']

/** Подписи языков на самих языках — одинаковые на русской и кыргызской странице (кроме «Кыргызча» — она в текстах). */
export const LANG_LABELS: Record<Exclude<LangFlag, 'ky'>, string> = { en: '🗣 English' }

/** Все фильтры по порядку чипов. */
export const CATALOG_FLAGS: CatalogFlag[] = ['open', 'weekend', 'kidsClinic', 'kids', ...LANG_FLAGS, 'anesthesia', 'ct', 'kidsZone', 'allOn', 'promo', 'verified', 'installments']

/**
 * Чипы, которые показываем, когда признак есть хоть у одной клиники (остальные — от двух клиник в списке): «Кыргызча»,
 * «Акции», «Проверенные», «Рассрочка» и «Что есть в клинике» (V291: «Наркоз/седация», «КТ на месте», «Детская зона»).
 */
export const ONE_IS_ENOUGH = new Set<CatalogFlag>(['kidsClinic', ...LANG_FLAGS, 'promo', 'verified', 'installments', 'anesthesia', 'ct', 'kidsZone', 'allOn'])

/** Флаги «Что есть в клинике» (V291) из галочек клиники: наркоз или седация, свой рентген/КТ, детская зона. */
export function amenityFlags(amenities?: string[] | null): Pick<CatalogEntry, 'anesthesia' | 'ct' | 'kidsZone'> {
  const has = (code: string) => Boolean(amenities?.includes(code))
  return { anesthesia: has('ANESTHESIA') || has('SEDATION'), ct: has('XRAY_CT'), kidsZone: has('KIDS_ZONE') }
}

/** Цены-подсказки «до N сом» под поиском по услуге — как на сайте. */
export const PRICE_CHIPS = [2000, 5000]

/** Точка на карте: широта и долгота. */
export type GeoPoint = { lat: number; lon: number }

/** Что нужно от клиники для фильтров: текст поиска, прайс, признаки и точка на карте. */
export type CatalogEntry = {
  base: (string | null | undefined)[]
  services?: CatalogService[] | null
  openNow?: boolean | null
  weekends?: boolean | null
  kids?: boolean | null
  /** «Детские клиники» (V310 бэкенда): профиль клиники «Только детская» */
  kidsClinic?: boolean | null
  /** языки приёма врачей клиники (профили врачей): фильтры языков */
  languages?: string[] | null
  /** есть акция в каталоге */
  promo?: boolean | null
  /** «✓ Проверена Tish» */
  verified?: boolean | null
  installments?: boolean | null
  /** «Что есть в клинике» (V291): наркоз или седация */
  anesthesia?: boolean | null
  /** свой рентген / КТ на месте */
  ct?: boolean | null
  kidsZone?: boolean | null
  /** делают All-on-4 / All-on-6: методика врача или услуга в прайсе (бэклог 2026-12-07, п. 3) */
  allOn?: boolean | null
  point?: GeoPoint | null
}

const FLAG_KEY: Record<Exclude<CatalogFlag, LangFlag>, keyof CatalogEntry> = {
  open: 'openNow', weekend: 'weekends', kids: 'kids', kidsClinic: 'kidsClinic', promo: 'promo', verified: 'verified', installments: 'installments',
  anesthesia: 'anesthesia', ct: 'ct', kidsZone: 'kidsZone', allOn: 'allOn',
}

const isLang = (f: CatalogFlag): f is LangFlag => (LANG_FLAGS as readonly string[]).includes(f)

/** Языки приёма всех врачей клиники — для фильтров языков. */
export const doctorLanguages = (doctors?: { languages?: string[] | null }[] | null) => [...new Set((doctors ?? []).flatMap((d) => d.languages ?? []))]

/** Подходит ли клиника под фильтр. */
export const hasFlag = (e: CatalogEntry, f: CatalogFlag) => (isLang(f) ? Boolean(e.languages?.includes(f)) : Boolean(e[FLAG_KEY[f]]))

export type CatalogRow<C> = { c: C; index: number; hits: CatalogService[]; price: number | null; km: number | null }

/** Расстояние по прямой, км (формула гаверсинусов). */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** «300 м» (до километра — сотнями метров), «3,4 км», «12 км». */
export function kmText(km: number): string {
  if (km < 0.95) return `${Math.max(100, Math.round(km * 10) * 100)} м`
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: km < 10 ? 1 : 0 }).format(km)} км`
}

/**
 * Отфильтровать и упорядочить: нашлась услуга — с ней первыми; «Рядом со мной» — ближе выше, без точки на карте — в
 * конце; иначе при услуге — дешевле выше, без цены — после. «до N сом» — только среди клиник с ценой. Без услуги и без
 * «рядом» — порядок списка.
 */
export function catalogRows<C>(shown: C[], entry: (c: C) => CatalogEntry, query: string, flags: Set<CatalogFlag>, max: number | null,
  near: GeoPoint | null = null): { rows: CatalogRow<C>[]; byService: boolean } {
  const all = shown.map((c, index) => {
    const e = entry(c)
    const { hits } = searchClinic(e.base, e.services, query)
    return { c, e, index, hits: sortedHits(hits), price: fromPrice(hits), km: near && e.point ? distanceKm(near, e.point) : null }
  })
  const byService = all.some((r) => r.hits.length)
  const rows = all
    .filter(({ e }) => [...flags].every((f) => hasFlag(e, f)))
    .filter((r) => !byService || !max || (r.price != null && r.price <= max))
    .sort((a, b) => (byService ? Number(b.hits.length > 0) - Number(a.hits.length > 0) : 0)
      || (near ? (a.km ?? Infinity) - (b.km ?? Infinity) : 0)
      || (byService ? (a.price ?? Infinity) - (b.price ?? Infinity) : 0)
      || a.index - b.index)
    .map(({ c, index, hits, price, km }) => ({ c, index, hits, price, km }))
  return { rows, byService }
}

/** Включённые фильтры и «до N сом»: переключить, сбросить. */
export function useCatalogFlags(initial?: { flags?: Set<CatalogFlag>; max?: number | null }) {
  const [flags, setFlags] = useState<Set<CatalogFlag>>(() => initial?.flags ?? new Set())
  const [max, setMax] = useState<number | null>(initial?.max ?? null)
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
