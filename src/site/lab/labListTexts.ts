import { translator, type LinkLang } from '../linkPage'

/** Поиск, «Срочное», свёрнутый список и схема зубов — общее для нарядов клиник и своих заказов лаборатории. */
const TEXTS = {
  ru: {
    more: 'Показать ещё {n}',
    search: 'Найти: номер, клиника, работа', nothing: 'Ничего не нашлось', chart: 'Схема зубов',
    tooth: 'Зуб {n}',
  },
  ky: {
    more: 'Дагы {n} көрсөтүү',
    search: 'Издөө: номер, клиника, жумуш', nothing: 'Эч нерсе табылган жок', chart: 'Тиштердин схемасы',
    tooth: '{n}-тиш',
  },
} as const

export const listText = (lang: LinkLang) => translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)

/** Поиск нужен, когда список длиннее экрана. */
export const SEARCH_FROM = 7

/** Каждое слово запроса есть в строке заказа; «№12» и «12» — одно и то же. */
export function matches(query: string, ...parts: (string | number | null | undefined)[]): boolean {
  const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е').replaceAll('№', ' ')
  const text = plain(parts.filter((p) => p != null).join(' '))
  return plain(query).split(/\s+/).every((w) => text.includes(w))
}
