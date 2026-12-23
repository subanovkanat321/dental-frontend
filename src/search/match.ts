import type { Group, SearchItem } from './searchIndex'
import { enToRu, phraseMatch, ruToEn, words } from './text'

/** `via` — экран нашёлся через раздел руководства: о чём он и что сделать на экране (вместо подсказки меню). */
export type Hit = { item: SearchItem; score: number; via?: string }

/**
 * Вес места, где совпало (DESIGN поиска: точное название > начало названия > слово «по смыслу» > текст справки):
 * название экрана — до 100 (точно 100, начало 95, слово 76, опечатка ~54), путь «Касса зарплата» — до 85,
 * слово «по смыслу» — до 70 (запрос целиком равен слову — 80: выше слова внутри чужого названия, аудит 2026-12-09: «долг» —
 * «Касса → Должники», а не «Напоминание о долге»), подсказка меню — до 45. Разделы руководства — ниже экранов: название до 40,
 * текст до 18.
 */
const W = { title: 100, path: 85, synonymExact: 80, synonym: 70, keys: 45, helpTitle: 40, helpText: 18 }

/** Сколько строк (кроме пациентов) показываем: около восьми — дальше глаз уже не читает. */
export const MAX_HITS = 8
const MAX_HELP = 3

function scoreOf(item: SearchItem, tokens: string[]): number {
  const m = item.match
  const help = item.group === 'help'
  let best = phraseMatch(tokens, m.title, true) * (help ? W.helpTitle : W.title)
  if (best >= (help ? W.helpTitle : W.title)) return best
  if (!help && tokens.length > 1) best = Math.max(best, phraseMatch(tokens, m.path, true) * W.path)
  const whole = tokens.join(' ')
  for (const s of m.synonyms) best = Math.max(best, s === whole ? W.synonymExact : phraseMatch(tokens, s, true) * W.synonym)
  if (m.keys) best = Math.max(best, phraseMatch(tokens, m.keys, false) * W.keys)
  // Текст справки — только по словам от трёх букв: «к», «на» нашли бы полкниги
  if (m.text && best < W.helpText && tokens.every((t) => t.length >= 3)) best = Math.max(best, phraseMatch(tokens, m.text, false) * W.helpText)
  return best
}

/**
 * Найти в индексе: регистр и «ё» не важны (text.ts norm), начало слова, одна опечатка у слов от 5 букв, набор не в той
 * раскладке («hfcgbcfybt» → «расписание», «цфеыфзз» → «whatsapp»). Лучшие сверху, не больше MAX_HITS.
 */
export function search(index: SearchItem[], query: string, max = MAX_HITS): Hit[] {
  const variants: [string[], number][] = [[words(query), 1]]
  const ru = enToRu(query)
  if (ru) variants.push([words(ru), 0.97])
  const en = ruToEn(query)
  if (en) variants.push([words(en), 0.97])
  if (!variants[0]![0].length) return []
  const hits: Hit[] = []
  index.forEach((item) => {
    let score = 0
    for (const [tokens, k] of variants) if (tokens.length) score = Math.max(score, scoreOf(item, tokens) * k)
    if (score >= 10) hits.push({ item, score })
  })
  // Сортировка устойчивая: при равных — порядок меню (разделы, подразделы, вкладки, действия, руководство)
  hits.sort((a, b) => b.score - a.score)
  // Справки — не больше трёх: экраны и действия важнее, книга — «почитать подробнее»
  let help = 0
  const shown = hits.filter((h) => h.item.group !== 'help' || ++help <= MAX_HELP)
  return withScreens(index, shown).slice(0, max)
}

/**
 * Раздел руководства — «почитать», а человеку нужен сам экран (2026-12-23): перед разделом ставим экран, о котором он
 * (helpScreens.ts). Экран уже найден выше сам — второй раз не показываем; найден ниже — поднимаем.
 */
function withScreens(index: SearchItem[], hits: Hit[]): Hit[] {
  const out: Hit[] = []
  const seen = new Set<string>()
  const put = (h: Hit) => {
    if (seen.has(h.item.id)) return
    seen.add(h.item.id)
    out.push(h)
  }
  for (const h of hits) {
    const { screen } = h.item
    const item = screen && index.find((i) => i.id === screen.id)
    if (item) put({ item, score: h.score, via: screen.then ? `${h.item.title}: ${screen.then}` : h.item.title })
    put(h)
  }
  return out
}

const ORDER: Group[] = ['screen', 'action', 'help']

/** Найденное группами: группа с лучшим совпадением — первой; внутри — по очкам. */
export function grouped(hits: Hit[]): { group: Group; hits: Hit[] }[] {
  const groups = ORDER.map((group) => ({ group, hits: hits.filter((h) => h.item.group === group) })).filter((g) => g.hits.length)
  return groups.sort((a, b) => b.hits[0]!.score - a.hits[0]!.score)
}

/**
 * Похоже на пациента: номер (от 3 цифр) или имя кириллицей (от 3 букв, только буквы, пробел, дефис) — и не точное
 * название экрана («касса» — это раздел, а не фамилия). Иначе с сервера не спрашиваем.
 */
export function looksLikePatient(query: string, topScore: number): boolean {
  const q = query.trim()
  const digits = q.replace(/\D/g, '')
  if (digits.length >= 3 && /^[\d\s+()-]+$/.test(q)) return true
  return /^[\p{Script=Cyrillic}\s.-]{3,}$/u.test(q) && topScore < 90
}
