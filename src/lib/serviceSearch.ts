import type { Schemas } from '../api/client'
import { SERVICE_GROUPS } from '../clinic/services'

/**
 * Поиск клиники по услуге в общем каталоге /clinics: «удаление», «чистка», «детский», «имплант», «удаление зуба
 * мудрости» — по названиям услуг клиник и их разделам (V169), с простыми окончаниями («детский» находит «Детская
 * стоматология») и несколькими словами пациентов («чистка» — «гигиена», «брекеты» — «ортодонтия»), в том числе
 * по-кыргызски («тиш жулдуруу» — удаление). Цена — «от» по найденным услугам: её присылает сервер, фронт только
 * показывает и сравнивает.
 */
export type CatalogService = Schemas['DirectoryControllerService']

const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е')

/** Основа слова: «удаление» → «удален», «детский» → «детск»; короткие — как есть. */
export function stem(word: string): string {
  return word.length > 5 ? word.slice(0, word.length - 2) : word
}

/** Начало слова пациента → что ещё искать в услуге (по-русски, по основе). */
const ALIASES: [string, string[]][] = [
  ['чистк', ['гигиен']], ['гигиен', ['чистк']], ['ребен', ['детск']], ['ребенк', ['детск']], ['дет', ['детск']],
  ['брекет', ['ортодонт']], ['элайнер', ['ортодонт']], ['коронк', ['ортопед']], ['протез', ['ортопед']],
  ['отбел', ['эстет']], ['винир', ['эстет']], ['пломб', ['терапи', 'кариес']], ['кариес', ['терапи', 'пломб']],
  ['скреж', ['капа', 'бруксизм']], ['бруксизм', ['капа', 'скрежет']], ['скрип', ['скрежет', 'капа']], ['мост', ['мостовидн']],
  ['диастем', ['щели']], ['щел', ['щели']], ['синус', ['костн']], ['оголен', ['рецесс']], ['люминир', ['винир']], ['уздеч', ['уздечк']],
  ['снимок', ['рентген']], ['снимк', ['рентген']], ['консульт', ['осмотр']], ['осмотр', ['консульт']],
  // По-кыргызски: «тиш» (зуб), «тиш жулдуруу» (удалить зуб), «тазалоо» (чистка), «бала, балдар» (ребёнок, дети), «кароо» (осмотр)
  ['тиш', ['зуб', 'стоматолог']], ['жулд', ['удален']], ['тазал', ['гигиен', 'чистк']], ['балдар', ['детск']], ['бала', ['детск']], ['кароо', ['осмотр', 'консульт']],
]

function serviceText(s: CatalogService): string {
  const group = SERVICE_GROUPS.find(([code]) => code === s.group)
  return norm([s.name, group?.[1], group?.[2]].filter(Boolean).join(' '))
}

/** Слово запроса есть в услуге: по основе или по словам пациентов. */
function inService(word: string, text: string): boolean {
  if (text.includes(stem(word))) return true
  return ALIASES.some(([prefix, extra]) => word.startsWith(prefix) && extra.some((e) => text.includes(e)))
}

/**
 * Подходит ли клиника под запрос. Слова, которых нет в названии, адресе и врачах (`base`), ищем в услугах: клиника
 * подходит, если хоть одна услуга содержит их все; такие услуги — `hits` (по ним цена «от»). Пустой запрос —
 * подходит всё, hits пусто.
 */
export function searchClinic(base: (string | null | undefined)[], services: CatalogService[] | null | undefined, query: string):
  { match: boolean; hits: CatalogService[] } {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return { match: true, hits: [] }
  const baseText = norm(base.filter(Boolean).join(' '))
  const rest = words.filter((w) => !baseText.includes(w))
  if (!rest.length) return { match: true, hits: [] }
  const hits = (services ?? []).filter((s) => {
    const text = serviceText(s)
    return rest.every((w) => inService(w, text))
  })
  return { match: hits.length > 0, hits }
}

/** Самая низкая цена «от» среди найденных услуг; цен нет — null. */
export function fromPrice(hits: CatalogService[]): number | null {
  const prices = hits.map((s) => s.priceSom).filter((p): p is number => p != null)
  return prices.length ? Math.min(...prices) : null
}

/** Найденные услуги для карточки: сначала с ценой — дешевле, потом без цены. */
export function sortedHits(hits: CatalogService[]): CatalogService[] {
  return [...hits].sort((a, b) => (a.priceSom ?? Infinity) - (b.priceSom ?? Infinity) || a.name.localeCompare(b.name, 'ru'))
}

/** Страница цен в списке /web/prices (PricePages бэкенда): название, «удаление зуба», основы слов. */
export type PriceTopicRef = { slug: string; title: string; genitive: string; url: string; words: string[] }

/**
 * Страница цен под поиск каталога: «удаление» → «Удаление зуба», «зуб мудрости» → «Удаление зуба мудрости», «чистка» →
 * «Профессиональная чистка зубов». Каждое слово запроса — в названии страницы или в её словах; подходит несколько —
 * первая (порядок сервера: от общей к частной). Пустой запрос или нет такой — null.
 */
export function priceTopicFor<T extends PriceTopicRef>(query: string, topics: T[]): T | null {
  const words = norm(query).split(/\s+/).filter((w) => w.length >= 3)
  if (!words.length) return null
  return topics.find((t) => {
    const title = norm(t.title)
    return words.every((w) => {
      const s = stem(w)
      return title.includes(s) || t.words.some((k) => k.startsWith(s) || s.startsWith(k))
        || ALIASES.some(([prefix, extra]) => w.startsWith(prefix) && extra.some((e) => title.includes(e) || t.words.includes(e)))
    })
  }) ?? null
}
