import { addDays } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import type { StockItem } from './labStockTexts'

/**
 * Как говорят в лаборатории: имена, числа, дни и суммы из ровного текста (plain). Ответов и действий здесь нет — словами
 * пользуются и вопросы (labAsk), и дела (labAskDo).
 */

/** Ровный текст: маленькие буквы, без «ё» и знаков, пробелы по краям — чтобы слово искать как « слово ». */
export const plain = (s: string) => ` ${s.toLowerCase().replaceAll('ё', 'е').replace(/[«»"“”?!;:()]/g, ' ').replace(/[.,](?!\d)/g, ' ').replace(/ [—–-] (?=\D)/g, ' ').replace(/([^\d ]) [—–-] /g, '$1 ').replace(/\s+/g, ' ').trim()} `

/** Слова, по которым клинику не узнать: они есть почти в каждом названии. */
const COMMON = /^(стоматолог|клиник|доктор|дент|лаборатор|центр|кабинет|врач)/
/** Слово из названия прозвучало: «Улыбки» — «Улыбка», «циркон» и «металл» — «циркониевая» и «металлокерамическая», «металлокерамиканын» — она же. */
export const heard = (said: readonly string[], w: string) => said.some((s) => s.startsWith(stem(w)) && s.length <= w.length + 3 || w.length > 8 && s.length > 5 && (w.startsWith(stem(s)) || s.length > 8 && s.startsWith(w.slice(0, 9))))
export const words = (s: string) => plain(s).trim().split(/[\s-]+/).filter(Boolean)
/** Начало слова без окончания: «Улыбка» — «для Улыбки», «Азамат» — «у Азамата». */
export const stem = (w: string) => w.slice(0, Math.max(3, w.length - (w.length > 5 ? 2 : 1)))

const ASKING = /^(работ[а-я]{0,3}|готов[а-я]{0,2}|сдать|сдаем|сегодня|завтра|просроч[а-я]+|должен|должны|должна|стоит|цена|заказ[а-я]{0,2})$/

/** Кого назвали: в тексте есть слова из названия. Подошло несколько — все, у кого совпало больше: выбирает человек. */
export function namedAll<T>(text: string, list: readonly T[], name: (x: T) => string): T[] {
  // «Что в работе» — вопрос, а не клиника «Работ…»: такие слова именем не считаем
  const said = words(text).filter((w) => !ASKING.test(w))
  const scored = list.map((item) => {
    const own = words(name(item)).filter((w) => w.length > 2 && !COMMON.test(w))
    return { item, score: own.filter((w) => heard(said, w)).reduce((n, w) => n + w.length, 0) }
  })
  const best = Math.max(0, ...scored.map((x) => x.score))
  return best ? scored.filter((x) => x.score === best).map((x) => x.item) : []
}
export const named = <T>(text: string, list: readonly T[], name: (x: T) => string): T | undefined => namedAll(text, list, name)[0]

/** Оставить тех, у кого меньше несказанных слов: «Улыбка» — это «Улыбка», а не «Улыбка Плюс». */
function nearest<T>(found: T[], own: (x: T) => string[], isSaid: (w: string) => boolean): T[] {
  const extra = (x: T) => own(x).filter((w) => !isSaid(w)).length
  const least = Math.min(...found.map(extra))
  return found.filter((x) => extra(x) === least)
}
/** Кого назвали, точно. Осталось несколько — надо спросить, кого. */
export function closest<T>(text: string, list: readonly T[], name: (x: T) => string): T[] {
  const said = words(text)
  return nearest(namedAll(text, list, name), (x) => words(name(x)).filter((w) => w.length > 2 && !COMMON.test(w)), (w) => heard(said, w))
}

/** Материалы из вопроса: общее начало слова — от четырёх букв («циркония» — «Диск циркониевый», но «виниров» — не «Винт»). */
export function stockIn(text: string, stock: readonly StockItem[]): StockItem[] {
  // «а2» русской буквой — тот же цвет, что «A2»
  const size = (w: string) => w.replace(/[авсдм]/g, (c) => ({ а: 'a', в: 'b', с: 'c', д: 'd', м: 'm' })[c]!)
  const said = words(text)
  const scored = stock.map((item) => ({ item, score: words(item.name).reduce((n, w) => {
    if (/\d/.test(w)) return n + (said.some((s) => size(s) === size(w)) ? 2 : 0)
    if (w.length < 4) return n
    return n + (said.some((s) => {
      let same = 0
      while (same < w.length && w[same] === s[same]) same++
      return same >= Math.max(4, Math.min(w.length, s.length) - 3) && s.length <= w.length + 3
    }) ? 4 : 0)
  }, 0) })).filter((x) => x.score >= 4)
  const best = Math.max(0, ...scored.map((x) => x.score))
  return scored.filter((x) => x.score === best).map((x) => x.item)
}
/** Одна позиция склада, если назвали её точно: «гипс» — «Гипс», а не «Гипс супер». */
export function stockPick(text: string, stock: readonly StockItem[]): StockItem[] {
  const said = words(text)
  return nearest(stockIn(text, stock), (i) => words(i.name), (w) => said.some((s) => s.startsWith(w.length > 3 ? stem(w) : w)))
}
export const itemText = (i: StockItem) => `${i.name} — ${i.qty} ${i.unit}`

/** Обычные работы, если в прайсе такой нет. */
export const KINDS: readonly [RegExp, string][] = [[/ корон(?:к|ок )/, 'Коронка'], [/ мост/, 'Мост'], [/ винир/, 'Винир'], [/ вклад(?:к|ок )/, 'Вкладка'], [/ бюгел/, 'Бюгельный протез'], [/ протез/, 'Протез'], [/ кап[ауыеп ]/, 'Капа'], [/ ретейнер/, 'Ретейнер'], [/ абатмент/, 'Абатмент']]
export const kindIn = (text: string) => KINDS.find(([re]) => re.test(text))

/* Числа словами: голос слышит «три тысячи», а в сумму и срок нужны цифры */

const ONES: Record<string, number> = {
  один: 1, одна: 1, одну: 1, одного: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3, четыре: 4, четырех: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12,
  тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
}
const TENS: Record<string, number> = { двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90 }
const HUNDREDS: Record<string, number> = { сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900 }
const KY_ONES: Record<string, number> = { эки: 2, үч: 3, төрт: 4, беш: 5, алты: 6, жети: 7, сегиз: 8, тогуз: 9 }
const KY_TENS: Record<string, number> = { он: 10, жыйырма: 20, отуз: 30, кырк: 40, элүү: 50, алтымыш: 60, жетимиш: 70, сексен: 80, токсон: 90 }
/** «Пятый», «пятого», «бешинчи»: порядковое — только рядом с заказом, зубом, месяцем или у дня, иначе «второй раз» стал бы двойкой. */
const ORDINALS: readonly [RegExp, number][] = [['перв', 1], ['втор', 2], ['трет', 3], ['четверт', 4], ['пят', 5], ['шест', 6], ['седьм', 7], ['восьм', 8], ['девят', 9], ['десят', 10], ['одиннадцат', 11], ['двенадцат', 12], ['тринадцат', 13],
  ['четырнадцат', 14], ['пятнадцат', 15], ['шестнадцат', 16], ['семнадцат', 17], ['восемнадцат', 18], ['девятнадцат', 19], ['двадцат', 20], ['тридцат', 30], ['сороков', 40]]
  .map(([w, n]) => [new RegExp(`^${w}(ый|ой|ий|ого|ому|ым|ом|ое|ая|ую|ья|ье|ью|ьего|ьему)$`), n as number])
const KY_ORDINALS: Record<string, number> = { биринчи: 1, экинчи: 2, үчүнчү: 3, төртүнчү: 4, бешинчи: 5, алтынчы: 6, жетинчи: 7, сегизинчи: 8, тогузунчу: 9, онунчу: 10 }
const ordinal = (w: string) => ORDINALS.find(([re]) => re.test(w))?.[1] ?? KY_ORDINALS[w.replace(/(нч[иыуү])[а-яөүң]{2,3}$/, '$1')]
/** «Второй», «вторую», «последний» — который из предложенных. Последний — это -1. */
export function nth(text: string): number | undefined {
  const w = /^ (?:(?:вот|тот|та|ту) )?([а-яөүң]+) $/.exec(text)?.[1]
  return !w ? undefined : /^(?:последн|акыркы)/.test(w) ? -1 : ordinal(w)
}
/** Сколько строк показывает окно: «последний» — последний из показанных. */
export const SHOWN = 6

/**
 * «Первый перенеси на завтра», «возьму вторую» сразу после списка — о том, что показано: место меняем на номер. Дальше третьего
 * места не считаем: «пятый» — это уже заказ № 5. «Первый раз», «второе января» — не о списке.
 */
export function fromList(text: string, shown: readonly { number: number }[], word: string): string {
  // «Первый перенеси на завтра к 15:00»: час и день — не номер заказа
  if (!shown.length || /\d/.test(text.replace(TIMES, ' '))) return text
  return text.replace(/ ([а-яөүң]+)(?= (\S+)?)/g, (all, w: string, next: string | undefined) => {
    const n = /^(?:последн(?:ий|юю|яя|ее|его|ему)|акыркысы?н?)$/.test(w) ? shown.length : (ordinal(w) ?? 0)
    const at = n > 0 && (n <= 3 || n === shown.length) && !MONTH.test(next ?? '') && !/^(?:раз|числ|врем|квартал|сорт|класс|челюст|зуб|ай|жолу)/.test(next ?? '') ? shown[n - 1] : undefined
    return at ? ` ${word} ${at.number}` : all
  })
}
const TIMES = / (?:(?:к|до|в|саат|с) )?\d{1,2}(?:[:. ]\d{2}(?= )| (?:час|утра|дня|вечера|числ|дн[яейи]|недел|күн|жума|янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)\S*|-го)/g
const MONTH = /^(янв|фев|мар(та|т)$|апр|ма[йя]$|июн|июл|авг|сен|окт|ноя|дек)/
const COUNTED = /^(заказ|наряд|зуб|тиш)/
/** Что бывает с заказом: «пятый готов», «начали седьмой», «срок шестого». */
const DOING = /^(возьм|беру|алам$|готов|отда|отвез|отправ|достав|нача|начин|прим|прин|срок|переда|перенес|сдвин|отлож|продл|дела|сдела|додел|законч|сда|забра|забер|передел|верн|даяр|бүт|башта|тапшыр|берил)/
const MASCULINE = /(ый|ой|ий|ого|ому|ым|ом|нч[иыуү][а-яөүң]{0,3})$/
const AND = /^(и|да|жана|менен)$/

/** «Пять тысяч пятьсот» → «5500», «тридцать шесть тридцать семь» → «36 37», «к пятнадцатому» → «к 15-го». Остальные слова — как были. */
export function digits(text: string, lang: LinkLang): string {
  const out: string[] = []
  const all = text.trim().split(' ')
  // Собираем число по словам: thousands — уже сказанные тысячи, group — до тысячи, last — разряд прошлого слова
  let thousands = 0
  let group = 0
  let last = 0
  const flush = (after = '') => {
    if (last) out.push(`${thousands + group}${after}`)
    thousands = group = last = 0
  }
  /** Следующий разряд меньше прошлого — то же число, иначе началось новое. */
  const add = (n: number, size: number) => {
    if (last && last <= size) flush()
    group += n
    last = size
  }
  // «Он» по-русски — местоимение: десять это, только если рядом кыргызское число
  const kyNumber = (w: string | undefined) => w != null && (w in KY_ONES || /^(миң|жүз|бир)$/.test(w))
  all.forEach((w, i) => {
    const next = all[i + 1] ?? ''
    const before = all[i - 1] ?? ''
    const one = KY_ONES[w] ?? (w === 'бир' && (/^(миң|жүз)$/.test(next) || last === 10) ? 1 : undefined) ?? ONES[w]
    const ten = w === 'он' ? (lang === 'ky' || kyNumber(next) ? 10 : undefined) : KY_TENS[w] ?? TENS[w]
    if (one !== undefined) {
      if (one >= 10 && last === 10) flush()
      return add(one, 1)
    }
    if (ten !== undefined) return add(ten, 10)
    if (HUNDREDS[w] !== undefined) return add(HUNDREDS[w], 100)
    if (w === 'жүз') {
      if (last !== 1 || group > 9) return add(100, 100)
      group *= 100
      last = 100
      return
    }
    if (last && last < 1000 && !thousands && /^(тысяч[а-я]*|тыщ[а-я]*|миң)$/.test(w)) {
      thousands = group * 1000
      group = 0
      last = 1000
      return
    }
    // «Тысяча пятьсот» — без «одна»
    if ((w === 'тысяча' || w === 'тысячу') && !/^\d/.test(before)) {
      flush()
      thousands = 1000
      last = 1000
      return
    }
    const place = ordinal(w)
    if (place) {
      const tens = last === 10
      const prev = all[i - (tens ? 2 : 1)] ?? ''
      const back = i - (tens ? 2 : 1)
      // «Пятый и шестой готовы», «где пятый»: рядом дело с заказом, второй такой же номер или конец фразы
      const second = all[i + 2] ?? ''
      const paired = (AND.test(next) && (ordinal(second) || (TENS[second] ?? KY_TENS[second]) && ordinal(all[i + 3] ?? ''))) || (AND.test(prev) && ordinal(all[back - 1] ?? ''))
      const counted = COUNTED.test(next) || COUNTED.test(prev)
      const alone = !counted && (last >= 100 || tens || place > 3) && MASCULINE.test(w) && (!!paired || !next || DOING.test(next) || DOING.test(prev) || /нч[иыуү]н[иыуү]$/.test(w))
      const near = counted || alone
      // «Пятое ноября», «перенеси на пятнадцатое», «к двадцатому»
      const date = MONTH.test(next) || (/(ое|ому|ого|ье|ьему|ьего)$/.test(w) && /^(к|на|до|с)$/.test(all[i - (tens ? 2 : 1)] ?? '')) || (/ого$/.test(w) && /^сда(?:ть|ем|вать|ча|дим)$/.test(prev))
      if (near || date) {
        // Говорят о заказе, но слова «заказ» нет: добавляем его — «где пятый» → «где заказ 5»
        if (alone && !date && !(paired && AND.test(prev))) { const n = thousands + group; thousands = group = last = 0; out.push('заказ'); if (n) add(n, tens ? 10 : 100) }
        add(place, place >= 20 ? 10 : 1)
        // «Двадцать первое» скажут двумя словами, а «двадцатое» — уже весь день
        return flush(date && !MONTH.test(next) ? '-го' : '')
      }
    }
    flush()
    out.push(w)
  })
  flush()
  return ` ${out.join(' ')} `.replace(/ (?:полторы|полтора) (?:тысяч[а-я]*|тыщ[а-я]*|миң) /g, ' 1500 ').replace(/ (?:полтысячи|пол тысячи|жарым миң) /g, ' 500 ')
    .replace(/ (\d{1,3}) с половиной (?:тысяч[а-я]*|тыщ[а-я]*) /g, (_, n: string) => ` ${Number(n) * 1000 + 500} `)
}

/** Сумма из фразы: «5000», «5 000», «5 тысяч», «5 тыс 200», «5к», «300 сом». Другие мелкие числа — не деньги. */
export function sumIn(text: string): number | undefined {
  const k = / (\d{1,3})(?:[.,](\d))?(?: ?(?:тысяч[а-я]*|тыщ[а-я]*|тыс|миң)|к)(?: (\d{3}))? /.exec(text)
  if (k) return Number(k[1]) * 1000 + Number(k[2] ?? 0) * 100 + Number(k[3] ?? 0)
  const small = / (\d{1,3}) ?сом[а-я]* /.exec(text)
  const n = / (\d{1,3}(?:[ .]\d{3})+|\d{3,7}) /.exec(text)
  return n ? Number(n[1]!.replace(/[ .]/g, '')) : small ? Number(small[1]) : undefined
}
/** Фраза без суммы: «расход 3000 на гипс» → «расход на гипс». */
export const withoutSum = (text: string) => text.replace(/ (\d{1,3})(?:[.,]\d)?(?: ?(?:тысяч[а-я]*|тыщ[а-я]*|тыс|миң)|к)(?: \d{3})?(?: сом[а-я]*)? /, ' ').replace(/ (?:\d{1,3}(?:[ .]\d{3})+|\d{3,7}|\d{1,3}(?= ?сом))(?: ?сом[а-я]*)? /, ' ').replace(/ сом[а-я]* /, ' ')

const WEEKDAYS: readonly RegExp[] = [/ (в |к |до |на )?(воскресень[а-я]*|жекшемби[а-я]*) /, / (в |к |до |на )?(понедельник[а-я]*|дүйшөмбү[а-яө]*) /, / (во |в |ко |до |на )?(вторник[а-я]*|шейшемби[а-я]*) /, / (в |к |до |на )?(сред[ауые]|шаршемби[а-я]*) /,
  / (в |к |до |на )?(четверг[а-я]*|бейшемби[а-я]*) /, / (в |к |до |на )?(пятниц[а-я]*|жумага|жума күнү) /, / (в |к |до |на )?(суббот[а-я]*|ишемби[а-я]*) /]
const MONTHS: readonly RegExp[] = [/янв/, /фев/, /мар/, /апр/, /ма[йя]/, /июн/, /июл/, /авг/, /сен/, /окт/, /ноя/, /дек/]
/** Такой день бывает? 31 февраля — нет. */
const real = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDate() === Number(day.slice(8)) ? day : undefined
const of = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

const AFTER: Record<string, number> = { один: 1, два: 2, три: 3, четыре: 4, пять: 5, бир: 1 }

/** День из фразы и фраза без него: «к 5 января» не должно стать пятым зубом. */
export function askedDay(text: string, today: string): { day?: string; rest: string } {
  const cut = (m: RegExpExecArray, day: string) => ({ day, rest: text.replace(m[0], ' ') })
  let m = / (к |на |до )?(послезавтра|бүрсүгүнү[а-я]*) /.exec(text)
  if (m) return cut(m, addDays(today, 2))
  m = / (к |на |до )?(завтра|завтрашн[а-я]*|эртең[а-я]*) /.exec(text)
  if (m) return cut(m, addDays(today, 1))
  m = / (к |на |до )?(сегодня|сегодняшн[а-я]*|бүгүн[а-яү]*) /.exec(text)
  if (m) return cut(m, today)
  m = / (позавчера|мурдагы күнү) /.exec(text)
  if (m) return cut(m, addDays(today, -2))
  m = / (вчера|вчерашн[а-я]*|кечээ[а-я]*) /.exec(text)
  if (m) return cut(m, addDays(today, -1))
  m = / через (\d{1,2}|один|два|три|четыре|пять)? ?(недел[а-я]*|дн[а-я]*|день) /.exec(text) ?? / (\d{1,2}|бир)? ?(жумадан|күндөн) кийин /.exec(text)
  if (m) return cut(m, addDays(today, (AFTER[m[1] ?? 'один'] ?? Number(m[1])) * (/недел|жума/.test(m[2]!) ? 7 : 1)))
  const year = Number(today.slice(0, 4))
  // Прошедший месяц — уже следующий год: «к 5 января» в ноябре
  const soon = (month: number, day: number) => {
    const at = real(of(year, month, day))
    return at && at < addDays(today, -60) ? of(year + 1, month, day) : at
  }
  m = / (к |на |до )?(\d{1,2})(?:-?го|-?му)?[ -](янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)[а-я]* /.exec(text)
  if (m) {
    const day = soon(MONTHS.findIndex((x) => x.test(m![3]!)) + 1, Number(m[2]))
    if (day) return cut(m, day)
  }
  // «15.01», «к 5.1», «15.01.2027»; «цвет 3.5» датой не считаем: у месяца без нуля должен быть предлог
  m = / (?:к |на |до )(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))? /.exec(text) ?? / (\d{1,2})[./](0[1-9]|1[0-2])(?:[./](\d{2}|\d{4}))? /.exec(text)
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    const day = m[3] ? real(of(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]), Number(m[1]))) : soon(Number(m[2]), Number(m[1]))
    if (day) return cut(m, day)
  }
  // «к 15-му», «15 числа» — ближайшее такое число
  m = / (к |на |до )?(\d{1,2})(?:-?го|-?му) (?:числ[а-я]* )?/.exec(text) ?? / (к |на |до )?(\d{1,2}) числ[а-я]* /.exec(text)
  if (m) {
    const day = nextDate(Number(m[2]), today)
    if (day) return cut(m, day)
  }
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  for (const [i, re] of WEEKDAYS.entries()) {
    m = re.exec(text)
    if (!m) continue
    // «В следующую пятницу» — на следующей неделе, а не ближайшую
    const next = / (следующ[а-я]*|кийинки) $/.test(text.slice(0, m.index + 1))
    const day = next ? addDays(today, (i + 6) % 7 - (weekday + 6) % 7 + 7) : addDays(today, (i - weekday + 7) % 7)
    return { day, rest: text.replace(m[0], ' ').replace(/ (на |в |к )?(следующ[а-я]*|кийинки) /, ' ') }
  }
  return { rest: text }
}

/** «К концу недели» — пятница, «в конце месяца» — последний его день, «через месяц»: сроку нужен один день, и перед «да» его видно. */
export function endDate(text: string, today: string): { day?: string; rest: string } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const lastOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  const rules: [RegExp, () => string][] = [
    [/ (?:к |до |в |на )?кон(?:цу|ца|це|ец) (?:этой |текущей )?недели | (?:бул )?жуманын (?:аягын|акырын)[а-я]*(?: чейин)? /, () => addDays(today, (5 - weekday + 7) % 7)],
    [/ (?:к |до |в |на )?кон(?:цу|ца|це|ец) (?:этого |текущего )?месяца | (?:бул )?айдын (?:аягын|акырын)[а-я]*(?: чейин)? /, () => lastOf(y, m)],
    [/ через (?:1 |один )?месяц | (?:бир |1 )?айдан кийин /, () => real(m === 12 ? of(y + 1, 1, d) : of(y, m + 1, d)) ?? lastOf(y, m + 1)],
  ]
  for (const [re, day] of rules) {
    const found = re.exec(text)
    if (found) return { day: day(), rest: text.replace(found[0], ' ') }
  }
  return { rest: text }
}

/** Ближайшее такое число: 15-е — этого месяца, а прошло — следующего. */
export function nextDate(day: number, today: string): string | undefined {
  if (day < 1 || day > 31) return undefined
  const [y, m] = today.split('-').map(Number) as [number, number]
  const now = real(of(y, m, day))
  return now && now >= today ? now : real(m === 12 ? of(y + 1, 1, day) : of(y, m + 1, day))
}
