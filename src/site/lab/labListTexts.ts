import { translator, type LinkLang } from '../linkPage'

/** Поиск, «Срочное», свёрнутый список и схема зубов — общее для нарядов клиник и своих заказов лаборатории. */
const TEXTS = {
  ru: {
    urgent: 'Срочное', late: 'просрочено', today: 'сегодня', tomorrow: 'завтра', more: 'Показать ещё {n}',
    search: 'Найти: номер, клиника, работа', nothing: 'Ничего не нашлось', pick: 'Выбрать на схеме', hide: 'Скрыть схему', chart: 'Схема зубов',
    upper: 'Верхние', lower: 'Нижние', tooth: 'Зуб {n}',
  },
  ky: {
    urgent: 'Шашылыш', late: 'мөөнөтү өттү', today: 'бүгүн', tomorrow: 'эртең', more: 'Дагы {n} көрсөтүү',
    search: 'Издөө: номер, клиника, жумуш', nothing: 'Эч нерсе табылган жок', pick: 'Схемадан тандоо', hide: 'Схеманы жашыруу', chart: 'Тиштердин схемасы',
    upper: 'Үстүңкү', lower: 'Астыңкы', tooth: '{n}-тиш',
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
