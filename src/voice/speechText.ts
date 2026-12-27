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
/**
 * «tish.kg/login», «t.me/…» без «https://» — тоже адрес: так их пишет база знаний, а вслух выходило «Тиш точка кэ-гэ
 * слэш логин». Только известные окончания: «отчёт.pdf» и «т.е.» адресом не считаем.
 */
const BARE_URL = /(?<![\p{L}\p{N}@./-])(?:[a-z0-9-]+\.)+(?:kg|com|ru|org|net|me|io|app)(?![\p{L}\p{N}-])(?:\/[^\s<>"'«»]*?(?=[.,;:!?)\]]*(?:\s|$)))?/giu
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
// После даты может стоять точка конца фразы («…от 11.06.2012.») — но не продолжение из цифр («1.02.2012.5»)
const NUMERIC_DATE = /(?<![\d.])(\d{1,2})\.(\d{2})\.(\d{4})(?!\d|\.\d)/g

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

// После «напишите» — то, что голосом называют или повторяют: «имя пациента», «его имя», «ещё раз», «короче»
const SAY_NOT_WRITE = '(?:(?:его|её|ее)\\s+)?(?:имя|фамилию|номер|время|дату|название|ещё раз|еще раз|короче)(?![\\p{L}])'

/** Латиница и сокращения, которые русский голос читает по буквам или с акцентом, — как их говорят в клинике. */
const SAID: [RegExp, string][] = [
  [/\bTish\s+AI\b/gi, 'Тиш эй-ай'], [/\bTish\b/gi, 'Тиш'], [/\bWhatsApp\b/gi, 'ватсап'], [/\bTelegram\b/gi, 'телеграм'],
  [/\bExcel\b/gi, 'эксель'], [/\bCRM\b/g, 'си-эр-эм'], [/\bQR\b/g, 'кью-ар'], [/\bPDF\b/g, 'пэ-дэ-эф'], [/\bSMS\b/g, 'эс-эм-эс'],
  [/мкЗв/g, 'микрозиверт'], [/мЗв/g, 'миллизиверт'],
  [new RegExp(`${NOT_WORD_BEFORE}т\\.\\s?д\\.`, 'giu'), 'так далее'], [new RegExp(`${NOT_WORD_BEFORE}т\\.\\s?е\\.`, 'giu'), 'то есть'],
  [/(\d{4})\s*г\.\s?р\./g, '$1 года рождения'],
  [new RegExp(`${NOT_WORD_BEFORE}тел\\.`, 'giu'), 'телефон'], [new RegExp(`${NOT_WORD_BEFORE}каб\\.`, 'giu'), 'кабинет'],
  // Ответы помощника писались для переписки: «Напишите имя пациента», «Напишите ещё раз». Вслух человек так не скажет —
  // «Скажите имя пациента». Только там, где просят назвать или повторить: «напишите вопрос текстом», «или напишите словами» —
  // это совет именно писать, его не трогаем
  [new RegExp(`${NOT_WORD_BEFORE}Напишите или продиктуйте(?:\\s*\\(микрофон на клавиатуре\\))?`, 'gu'), 'Скажите'],
  [new RegExp(`${NOT_WORD_BEFORE}напишите или продиктуйте(?:\\s*\\(микрофон на клавиатуре\\))?`, 'gu'), 'скажите'],
  [new RegExp(`${NOT_WORD_BEFORE}Напишите(?=\\s+${SAY_NOT_WRITE})`, 'gu'), 'Скажите'],
  [new RegExp(`${NOT_WORD_BEFORE}напишите(?=\\s+${SAY_NOT_WRITE})`, 'gu'), 'скажите'],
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
  const clean = tidy(spokenLines(text))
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

/** Фразы подряд — одним текстом: без пробела перед знаком и без «,.» на стыке строк. */
export function tidy(lines: string[]): string {
  return lines.join(' ').replace(/\s+([.,!?;:])/g, '$1').replace(/([,;:])\./g, '.').replace(/,\s*,/g, ',').trim()
}

/** Строка ответа, как её произносит голос. */
export type SpokenLine = {
  say: string
  /** Пункт списка (строка с маркером, номером или временем приёма), а не заголовок над пунктами и не текст */
  item: boolean
}

/** Пункт списка: «• Тестова А. — 1 500 сом», «2) …», «09:00 · Консультация». */
const ITEM = /^\s*(?:[-•·▪◦]\s|\d+[.)]\s|\d{1,2}:\d{2}(?!\d))/

/**
 * Строки ответа, как их произносит голос ({@link speakable} без склейки и обрезки): каждая строка и пункт списка —
 * отдельная фраза. Нужны по отдельности, чтобы длинный ответ читать порциями (voice/spoken.ts).
 */
export function spokenLines(text: string): string[] {
  return spokenParts(text).map((line) => line.say)
}

/** То же, с пометкой, какая строка — пункт списка: остаток списка называем числом пунктов, заголовки не в счёт. */
export function spokenParts(text: string): SpokenLine[] {
  return literate(withLegend(text)
    .replace(URL_RE, ' ссылка на экране ')
    .replace(EMAIL, ' адрес на экране ')
    .replace(BARE_URL, ' ссылка на экране ')
    .replace(PHONE, ' номер на экране ')
    .replace(EMOJI, ' ')
    // «1 500 сом», «12 000», «1 250 000» (обычный, неразрывный и узкий пробел) — одно число, иначе читается «один
    // пятьсот». Склеиваем только группы по три цифры после первой, в которой их не больше трёх и которая не хвост
    // времени, даты или года: «в 11:30 500 сом», «от 11.06.2012 500 листов», «в 2026 150 приёмов» — по два числа
    .replace(/(?<!\d|\d[:.,])(\d{1,3})((?:[ \u00A0\u202F]\d{3})+)(?!\d)/g, (_m, head: string, rest: string) => head + rest.replace(/\D/g, '')))
    // «09:00» — «9:00»: с нулём впереди голос читает «ноль девять»
    .replace(/(^|[^\d:])0(\d:[0-5]\d)(?![\d:])/g, '$1$2')
    // «10:00 — Асанова А.»: тире между частями — пауза
    .replace(/\s+[—–]\s+/g, ', ')
    // «Касса → Принять оплату», «раздел → подраздел»: стрелка — пауза; скобки пометок «[…]» вслух не нужны
    .replace(/\s*→\s*/g, ', ')
    .replace(/[*_`#>|[\]]+/g, ' ')
    .replace(/[«»"]/g, '')
    .split('\n')
    .map((line) => ({
      say: line.replace(/^\s*(?:[-•·▪◦]|\d+[.)])\s+/, '').replace(/\s*·\s*/g, ', ').replace(/\s+/g, ' ').trim(),
      item: ITEM.test(line),
    }))
    .filter((line) => line.say)
    // Строка без точки в конце («Завтра не подтвердили: 1») — отдельная фраза
    .map((line) => (/[.!?…:;,]$/.test(line.say) ? line : { ...line, say: `${line.say}.` }))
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

/**
 * Первый кусок ответа для голоса сервера — не длиннее этого. Чем он короче, тем раньше первое слово: 45 знаков сервер клиник
 * готовит примерно за полсекунды, 70 — уже за секунду с лишним (владелец, 2026-12-25: «выходит ответ и через пару секунд
 * читает это»).
 */
const SERVER_FIRST_MAX = 45
/**
 * Каждый следующий кусок — не больше чем вдвое длиннее предыдущего: он готовится, пока тот звучит. Звук готовится в
 * несколько раз быстрее, чем звучит, поэтому с таким ростом запаса хватает и на занятом сервере — пауз между кусками нет.
 */
const SERVER_GROWTH = 2
/** …и не длиннее этого: после «стоп» серверу остаётся досчитать не больше одного такого куска. */
const SERVER_CHUNK_MAX = 160
/**
 * Совсем короткий кусок («Сегодня,») отзвучит раньше, чем придёт следующий, — получилась бы пауза посреди фразы. Такой
 * кусок забирает следующую часть, даже если выходит за свой предел, — но не дальше {@link SERVER_TINY_MAX} знаков.
 */
const SERVER_TINY = 20
const SERVER_TINY_MAX = 75

/** Фраза по запятым, «;» и «:». Знак остаётся в конце части — голос ведёт фразу дальше, а не «закрывает» её. */
function clauses(sentence: string): string[] {
  return sentence.split(/(?<=[,;:])\s+/).filter(Boolean)
}

/**
 * Куски для голоса сервера: звук просим и играем по частям (voice/speaker.ts). Ответ на 600 знаков целиком — это секунды
 * тишины перед первым словом, а короткое начало готово за доли секунды. Поэтому режем по фразам, длинные фразы — по
 * запятым: первый кусок — до {@link SERVER_FIRST_MAX} знаков, дальше куски растут ({@link SERVER_GROWTH}) до
 * {@link SERVER_CHUNK_MAX}. Посреди слов не режем: часть без запятых остаётся целой, какой бы длинной ни была.
 * Порядок и текст не меняются: куски через пробел — те же {@link sentences} через пробел.
 */
export function serverChunks(text: string): string[] {
  const out: string[] = []
  // До скольких знаков может вырасти кусок, который собираем сейчас
  let room = SERVER_FIRST_MAX
  /** Влезает ли часть в текущий кусок (совсем короткий кусок забирает её и сверх своего предела). */
  const fits = (last: string, part: string) => {
    const total = last.length + part.length + 1
    return total <= room || (last.length < SERVER_TINY && total <= SERVER_TINY_MAX)
  }
  /** Предел куска, который пойдёт следом за этим. */
  const after = (last: string) => Math.min(SERVER_CHUNK_MAX, Math.max(SERVER_FIRST_MAX, last.length * SERVER_GROWTH))
  const add = (part: string) => {
    const last = out[out.length - 1]
    if (last !== undefined && fits(last, part)) {
      out[out.length - 1] = `${last} ${part}`
      return
    }
    if (last !== undefined) room = after(last)
    out.push(part)
  }
  for (const sentence of sentences(text)) {
    const last = out[out.length - 1]
    // Фраза целиком: в текущий кусок или, если не влезла, в следующий. По запятым режем только ту, что целиком не
    // помещается никуда, — граница куска посреди фразы слышна
    const whole = last === undefined ? sentence.length <= room : fits(last, sentence) || (last.length >= SERVER_TINY && sentence.length <= after(last))
    if (whole) add(sentence)
    else clauses(sentence).forEach(add)
  }
  return out
}

const NAMES = VOICE_NAME_HEARD.join('|')
// После имени — знак или пробел (или конец фразы): «Альтронов пришёл» — фамилия, а не обращение. Тире — только после
// пробела или знака («Альтрон — кто следующий?»): «Альтрон-помощник» — одно слово
const WAKE = new RegExp(`^\\s*(?:(?:эй|хей|окей|ок|привет|слушай|скажи|ну|так)[,!\\s]+)?(?:${NAMES})(?:[,.!?:;…\\s]+(?:[—–-]+\\s*)?|$)`, 'i')
// Имя в конце — обращение, только если оно после запятой («Кто следующий, Альтрон?»): без запятой это может быть вопрос
// о нём самом («Кто такой Альтрон?»). Знак конца фразы остаётся
const WAKE_LAST = new RegExp(`\\s*,\\s*(?:${NAMES})(?=[.!?…]*\\s*$)`, 'i')
/** В коротком ответе («да альтрон», «спасибо альтрон» — распознавание запятых не ставит) имя в конце снимаем и без запятой. */
const NAME_LAST = new RegExp(`(?<=\\S) (?:${NAMES})$`)

/**
 * «Альтрон, кто следующий?» и «Кто следующий, Альтрон?» → «кто следующий?»: обращение — не часть вопроса. Позвали
 * дважды («Альтрон! Альтрон, да») — снимаем оба. Одно обращение без вопроса — пусто.
 */
export function stripWakeWord(text: string): string {
  let rest = text.replace(WAKE, '')
  if (rest !== text) rest = rest.replace(WAKE, '')
  return rest.replace(WAKE_LAST, '').trim()
}

function plain(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** Короткий ответ («да», «стоп», «второй») без обращения — ни в начале, ни в конце. */
function reply(text: string): string {
  return plain(stripWakeWord(text)).replace(NAME_LAST, '')
}

const YES = new Set(['да', 'да да', 'ага', 'угу', 'подтверждаю', 'да подтверждаю', 'верно', 'все верно', 'да верно', 'правильно', 'да правильно',
  'все правильно', 'давай', 'да давай', 'хорошо', 'да хорошо', 'конечно', 'да конечно', 'согласен', 'согласна', 'ок', 'окей',
  'подтверди', 'подтверждай', 'да подтверди', 'да пожалуйста', 'сохрани', 'да сохрани', 'ооба',
  'все так', 'да все так', 'ну все так'])
/**
 * «Запиши», «записать» — согласие только с записью. На «Перенести запись?», «Отменить запись?» и отметках это не «да»
 * (сервер их там тоже так не понимает): раньше словом «запиши» отменялась запись. Что открыто, видно по тексту карточки.
 */
const BOOK = new Set(['запиши', 'записать', 'записывай', 'записываем', 'да запиши', 'да записать', 'да записывай', 'все верно записывай'])
const BOOK_CARD = /(?:^|\n)📅 Записать\?(?:\n|$)/u
const NO = new Set(['нет', 'нет нет', 'не надо', 'нет не надо', 'не нужно', 'нет не нужно', 'отмена', 'отмени', 'отменить', 'отменяй',
  'передумал', 'передумала', 'неа', 'не стоит'])
/** На «Отменить запись?» эти слова — согласие, а не отказ: решает сервер, он знает, какая карточка открыта. */
const CANCEL = new Set(['отмена', 'отмени', 'отменить', 'отменяй'])
const STOP = new Set(['стоп', 'хватит', 'спасибо', 'спасибо все', 'все спасибо', 'все', 'на этом все', 'пока', 'отбой', 'закончили', 'закончим',
  'достаточно', 'выключись', 'замолчи', 'тихо', 'до свидания', 'больше ничего', 'ничего', 'нет спасибо', 'спасибо пока', 'спасибо хватит',
  // Услышано массовой проверкой (voice/mass.test.ts): так прощаются не реже, чем просто «спасибо»
  'спасибо большое', 'большое спасибо', 'все хватит', 'все пока', 'все достаточно', 'хватит спасибо', 'спасибо до свидания', 'понял спасибо',
  'поняла спасибо', 'рахмат'])

/**
 * Ответ на «Подтвердить?»: только короткая точная фраза целиком («да», «подтверждаю», «нет», «отмена») — запись,
 * перенос и отмену нельзя подтвердить случайным словом из длинной фразы. Всё остальное — null: решает сервер. «Не так» и
 * «неправильно» — тоже ему: карточку не закрываем, а спрашиваем, что поменять.
 *
 * @param card текст карточки, на которую отвечают
 */
export function yesNo(text: string, card = ''): 'yes' | 'no' | null {
  // «Да, спасибо», «нет, спасибо» — тот же ответ с вежливым хвостом; одно «спасибо» — прощание (isStopPhrase)
  const t = reply(text).replace(/(?<=\S) спасибо$/, '')
  if (CANCEL.has(t) && /отменить/i.test(card)) return null
  if (BOOK.has(t)) return BOOK_CARD.test(card) ? 'yes' : null
  if (YES.has(t)) return 'yes'
  if (NO.has(t)) return 'no'
  return null
}

/** «Стоп», «хватит», «спасибо» — закончить разговор. Тоже только фраза целиком. */
export function isStopPhrase(text: string): boolean {
  return STOP.has(reply(text))
}

const ORDINALS: string[][] = [
  ['первый', 'первая', 'первое', 'первого', 'первую', 'первым', 'один', '1'],
  ['второй', 'вторая', 'второе', 'второго', 'вторую', 'вторым', 'два', '2'],
  ['третий', 'третья', 'третье', 'третьего', 'третью', 'третьим', 'три', '3'],
  ['четвертый', 'четвертая', 'четвертое', 'четвертого', 'четвертую', 'четвертым', 'четыре', '4'],
  ['пятый', 'пятая', 'пятое', 'пятого', 'пятую', 'пятым', 'пять', '5'],
]
/** Сколько первых форм в строке {@link ORDINALS} — порядковые («второй»); дальше — «два» и «2»: у времени это час. */
const ORDINAL_WORDS = 6
const NUMBERED = /(^|\s)(номер|вариант)(\s|$)/
/** «16:00», «9.30» — одним словом «16ч00»: время сравниваем целиком, а не по цифрам («16» есть и в «ср 16 дек»). */
const CLOCK = /(?<!\d)(\d{1,2})[:.](\d{2})(?!\d)/g
const HAS_CLOCK = /(?<!\d)\d{1,2}:\d{2}(?!\d)/
const clockWords = (text: string) => text.replace(CLOCK, (_m, h: string, m: string) => ` ${h.padStart(2, '0')}ч${m} `)
/** Слова вокруг выбора: «пусть будет второй вариант», «давай на 15:00». */
const CHOICE_FILLERS = new Set(['вариант', 'номер', 'пусть', 'будет', 'давай', 'выбираю', 'выбери', 'это', 'этот', 'эта', 'на', 'в', 'к', 'у', 'по', 'да',
  'ну', 'тогда', 'пожалуйста', 'врач', 'врача', 'врачу', 'доктор', 'доктора', 'доктору', 'пациент', 'пациента'])
/** Способ оплаты вслух называют не так, как он написан на кнопке: «налом», «наличкой» — «Наличные», «карточкой» — «Карта». */
const SAID_AS: Record<string, string> = {
  нал: 'наличные', налом: 'наличные', наличка: 'наличные', наличкой: 'наличные', наличку: 'наличные', кэш: 'наличные', кэшем: 'наличные',
  карточка: 'карта', карточкой: 'карта', карточку: 'карта', мбанк: 'перевод', мбанком: 'перевод',
}
/** «Оплата 1 500 сом, наличные»: сумма в подписи — не название кнопки. Сказали «500» или «1 500» — это новая сумма, а не нажатие. */
const AMOUNT = /\d[\d \u00A0\u202F]*\s*сом(?![\p{L}\p{N}])/giu

/** Одно ли это слово: «Асанова» и «Асанов», «наличными» и «Наличные» — разные окончания одного слова. */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  // Числа и время — только точно: «09:00» и «09:05» — разные кнопки
  if (/\d/.test(a) || /\d/.test(b)) return false
  const short = Math.min(a.length, b.length)
  if (short < 4) return false
  let common = 0
  while (common < short && a[common] === b[common]) common++
  // Разным у слов может быть только окончание — до трёх букв («-ой», «-ым», «-ого»). Без этого «Маматов» находил
  // кнопку «Маматкулов», а «Касымов» — «Касымбеков»: начало общее, а люди разные
  return common >= Math.max(4, short - 2) && Math.max(a.length, b.length) - common <= 3
}

/**
 * Какой вариант назвали голосом: номер («второй», «вариант 2») или название — все сказанные слова есть в подписи ровно
 * одной кнопки («Асанов», «15:00», «наличными»). Не подошло ни к одной или к нескольким — −1: это новый вопрос.
 * Выбирать так можно только внутри карточки (роль кнопки `choice`): до «Да» она ничего не меняет.
 */
export function pickChoice(heard: string, labels: string[]): number {
  const words = reply(clockWords(heard)).split(' ').filter((w) => w && !CHOICE_FILLERS.has(w)).map((w) => SAID_AS[w] ?? w)
  if (words.length === 0) return -1
  // Кнопки со временем («завтра 15:30»): число без минут («в 16», «в три») — это время, а не номер варианта и не
  // число из подписи («ср 16 дек 17:30»). Его разберёт сервер: «в 16» — 16:00 того же дня, даже если такой кнопки нет.
  // Сказали «номер 2», «вариант три» — это всё-таки номер
  const timed = labels.length > 0 && labels.every((l) => HAS_CLOCK.test(l)) && !NUMBERED.test(plain(heard))
  if (timed && words.some((w) => /^\d+$/.test(w))) return -1
  if (words.length === 1) {
    const n = ORDINALS.findIndex((forms) => (timed ? forms.slice(0, ORDINAL_WORDS) : forms).includes(words[0]!))
    if (n >= 0) return n < labels.length ? n : -1
  }
  const hits = labels
    .map((label, i) => ({ i, tokens: plain(clockWords(label.replace(EMOJI, ' ').replace(AMOUNT, ' '))).split(' ').filter(Boolean) }))
    .filter(({ tokens }) => words.every((w) => tokens.some((t) => sameWord(w, t))))
  return hits.length === 1 ? hits[0]!.i : -1
}

const NTH = ['первый', 'второй', 'третий', 'четвёртый', 'пятый']

/** Сколько кнопок со временем называем вслух: больше — уже не запомнить, «на экране». */
const TIMES_ALOUD = 8
const CLOCK_LAST = /^(.*?)[\s,·]*(\d{1,2}:\d{2})\s*$/

/** «Утром · 10:30», «Завтра днём · 14:00», «Дастан Т. · днём 14:00» — часть дня, а час уже выбрал помощник. */
const PART_LABEL = /^(?:(.*?)\s+·\s+)?(.*?(?:утром|дн[её]м|вечером))[\s·]+\d{1,2}:\d{2}$/iu

/**
 * Кнопки «утром, днём, вечером»: варианты и часы свободны уже названы в самом ответе («На какое время завтра — утром, днём
 * или вечером?»), второй раз не читаем (владелец 2026-12-26: «говорит 9:00 9:30 10:00 … давай это сократим»). null — кнопки не такие.
 *
 * @returns короткий вопрос — им переспрашиваем, если ответ не расслышали: «Утром, днём или вечером?»
 */
function partsAgain(labels: string[]): string | null {
  const parts = labels.map((label) => PART_LABEL.exec(label.replace(EMOJI, ' ').trim()))
  if (parts.length === 0 || parts.some((m) => !m)) return null
  if (parts.some((m) => m![1])) return 'Назовите врача и время.'
  const said = parts.map((m, i) => (i === 0 ? m![2]! : m![2]!.toLowerCase()))
  return `${said.length > 1 ? `${said.slice(0, -1).join(', ')} или ${said[said.length - 1]}` : said[0]}?`
}

/**
 * Кнопки со временем («завтра 15:30», «пт 25 дек 09:00») — называем само время по дням: «Завтра: 14:30, 15:30 и 16:00.
 * Назовите время.» Раньше при шести кнопках звучало только «варианты на экране» — в разговоре голосом выбрать было не
 * из чего (владелец 2026-12-23). Не время или кнопок слишком много — null.
 */
function timesPhrase(labels: string[]): string | null {
  if (labels.length === 0 || labels.length > TIMES_ALOUD) return null
  const days: { day: string; times: string[] }[] = []
  for (const label of labels) {
    const m = CLOCK_LAST.exec(label.replace(EMOJI, ' ').trim())
    if (!m) return null
    const day = m[1]!.trim()
    const last = days[days.length - 1]
    if (last && last.day === day) last.times.push(m[2]!)
    else days.push({ day, times: [m[2]!] })
  }
  const list = (times: string[]) => (times.length > 1 ? `${times.slice(0, -1).join(', ')} и ${times[times.length - 1]}` : times[0]!)
  const said = days.map((d) => (d.day ? `${d.day}: ${list(d.times)}` : list(d.times))).join('; ')
  return `${said[0]!.toUpperCase()}${said.slice(1)}. ${days.length > 1 ? 'Назовите день и время.' : 'Назовите время.'}`
}

/**
 * Варианты карточки вслух: части дня — уже в самом ответе ({@link partsAgain}); время — по дням ({@link timesPhrase});
 * остальное до четырёх — перечисляем («первый — …; второй — …»), больше — «на экране».
 *
 * @param again ответ уже звучал, переспрашиваем только выбор
 */
export function choicesPhrase(labels: string[], again = false): string {
  const parts = partsAgain(labels)
  if (parts) return again ? parts : ''
  const times = timesPhrase(labels)
  if (times) return times
  const names = labels.map((l) => speakable(l).replace(/[.!?]+$/, '')).filter(Boolean)
  if (names.length === 0) return ''
  if (names.length > 4) return 'Варианты — на экране: назовите нужный или нажмите.'
  return `Варианты: ${names.map((n, i) => `${NTH[i]} — ${n}`).join('; ')}. Назовите вариант.`
}
