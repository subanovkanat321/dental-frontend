import type { Schemas } from '../api/client'
import { inCity, quoted } from './clinicSite'
import { plural } from './plural'
import { somText } from './time'

/** Страница лаборатории tish.kg/lab/<код> (V563 бэкенда): что видят посетители. */
export type LabSiteData = Schemas['LabSitesSite']
export type LabPrice = Schemas['LabSitesPrice']

export const labPath = (code: string) => `/lab/${code}`
export const labUrl = (code: string) => `${window.location.origin}${labPath(code)}`

/** Код лаборатории из адреса /lab/<код>. */
export const labCodeOf = (path: string) => /^\/lab\/([a-z0-9-]{1,60})\/?$/.exec(path)?.[1] ?? null

const isLabWord = (name: string) => name.toLowerCase().includes('лаборатор')

/** Как в <title> от сервера (SeoController.labTitle): поисковик видит одно и то же до и после загрузки страницы. */
export function labTitle(name: string, city: string | null | undefined, lang: 'ru' | 'ky' = 'ru'): string {
  if (lang === 'ky') return `${name}${city ? `, ${city}` : ''} — иштердин баалары жана сүрөттөрү`
  return `${isLabWord(name) ? name : `Зуботехническая лаборатория ${quoted(name)}`}${inCity(city)} — цены и фото работ`
}

/** «коронка, мост и капа». */
const listed = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} и ${items.at(-1)}`

/** Что делает лаборатория — для списка «Делаем»: разделы прайса, а без них — сами работы. */
export function labMakes(prices: readonly LabPrice[]): string[] {
  const sections = [...new Set(prices.flatMap((p) => (p.section ? [p.section] : [])))]
  return sections.length > 1 ? sections : prices.map((p) => p.name)
}

/** Прайс по разделам, как его составила лаборатория: порядок — первого появления, работы без раздела — в конце. */
export function labSections(prices: readonly LabPrice[]): { name: string | null; items: LabPrice[] }[] {
  const names = [...new Set(prices.map((p) => p.section ?? null))].sort((a, b) => Number(a === null) - Number(b === null))
  return names.map((name) => ({ name, items: prices.filter((p) => (p.section ?? null) === name) }))
}

/**
 * «О лаборатории», пока свой текст не написали: только то, что лаборатория уже указала сама — город и работы прайса — и как она
 * принимает работу в Tish. Ничего за неё не обещаем.
 */
export function labAbout(site: Pick<LabSiteData, 'city' | 'prices'>, lang: 'ru' | 'ky'): string {
  const works = site.prices.slice(0, 5).map((p) => p.name.charAt(0).toLowerCase() + p.name.slice(1))
  if (lang === 'ky') {
    return [`Тиш-техникалык лаборатория${site.city ? `, ${site.city}` : ''}.`, works.length > 0 && `Жасайбыз: ${works.join(', ')}${site.prices.length > works.length ? ' ж. б.' : ''}.`,
      'Клиника иштин абалын каалаган убакта шилтемеден көрөт.'].filter(Boolean).join(' ')
  }
  const more = site.prices.length > works.length
  return [`Зуботехническая лаборатория${inCity(site.city)}.`, works.length > 0 && `Делаем: ${listed(more ? [...works, 'другое'] : works)}.`,
    'Клиника в любой момент видит по ссылке, что с её работой.'].filter(Boolean).join(' ')
}

/** Самая низкая цена прайса; нет цен — null. */
export function labFrom(prices: readonly LabPrice[]): number | null {
  const known = prices.flatMap((p) => (p.priceSom ? [p.priceSom] : []))
  return known.length > 0 ? Math.min(...known) : null
}

/** Самый короткий срок прайса в днях; сроков нет — null. */
export function labFastest(prices: readonly LabPrice[]): number | null {
  const known = prices.flatMap((p) => (p.days ? [p.days] : []))
  return known.length > 0 ? Math.min(...known) : null
}

/** За что цена: «за работу», «за челюсть»; за зуб — обычное дело, не пишем. */
export const perText = (per: LabPrice['per'], lang: 'ru' | 'ky'): string | null =>
  per === 'UNIT' ? null : lang === 'ky' ? (per === 'JAW' ? 'бир жаакка' : 'бүт ишке') : per === 'JAW' ? 'за челюсть' : 'за работу'

/** «от 800 сом», «800 сомдон баштап». */
export const fromSom = (som: number, lang: 'ru' | 'ky') => lang === 'ky' ? `${somText(som)}дон баштап` : `от ${somText(som)}`

/** «от 1 дня», «от 5 дней»; по-кыргызски — «5 күндөн баштап». */
export const fromDays = (n: number, lang: 'ru' | 'ky') => lang === 'ky' ? `${n} күндөн баштап` : `от ${n} ${plural(n, 'дня', 'дней', 'дней')}`

/** «1 день», «3 дня», «5 дней»; по-кыргызски — «5 күн». */
export function daysText(n: number, lang: 'ru' | 'ky'): string {
  if (lang === 'ky') return `${n} күн`
  return `${n} ${plural(n, 'день', 'дня', 'дней')}`
}
