import { VOICE_NAME_HEARD } from './persona'

/**
 * Текст ответа помощника → текст для речи (голос «Альтрона»). Ответы в чате оформлены для глаз: эмодзи, списки, ссылки,
 * «1 500 сом». Вслух это звучит как мусор, поэтому перед озвучкой текст чистится здесь — одинаково для голоса сервера и
 * голоса устройства. Здесь же — разбор коротких голосовых ответов («да», «нет», «стоп») и обращения по имени («Альтрон, …»).
 */

/** Сколько знаков читаем вслух, если сервер не сказал своё (TTS_MAX_CHARS): длиннее — «остальное на экране». */
export const SPEECH_MAX_CHARS = 600

/** Хвост обрезанного ответа: полный текст остаётся в чате. */
export const REST_ON_SCREEN = 'Остальное — на экране.'

// Эмодзи целиком: сам значок, флаги, тон кожи и склейки (ZWJ, вариант-селектор, «клавиша» ⃣ — перечислены по одному:
// это комбинирующие знаки, в одном классе символов линтер их справедливо не любит)
const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200D|\uFE0F|\u20E3)+/gu
// Знак препинания после ссылки или адреса («…/guide, далее») — не их часть: пауза в речи остаётся
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'«»]+?(?=[.,;:!?)\]]*(?:\s|$))/gi
const PHONE = /\+?\d(?:[\s()-]*\d){8,}/g
const EMAIL = /[^@\s,;:]+@[^@\s,;:]+\.[\p{L}\d-]{2,}/gu

// Не буква и не цифра рядом: у JS `\b` кириллицу не понимает
const NOT_WORD_BEFORE = '(?<![\\p{L}\\p{N}])'
const NOT_WORD_AFTER = '(?![\\p{L}\\p{N}])'

/** «ср 24 дек.» из ответов помощника: день недели словом (после «на», «в» — «среду», «пятницу», «субботу»). */
const WEEKDAYS: Record<string, [string, string]> = {
  пн: ['понедельник', 'понедельник'], вт: ['вторник', 'вторник'], ср: ['среда', 'среду'], чт: ['четверг', 'четверг'],
  пт: ['пятница', 'пятницу'], сб: ['суббота', 'субботу'], вс: ['воскресенье', 'воскресенье'],
}
const WEEKDAY = new RegExp(`${NOT_WORD_BEFORE}((?:на|в|во)\\s+)?(пн|вт|ср|чт|пт|сб|вс)\\.?,?\\s+(?=\\d{1,2}(?:\\s|$))`, 'giu')

/** «24 дек.», «3 сент» — месяц полностью; «мая» уже слово. Ключ — первые три буквы. */
const MONTHS: Record<string, string> = {
  янв: 'января', фев: 'февраля', мар: 'марта', апр: 'апреля', июн: 'июня', июл: 'июля', авг: 'августа', сен: 'сентября',
  окт: 'октября', ноя: 'ноября', дек: 'декабря',
}
const MONTH = new RegExp(`(\\d{1,2})\\s+(янв|февр?|мар|апр|июн|июл|авг|сент?|окт|нояб?|дек)(\\.?)${NOT_WORD_AFTER}`, 'giu')
const MONTH_FULL = 'января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря'
const DATE_RANGE = new RegExp(`(\\d{1,2}\\s+(?:${MONTH_FULL}))\\s*[–—-]\\s*(\\d{1,2}\\s+(?:${MONTH_FULL}))`, 'giu')

/** «15 мин», «2 ч», «3 шт» — словом и в нужном числе: «15 минут», «2 часа», «3 штуки». */
const UNITS: Record<string, [string, string, string]> = {
  мин: ['минута', 'минуты', 'минут'], ч: ['час', 'часа', 'часов'], шт: ['штука', 'штуки', 'штук'],
  мес: ['месяц', 'месяца', 'месяцев'], нед: ['неделя', 'недели', 'недель'], дн: ['день', 'дня', 'дней'],
}
const UNIT = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(мин|шт|мес|нед|дн|ч)(\\.?)${NOT_WORD_AFTER}`, 'giu')

/** Точка сокращения («мин.», «дек.») заодно заканчивала фразу — оставляем её: дальше конец строки или заглавная буква. */
const sentenceDot = (dot: string, rest: string) => (dot && /^[ \t]*(?:$|\n|[A-ZА-ЯЁ])/.test(rest) ? '.' : '')
const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/g

/** «11.06.2012» (так пишут дату приказа) — «11 июня 2012 года»: по цифрам голос читает «одиннадцать ноль шесть…». */
const MONTH_BY_NUMBER = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября',
  'декабря']
const NUMERIC_DATE = /(?<![\d.])(\d{1,2})\.(\d{2})\.(\d{4})(?![\d.])/g

/**
 * ЗАГОЛОВОК ПРОПИСНЫМИ (так в текстах клинических протоколов) голос может прочитать по буквам — читаем обычными, с
 * заглавной. Короткие сокращения («МКБ», «МЗ КР», «ОПГ и КЛКТ») не трогаем: в куске должно быть слово от пяти букв.
 */
const CAPS_RUN = /(?<![\p{L}\p{N}])\p{Lu}+(?:[\s,–—-]+\p{Lu}+)*(?![\p{L}\p{N}])/gu
const calm = (run: string) =>
  (/\p{Lu}{5}/u.test(run) ? run[0]! + run.slice(1).toLowerCase() : run)

/** «Приказ МЗ КР», «протокол МЗ КР» — «Минздрава Кыргызстана»: буквы «эм-зэ ка-эр» на слух не разобрать. */
const MINISTRY = /((?:протокол|приказ|руководств)\p{L}*)\s+МЗ\s+КР(?![\p{L}\p{N}])/giu

/** «1 минута», «2 минуты», «5 минут»; дробное («1,5») — «часа». */
function plural(number: string, forms: [string, string, string]): string {
  if (/[.,]/.test(number)) return forms[1]
  const n = Number(number) % 100
  if (n >= 11 && n <= 14) return forms[2]
  const last = n % 10
  return last === 1 ? forms[0] : last >= 2 && last <= 4 ? forms[1] : forms[2]
}

/** Латиница и сокращения, которые русский голос читает по буквам или с акцентом, — как их говорят в клинике. */
const SAID: [RegExp, string][] = [
  [/\bTish\s+AI\b/gi, 'Тиш эй-ай'], [/\bTish\b/gi, 'Тиш'], [/\bWhatsApp\b/gi, 'ватсап'], [/\bTelegram\b/gi, 'телеграм'],
  [/\bExcel\b/gi, 'эксель'], [/\bCRM\b/g, 'си-эр-эм'], [/\bQR\b/g, 'кью-ар'], [/\bPDF\b/g, 'пэ-дэ-эф'], [/\bSMS\b/g, 'эс-эм-эс'],
  [/мкЗв/g, 'микрозиверт'], [/мЗв/g, 'миллизиверт'],
  [new RegExp(`${NOT_WORD_BEFORE}т\\.\\s?д\\.`, 'giu'), 'так далее'], [new RegExp(`${NOT_WORD_BEFORE}т\\.\\s?е\\.`, 'giu'), 'то есть'],
  [new RegExp(`${NOT_WORD_BEFORE}тел\\.`, 'giu'), 'телефон'], [new RegExp(`${NOT_WORD_BEFORE}каб\\.`, 'giu'), 'кабинет'],
]

/**
 * Грамотное чтение (владелец 2026-12-23: «серьёзный грамотный голос»): то, что на экране записано коротко, вслух
 * звучит словами — «ср 24 дек.» → «среда, 24 декабря», «10:00–10:30» → «с 10:00 до 10:30», «+15 мин» → «плюс 15 минут»,
 * «№ 3» → «номер 3», «20%» → «20 процентов», «Tish AI» → «Тиш эй-ай», «Приказ МЗ КР № 327 от 11.06.2012» → «Приказ
 * Минздрава Кыргызстана номер 327 от 11 июня 2012 года», «ЛЕЧЕНИЕ ГИНГИВИТА» → «Лечение гингивита».
 */
function literate(text: string): string {
  let out = text
    .replace(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})/g, 'с $1 до $2')
    .replace(WEEKDAY, (_m, prep: string | undefined, day: string) => `${prep ?? ''}${WEEKDAYS[day.toLowerCase()]![prep ? 1 : 0]}, `)
    .replace(MONTH, (m: string, day: string, month: string, dot: string, at: number, all: string) =>
      `${day} ${MONTHS[month.toLowerCase().slice(0, 3)]}${sentenceDot(dot, all.slice(at + m.length))}`)
    .replace(DATE_RANGE, 'с $1 по $2')
    .replace(UNIT, (m: string, n: string, unit: string, dot: string, at: number, all: string) =>
      `${n} ${plural(n, UNITS[unit.toLowerCase()]!)}${sentenceDot(dot, all.slice(at + m.length))}`)
    .replace(PERCENT, (_m, n: string) => `${n} ${plural(n, ['процент', 'процента', 'процентов'])}`)
    .replace(NUMERIC_DATE, (m: string, day: string, month: string, year: string) =>
      (Number(day) >= 1 && Number(day) <= 31 && MONTH_BY_NUMBER[Number(month) - 1]
        ? `${Number(day)} ${MONTH_BY_NUMBER[Number(month) - 1]} ${year} года` : m))
    .replace(MINISTRY, '$1 Минздрава Кыргызстана')
    .replace(CAPS_RUN, calm)
    .replace(/№\s*(?=\d)/g, 'номер ')
    .replace(/(^|[\s(])\+(?=\d)/gm, '$1плюс ')
    .replace(/(^|[\s(])−(?=\d)/gm, '$1минус ')
  for (const [re, word] of SAID) out = out.replace(re, word)
  return out
}

/**
 * Текст для речи: без эмодзи, разметки, ссылок, телефонов и почты; строки и пункты списка — отдельными фразами;
 * «1 500» — одним числом; даты, единицы и сокращения — словами ({@link literate}). Не длиннее {@code maxChars}:
 * обрезаем по границе фразы и добавляем «Остальное — на экране».
 */
export function speakable(text: string, maxChars = SPEECH_MAX_CHARS): string {
  const lines = literate(withLegend(text)
    .replace(URL_RE, ' ссылка на экране ')
    .replace(EMAIL, ' адрес на экране ')
    .replace(PHONE, ' номер на экране ')
    .replace(EMOJI, ' ')
    // «1 500 сом», «12 000» (обычный, неразрывный и узкий пробел) — одно число, иначе читается «один пятьсот»
    .replace(/(\d)[ \u00A0\u202F](?=\d{3}(?!\d))/g, '$1'))
    // «09:00» — «9:00»: с нулём впереди голос читает «ноль девять»
    .replace(/(^|[^\d:])0(\d:[0-5]\d)(?![\d:])/g, '$1$2')
    // «10:00 — Асанова А.»: тире между частями — пауза
    .replace(/\s+[—–]\s+/g, ', ')
    // «Касса → Принять оплату», «раздел → подраздел»: стрелка — пауза; скобки пометок «[…]» вслух не нужны
    .replace(/\s*→\s*/g, ', ')
    .replace(/[*_`#>|[\]]+/g, ' ')
    .replace(/[«»"]/g, '')
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-•·▪◦]|\d+[.)])\s+/, '').replace(/\s*·\s*/g, ', ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    // Строка без точки в конце («Завтра не подтвердили: 1») — отдельная фраза
    .map((line) => (/[.!?…:;,]$/.test(line) ? line : `${line}.`))
  const clean = lines.join(' ').replace(/\s+([.,!?;:])/g, '$1').replace(/([,;:])\./g, '.').replace(/,\s*,/g, ',').trim()
  if (clean.length <= maxChars) return clean
  const room = Math.max(0, maxChars - REST_ON_SCREEN.length - 1)
  let cut = ''
  for (const s of sentences(clean)) {
    if (cut.length + s.length + 1 > room) break
    cut = cut ? `${cut} ${s}` : s
  }
  // Первая же фраза длиннее лимита — режем по слову
  if (!cut) cut = `${clean.slice(0, room).replace(/\s+\S*$/, '')}…`
  return `${cut} ${REST_ON_SCREEN}`
}

/**
 * Значки состояния из подписи под расписанием («✅ подтвердил · ❔ не подтвердил · ✔️ состоялся…») — словами: в строках
 * «10:00 · М. Б. ✅» значок становится «, подтвердил», а сама подпись вслух не читается. Соответствие берём из текста
 * ответа, а не зашиваем здесь: поменяют значки на сервере — голос не разойдётся с экраном.
 */
function withLegend(text: string): string {
  const item = new RegExp(`^(${EMOJI.source})\\s*(\\S.*)$`, 'u')
  const words = new Map<string, string>()
  const rest = text.split('\n').filter((line) => {
    const parts = line.split('·').map((part) => part.trim())
    if (parts.length < 3) return true
    const pairs = parts.map((part) => item.exec(part))
    if (pairs.some((pair) => !pair)) return true
    pairs.forEach((pair) => words.set(pair![1]!, pair![2]!))
    return false
  })
  if (words.size === 0) return text
  return rest.map((line) => line.replace(EMOJI, (mark) => (words.has(mark) ? `, ${words.get(mark)}` : mark))).join('\n')
}

/** Фразы текста — по точке, «!», «?» и «…» с пробелом после (сокращения вроде «А.» остаются в своей фразе). */
export function sentences(text: string): string[] {
  const out: string[] = []
  let start = 0
  const re = /[.!?…]+(?=\s+(?:[A-ZА-ЯЁ\d]|$))/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    // «Асанова А. в 10:00», «Н. А.» — одиночная заглавная перед точкой: инициал, а не конец фразы. Но если дальше
    // цифра («…Н. А. 10:00, Г. С.» — строки расписания), это уже следующая фраза
    const before = text.slice(Math.max(0, m.index - 2), m.index)
    const next = text.slice(m.index + m[0].length).trimStart()[0] ?? ''
    if (/(^|[\s.])[A-ZА-ЯЁ]$/.test(before) && !/\d/.test(next)) continue
    out.push(text.slice(start, m.index + m[0].length).trim())
    start = m.index + m[0].length
  }
  const tail = text.slice(start).trim()
  if (tail) out.push(tail)
  return out.filter(Boolean)
}

/**
 * Куски для голоса устройства: Chrome обрывает длинную реплику (секунд через 15), поэтому читаем по фразам, склеивая
 * короткие до {@code max} знаков.
 */
export function speechChunks(text: string, max = 180): string[] {
  const out: string[] = []
  for (const s of sentences(text)) {
    const last = out[out.length - 1]
    if (last !== undefined && last.length + s.length + 1 <= max) out[out.length - 1] = `${last} ${s}`
    else out.push(s)
  }
  return out
}

// После имени — знак или пробел (или конец фразы): «Альтронов пришёл» — фамилия, а не обращение
const WAKE = new RegExp(`^\\s*(?:(?:эй|окей|ок|привет|слушай|скажи)[,!\\s]+)?(?:${VOICE_NAME_HEARD.join('|')})(?:[,.!?:;\\s]+|$)`, 'i')

/** «Альтрон, кто следующий?» → «кто следующий?»: обращение — не часть вопроса. Одно обращение без вопроса — пусто. */
export function stripWakeWord(text: string): string {
  return text.replace(WAKE, '').trim()
}

function plain(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

const YES = new Set(['да', 'да да', 'ага', 'угу', 'подтверждаю', 'да подтверждаю', 'верно', 'все верно', 'да верно', 'правильно', 'да правильно',
  'все правильно', 'давай', 'да давай', 'записывай', 'да записывай', 'хорошо', 'да хорошо', 'конечно', 'да конечно', 'согласен', 'согласна', 'ок', 'окей'])
const NO = new Set(['нет', 'нет нет', 'не надо', 'нет не надо', 'не нужно', 'нет не нужно', 'отмена', 'отмени', 'отменить', 'отменяй', 'неверно',
  'неправильно', 'не то', 'нет не то', 'не так', 'передумал', 'передумала'])
const STOP = new Set(['стоп', 'хватит', 'спасибо', 'спасибо все', 'все спасибо', 'все', 'на этом все', 'пока', 'отбой', 'закончили', 'закончим',
  'достаточно', 'выключись', 'замолчи', 'тихо', 'до свидания', 'больше ничего', 'ничего', 'нет спасибо', 'спасибо пока', 'спасибо хватит'])

/**
 * Ответ на «Подтвердить?»: только короткая точная фраза целиком («да», «подтверждаю», «нет», «отмена») — запись,
 * перенос и отмену нельзя подтвердить случайным словом из длинной фразы. Всё остальное — null (это новый вопрос).
 */
export function yesNo(text: string): 'yes' | 'no' | null {
  const t = plain(stripWakeWord(text))
  if (YES.has(t)) return 'yes'
  if (NO.has(t)) return 'no'
  return null
}

/** «Стоп», «хватит», «спасибо» — закончить разговор. Тоже только фраза целиком. */
export function isStopPhrase(text: string): boolean {
  return STOP.has(plain(stripWakeWord(text)))
}

const ORDINALS: string[][] = [
  ['первый', 'первая', 'первое', 'первого', 'первую', 'первым', 'один', '1'],
  ['второй', 'вторая', 'второе', 'второго', 'вторую', 'вторым', 'два', '2'],
  ['третий', 'третья', 'третье', 'третьего', 'третью', 'третьим', 'три', '3'],
  ['четвертый', 'четвертая', 'четвертое', 'четвертого', 'четвертую', 'четвертым', 'четыре', '4'],
  ['пятый', 'пятая', 'пятое', 'пятого', 'пятую', 'пятым', 'пять', '5'],
]
/** Слова вокруг выбора: «пусть будет второй вариант», «давай на 15:00». */
const CHOICE_FILLERS = new Set(['вариант', 'номер', 'пусть', 'будет', 'давай', 'выбираю', 'выбери', 'это', 'этот', 'эта', 'на', 'в', 'к', 'у', 'да', 'ну', 'тогда', 'пожалуйста'])

/** Одно ли это слово: «Асанова» и «Асанов», «наличными» и «Наличные» — разные окончания одного слова. */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  const short = Math.min(a.length, b.length)
  if (short < 4) return false
  let common = 0
  while (common < short && a[common] === b[common]) common++
  return common >= Math.max(4, short - 2)
}

/**
 * Какой вариант назвали голосом: номер («второй», «вариант 2») или название — все сказанные слова есть в подписи ровно
 * одной кнопки («Асанов», «15:00», «наличными»). Не подошло ни к одной или к нескольким — −1: это новый вопрос.
 * Выбирать так можно только внутри карточки (роль кнопки `choice`): до «Да» она ничего не меняет.
 */
export function pickChoice(heard: string, labels: string[]): number {
  const words = plain(stripWakeWord(heard)).split(' ').filter((w) => w && !CHOICE_FILLERS.has(w))
  if (words.length === 0) return -1
  if (words.length === 1) {
    const n = ORDINALS.findIndex((forms) => forms.includes(words[0]!))
    if (n >= 0) return n < labels.length ? n : -1
  }
  const hits = labels
    .map((label, i) => ({ i, tokens: plain(label.replace(EMOJI, ' ')).split(' ').filter(Boolean) }))
    .filter(({ tokens }) => words.every((w) => tokens.some((t) => sameWord(w, t))))
  return hits.length === 1 ? hits[0]!.i : -1
}

const NTH = ['первый', 'второй', 'третий', 'четвёртый', 'пятый']

/** Варианты карточки вслух: до четырёх — перечисляем («первый — …; второй — …»), больше — «на экране». */
export function choicesPhrase(labels: string[]): string {
  const names = labels.map((l) => speakable(l).replace(/[.!?]+$/, '')).filter(Boolean)
  if (names.length === 0) return ''
  if (names.length > 4) return 'Варианты — на экране: назовите нужный или нажмите.'
  return `Варианты: ${names.map((n, i) => `${NTH[i]} — ${n}`).join('; ')}. Назовите вариант.`
}
