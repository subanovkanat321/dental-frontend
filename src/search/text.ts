/**
 * Текст для поиска по приложению (src/search): нижний регистр, «ё» как «е», без лишних знаков; раскладка
 * (набрали «hfcgbcfybt» вместо «расписание»); опечатка в одну букву у слов от 5 букв.
 */

/** «Ё/ё» → «е», нижний регистр, знаки и эмодзи — пробелом, пробелы сжаты. */
export function norm(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Слова строки после norm. */
export function words(s: string): string[] {
  const n = norm(s)
  return n ? n.split(' ') : []
}

// Одна и та же клавиша: английская раскладка QWERTY ↔ русская ЙЦУКЕН
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`"
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё'
const EN_RU = new Map([...EN].map((ch, i) => [ch, RU[i]!]))
const RU_EN = new Map([...RU].map((ch, i) => [ch, EN[i]!]))

/** Набрали в английской раскладке: «hfcgbcfybt» → «расписание». Нет латиницы — null. */
export function enToRu(s: string): string | null {
  const low = s.toLowerCase()
  if (!/[a-z[\];',.`]/.test(low)) return null
  return [...low].map((ch) => EN_RU.get(ch) ?? ch).join('')
}

/** Набрали в русской раскладке латинское слово: «цфефыфзз» → «whatsapp». Нет кириллицы — null. */
export function ruToEn(s: string): string | null {
  const low = s.toLowerCase()
  if (!/[а-яё]/.test(low)) return null
  return [...low].map((ch) => RU_EN.get(ch) ?? ch).join('')
}

/** Расстояние Левенштейна, но не дальше `max` (дальше — max + 1): для одной опечатки этого хватает. */
export function editDistance(a: string, b: string, max = 1): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let before: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost)
      // Перестановка соседних букв («зарпалта») — тоже одна опечатка
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2]! + 1)
      cur.push(v)
      best = Math.min(best, v)
    }
    if (best > max) return max + 1
    before = prev
    prev = cur
  }
  return prev[b.length]!
}

/**
 * Насколько слово запроса подходит слову текста: 1 — то же слово, 0.85 — начало слова («зарп» → «зарплата»),
 * 0.6 — одна опечатка (у слов от 5 букв: «зарпалта», «напоминане»), 0 — нет.
 */
export function wordMatch(token: string, word: string, fuzzy: boolean): number {
  if (word === token) return 1
  if (word.startsWith(token)) return 0.85
  if (!fuzzy || token.length < 5) return 0
  // Слово целиком с опечаткой или начало слова той же длины с опечаткой («зарпл» в «зарплата»)
  if (editDistance(token, word) <= 1) return 0.6
  if (word.length > token.length && editDistance(token, word.slice(0, token.length)) <= 1) return 0.55
  return 0
}

/**
 * Совпадение запроса (слова `tokens`) с текстом: каждое слово запроса — у какого-то слова текста.
 * 1 — текст и есть запрос; 0.95 — текст начинается с запроса; иначе — худшее из слов. 0 — не подходит.
 */
export function phraseMatch(tokens: string[], text: string, fuzzy: boolean): number {
  if (!tokens.length || !text) return 0
  const q = tokens.join(' ')
  if (text === q) return 1
  if (text.startsWith(q)) return 0.95
  const ws = text.split(' ')
  let worst = 1
  for (const t of tokens) {
    let best = 0
    for (const w of ws) {
      best = Math.max(best, wordMatch(t, w, fuzzy))
      if (best === 1) break
    }
    if (best === 0) return 0
    worst = Math.min(worst, best)
  }
  return worst * 0.9
}
