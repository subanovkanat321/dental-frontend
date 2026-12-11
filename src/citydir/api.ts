import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, upload, type ApiError, type Schemas } from '../api/client'
import { LAB } from '../lab/api'
import { plural } from '../lib/plural'
import { PURCHASES } from '../stock/purchase/api'

export type CityEntry = Schemas['CityDirectoryViewsEntryView']
export type CityKind = CityEntry['kinds'][number]
export type CityTarget = Schemas['CityDirectoryViewsCopied']['to']
export type CityDraft = Schemas['CityDirectoryViewsEntryDraft']
export type Copied = Schemas['CityDirectoryViewsCopied']
export type ImportReport = Schemas['CityDirectoryViewsImportReport']

/**
 * Справочник города для клиники: все записи города (их десятки — фильтр и поиск на месте), с «уже у вас».
 * @param city город; null — город клиники (решает сервер: нет записей в нём — Бишкек)
 */
export function useCityDirectory(city: string | null) {
  return useQuery({
    queryKey: ['city-directory', 'list', city ?? ''],
    queryFn: () => unwrap(api.GET('/api/directory', { params: { query: city ? { city } : {} } })),
    staleTime: 5 * 60_000,
  })
}

/** Города справочника (с числом записей) и какой показать сразу. */
export function useDirectoryCities() {
  return useQuery({
    queryKey: ['city-directory', 'cities'],
    queryFn: () => unwrap(api.GET('/api/directory/cities')),
    staleTime: 5 * 60_000,
  })
}

/** «＋ Добавить к себе»: копия в поставщики или лаборатории; уже было — сервер вернёт то, что есть (created: false). */
export function useCopyFromDirectory() {
  const client = useQueryClient()
  return useMutation<Copied, ApiError, { id: number; to: CityTarget }>({
    mutationFn: ({ id, to }) => unwrap(api.POST('/api/directory/{id}/copy', { params: { path: { id } }, body: { to } })),
    onSuccess: (copied) => {
      void client.invalidateQueries({ queryKey: ['city-directory'] })
      void client.invalidateQueries({ queryKey: copied.to === 'LAB' ? LAB : PURCHASES })
    },
  })
}

/** Куда класть запись: лабораторию — в лаборатории, если её открыли из «Лаборатории» или другого вида у неё нет. */
export function targetOf(e: CityEntry, context: CityTarget): CityTarget {
  const lab = e.kinds.includes('LAB')
  const supply = e.kinds.includes('INSTRUMENTS') || e.kinds.includes('MATERIALS')
  if (lab && (context === 'LAB' || !supply)) return 'LAB'
  return supply ? 'SUPPLIER' : 'LAB'
}

/** Уже в списке клиники — туда, куда кнопка положила бы. */
export function alreadyMine(e: CityEntry, to: CityTarget): boolean {
  return to === 'LAB' ? e.inLabs : e.inSuppliers
}

// ---- Платформа

const PLATFORM = ['platform', 'city-directory'] as const

export function usePlatformDirectory(enabled: boolean) {
  return useQuery({
    queryKey: PLATFORM,
    queryFn: () => unwrap(api.GET('/api/platform/directory')),
    enabled,
  })
}

export function useSaveDirectoryEntry() {
  const client = useQueryClient()
  return useMutation<CityEntry, ApiError, { id?: number; draft: CityDraft }>({
    mutationFn: ({ id, draft }) => id == null
      ? unwrap(api.POST('/api/platform/directory', { body: draft }))
      : unwrap(api.PUT('/api/platform/directory/{id}', { params: { path: { id } }, body: draft })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: PLATFORM })
      void client.invalidateQueries({ queryKey: ['city-directory'] })
    },
  })
}

/** «Загрузить список»: текст или файл → проверка (preview) или сохранение. */
export function directoryImport(form: FormData, save: boolean): Promise<ImportReport> {
  return upload<ImportReport>(save ? '/api/platform/directory/import' : '/api/platform/directory/import/preview', form)
}

export function useDirectoryImport() {
  const client = useQueryClient()
  return useMutation<ImportReport, ApiError, FormData>({
    mutationFn: (form) => directoryImport(form, true),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: PLATFORM })
      void client.invalidateQueries({ queryKey: ['city-directory'] })
    },
  })
}

/** Колонки «Загрузить список» — порядок любой (так их узнаёт сервер, DirectoryImport). */
export const IMPORT_COLUMNS = 'Название, Тип, Что делают, Телефон, Адрес, Район, Часы, Сайт, Рейтинг, Отзывов, Доставка, Опт, Ссылка, Город'

/** Запись → тело PUT как есть (скрыть / показать — то же сохранение с другим active). */
export function draftOf(e: CityEntry): CityDraft {
  return {
    city: e.city, kinds: e.kinds, name: e.name, what: e.what ?? '', site: e.site ?? '', rating: e.rating, reviews: e.reviews,
    delivery: e.delivery, wholesale: e.wholesale, clinicLab: e.clinicLab, note: e.note ?? '', active: e.active,
    branches: e.branches.map((b) => ({ address: b.address, district: b.district ?? '', hours: b.hours ?? '', phones: b.phones, sourceUrl: b.sourceUrl ?? '' })),
  }
}

/** Кнопка входа — одна и та же в «Склад → Заказ», «Лаборатории» и листах справочников клиники. */
export const CITY_BUTTON = '🏙 Справочник города'

export const KIND_LABEL: Record<CityKind, string> = { LAB: 'Лаборатории', INSTRUMENTS: 'Инструменты', MATERIALS: 'Материалы' }

/** «★ 4.8 (55 отзывов)»; без оценок — null. */
export function ratingText(e: CityEntry): string | null {
  if (e.rating == null) return null
  const n = e.reviews ?? 0
  return `★ ${e.rating.toFixed(1).replace('.', ',')} (${n} ${plural(n, 'отзыв', 'отзыва', 'отзывов')})`
}

/** «instagram.com/x, site.kg» → ссылки с https://. */
export function siteLinks(site: string | undefined): { href: string; text: string }[] {
  return (site ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => ({ href: /^https?:\/\//.test(s) ? s : `https://${s}`, text: s.replace(/^https?:\/\//, '') }))
}
