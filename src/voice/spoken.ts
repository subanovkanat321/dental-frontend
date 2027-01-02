import { ZONE } from '../lib/time'
import { HUSH_WORDS } from './echo'
import { sentences, SPEECH_MAX_CHARS, speechChunks, spokenParts, tidy, type SpokenLine } from './speechText'

/**
 * Разговорная речь «Альтрона» (владелец, 2026-12-25: «пусть будет работать как живой человек»). Что человек делает в
 * разговоре, а робот — нет:
 * - **говорит коротко.** Список из двенадцати приёмов живой человек не читает подряд сорок секунд: называет главное и
 *   спрашивает «Читать дальше?». Длинный ответ звучит порциями ({@link portions}, {@link take}); «да», «дальше» —
 *   следующая порция, новый вопрос — и остаток забыт;
 * - **понимает слова разговора**, а не только вопросы: «повтори», «подожди», «громче», «помедленнее» ({@link command}) —
 *   исполняет само приложение, без сервера и без ИИ;
 * - **не молчит и не говорит одно и то же**: здоровается по времени суток ({@link greeting}), пока ответ готовится
 *   дольше секунды — «Секунду» ({@link filler}), прощается так, как попрощались с ним ({@link farewell}).
 */

/** Ответ короче этого читаем целиком: делить нечего. */
export const SAY_ALL_CHARS = 280
/** Порция длинного ответа — не длиннее этого: примерно пятнадцать секунд речи. */
export const PORTION_CHARS = 230
/** …и не больше стольких фраз (пунктов списка): больше на слух не запомнить. */
export const PORTION_ITEMS = 4
/** Один короткий остаток не оставляем на потом: «И ещё 1. Читать дальше?» звучит глупо. */
const LONE_TAIL_CHARS = 120

export const MORE_QUESTION = 'Читать дальше?'

/** Пунктов в ответе, начиная с которых это список: остаток называем числом — «И ещё 7». */
const LIST_ITEMS = 3

/** Ответ, разложенный на фразы: что ещё не прозвучало. */
export type Portions = {
  /** Фразы по порядку: строки списка (пункты и заголовки над ними) или предложения текста */
  units: SpokenLine[]
  /** Это список: остаток называем числом пунктов */
  list: boolean
}

/** Что сказать сейчас и что останется. */
export type Portion = {
  say: string
  /** Остаток — на «да» или «дальше»; null — ответ прозвучал целиком */
  rest: Portions | null
}

/**
 * Ответ помощника → фразы для чтения порциями (уже без эмодзи и разметки — voice/speechText.ts).
 *
 * @param max сколько знаков сервер озвучивает за раз: фразу длиннее делим
 */
export function portions(text: string, max = SPEECH_MAX_CHARS): Portions {
  const lines = spokenParts(text)
  // Список — когда в ответе есть пункты (расписание, должники, остатки); несколько абзацев текста — не список
  const list = lines.filter((line) => line.item).length >= LIST_ITEMS
  const room = Math.max(40, Math.min(PORTION_CHARS, max - MORE_QUESTION.length - 1))
  const units = (list ? lines : lines.flatMap((line) => sentences(line.say).map((say) => ({ say, item: false }))))
    // Фраза длиннее порции (редкость: абзац без точек) — по словам; пунктом считается один раз
    .flatMap((unit) => (unit.say.length > room ? speechChunks(unit.say, room).map((say, i) => ({ say, item: unit.item && i === 0 })) : [unit]))
  return { units, list }
}

const said = (units: SpokenLine[]) => tidy(units.map((unit) => unit.say))

/**
 * Очередная порция: первые фразы — сколько помещается; остаток — с вопросом «Читать дальше?».
 *
 * @param max сколько знаков сервер озвучивает за раз
 */
export function take(from: Portions, max = SPEECH_MAX_CHARS): Portion {
  if (said(from.units).length <= Math.min(SAY_ALL_CHARS, max)) return { say: said(from.units), rest: null }
  // В списке суть — пункты; строки над ними (день, врач) — заголовки. В тексте суть — каждая фраза
  const point = (unit: SpokenLine) => unit.item || !from.list
  // Остаток называем числом пунктов: «И ещё 8» — это восемь приёмов, фамилии врачей над ними не в счёт
  const left = (rest: SpokenLine[]) => rest.filter(point).length || rest.length
  const tail = (rest: SpokenLine[]) => (from.list ? `И ещё ${left(rest)}. ${MORE_QUESTION}` : MORE_QUESTION)
  const room = Math.max(40, Math.min(PORTION_CHARS, max - tail(from.units).length - 1))
  const now: SpokenLine[] = []
  let size = 0
  for (const unit of from.units) {
    // Первый пункт звучит всегда: иначе порция вышла бы пустой или из одних заголовков
    if (now.some(point) && (now.length >= PORTION_ITEMS || size + unit.say.length + 1 > room)) break
    now.push(unit)
    size += unit.say.length + 1
  }
  // Заголовком порцию не заканчиваем («…Терапевтова Айжан. И ещё 8»): он уходит к своим пунктам, в следующую
  while (now.length < from.units.length && !point(now[now.length - 1]!) && now.slice(0, -1).some(point)) {
    size -= now.pop()!.say.length + 1
  }
  let rest = from.units.slice(now.length)
  if (rest.length === 1 && rest[0]!.say.length <= LONE_TAIL_CHARS && size + rest[0]!.say.length <= max) {
    now.push(rest[0]!)
    rest = []
  }
  if (rest.length === 0) return { say: said(now), rest: null }
  return { say: `${said(now)} ${tail(rest)}`, rest: { units: rest, list: from.list } }
}

function plain(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** Слова вежливости и обращения вокруг команды: «повтори, пожалуйста», «подожди секунду». */
const POLITE = /(^| )(пожалуйста|будь добр|будьте добры|если можно)(?= |$)/g

/**
 * Слова разговора, которые исполняет само приложение: `repeat` — сказать последнее ещё раз; `more` — читать дальше;
 * `wait` — подождать, пока человек занят; `louder`, `quieter` — громкость; `slower`, `faster` — темп.
 */
export type Command = 'repeat' | 'more' | 'wait' | 'louder' | 'quieter' | 'slower' | 'faster'

const COMMANDS: Record<Command, Set<string>> = {
  repeat: new Set(['повтори', 'повторите', 'повтори еще раз', 'повторите еще раз', 'еще раз', 'еще разок', 'еще раз повтори', 'скажи еще раз',
    'скажите еще раз', 'что', 'что что', 'а', 'что ты сказал', 'что вы сказали', 'как ты сказал', 'как', 'не расслышал', 'не расслышала',
    'я не расслышал', 'я не расслышала', 'не услышал', 'не услышала', 'я не услышал', 'я не услышала', 'не понял', 'не поняла', 'я не понял',
    'я не поняла', 'повтори ответ', 'можешь повторить', 'можете повторить', 'прочитай еще раз', 'прочитай снова', 'снова']),
  more: new Set(['дальше', 'далее', 'читай', 'читай дальше', 'читайте дальше', 'дальше читай', 'продолжай', 'продолжайте', 'продолжи',
    'продолжить', 'давай дальше', 'еще', 'следующие', 'остальные', 'остальное', 'остальных', 'перечисли', 'перечисли все', 'перечисли остальных',
    'читай все', 'все читай', 'дочитай', 'до конца', 'пропусти', 'пропускай', 'пропусти это', 'это пропусти', 'дальше давай', 'идем дальше',
    'пойдем дальше', 'ну дальше', 'так дальше', 'хорошо дальше', 'понятно дальше', 'ладно дальше', 'ясно дальше']),
  wait: new Set(['подожди', 'подождите', 'погоди', 'погодите', 'секунду', 'секундочку', 'одну секунду', 'одну секундочку', 'минуту', 'минутку',
    'одну минуту', 'одну минутку', 'сейчас', 'щас', 'подожди секунду', 'подожди секундочку', 'подожди минуту', 'подожди минутку',
    'подожди немного', 'подождите секунду', 'подождите минуту', 'подождите минутку', 'дай подумать', 'дай секунду', 'сейчас скажу', 'жди']),
  louder: new Set(['громче', 'погромче', 'говори громче', 'говорите громче', 'сделай громче', 'сделай погромче', 'не слышно', 'плохо слышно',
    'тебя не слышно', 'тебя плохо слышно', 'очень тихо', 'слишком тихо', 'ты тихо говоришь']),
  quieter: new Set(['тише', 'потише', 'говори тише', 'говорите тише', 'сделай тише', 'сделай потише', 'очень громко', 'слишком громко',
    'не так громко', 'не кричи', 'ты громко говоришь']),
  slower: new Set(['медленнее', 'помедленнее', 'помедленней', 'говори медленнее', 'говорите медленнее', 'говори помедленнее', 'не так быстро',
    'слишком быстро', 'очень быстро', 'не спеши', 'не торопись', 'ты быстро говоришь']),
  faster: new Set(['быстрее', 'побыстрее', 'побыстрей', 'говори быстрее', 'говорите быстрее', 'говори побыстрее', 'слишком медленно',
    'очень медленно', 'не так медленно', 'ты медленно говоришь']),
}

/**
 * Какое слово разговора сказали — только фраза целиком: «повтори» — просьба, а «повтори запись Асанова» — уже вопрос
 * помощнику. Не оно — null.
 */
export function command(text: string): Command | null {
  const said = plain(text).replace(POLITE, ' ').replace(/\s+/g, ' ').trim()
  if (!said) return null
  for (const name of Object.keys(COMMANDS) as Command[]) {
    if (COMMANDS[name].has(said)) return name
  }
  return null
}

/** Что «Альтрон» отвечает на слово разговора, прежде чем исполнить. */
export const COMMAND_REPLY: Record<Exclude<Command, 'repeat' | 'more'>, string> = {
  wait: 'Хорошо, жду.',
  louder: 'Говорю громче.',
  quieter: 'Говорю тише.',
  slower: 'Говорю медленнее.',
  faster: 'Говорю быстрее.',
}
/** Громче или быстрее уже некуда. */
export const COMMAND_LIMIT: Record<'louder' | 'quieter' | 'slower' | 'faster', string> = {
  louder: 'Громче не могу — прибавьте звук на устройстве.',
  quieter: 'Тише не могу — убавьте звук на устройстве.',
  slower: 'Медленнее уже не получится.',
  faster: 'Быстрее уже не получится.',
}
export const NOTHING_TO_REPEAT = 'Пока повторять нечего. Спросите что-нибудь.'
export const NOTHING_MORE = 'Это всё.'

/** Готов слушать — эта фраза звучит в начале каждого разговора, её звук держим в памяти (voice/speaker.ts). */
export const GREETING = 'Слушаю.'
const HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: 'numeric', hourCycle: 'h23' })

/** Первый разговор после открытия приложения — здороваемся по времени клиники; ночью — просто «Слушаю». */
export function dayGreeting(now: Date = new Date()): string {
  const hour = Number(HOUR.format(now))
  if (hour >= 5 && hour < 12) return `Доброе утро. ${GREETING}`
  if (hour >= 12 && hour < 18) return `Добрый день. ${GREETING}`
  if (hour >= 18 && hour < 23) return `Добрый вечер. ${GREETING}`
  return GREETING
}

// Поздоровались ли уже в этом открытии приложения: здороваться каждый раз — как раз по-машинному
let greeted = false
// Какую по счёту реплику ожидания и какое «пожалуйста» говорим: одно и то же подряд не звучит
let fills = 0
let thanked = 0

/** С чего начать разговор: в первый раз — приветствие по времени суток, дальше — «Слушаю». */
export function greeting(now: Date = new Date()): string {
  if (greeted) return GREETING
  greeted = true
  return dayGreeting(now)
}

const FILLERS = ['Секунду.', 'Сейчас посмотрю.', 'Минутку.']
/** Ответ всё ещё не готов — вторая реплика, одна: дальше молчим и ждём. */
export const FILLER_LONG = 'Ещё немного.'

/** Что сказать, пока ответ готовится: каждый раз другое. */
export function filler(): string {
  return FILLERS[fills++ % FILLERS.length]!
}

/**
 * Короткие реплики, звук которых стоит приготовить заранее: звучат без ожидания сервера. По порядку нужности: первая
 * реплика ожидания и «Хорошо» — уже к первому ответу, приветствие — к следующему разговору.
 */
export const READY_PHRASES = [FILLERS[0]!, 'Хорошо.', ...FILLERS.slice(1), GREETING]

const THANKS = /спасибо|благодарю|рахмат/
const BYE = /пока|до свидания|до встречи|до завтра/

/** Этими словами прощаются («спасибо», «пока»), а не просто останавливают ответ («стоп», «хватит»). */
export function isGoodbye(said: string): boolean {
  const t = plain(said)
  return THANKS.test(t) || BYE.test(t)
}

/** Чем закончить разговор: на «спасибо» — «Пожалуйста», на «пока» — «До свидания», на «стоп» — просто «Хорошо». */
export function farewell(said: string): string {
  const t = plain(said)
  if (THANKS.test(t)) return ['Пожалуйста.', 'Обращайтесь.', 'Рад помочь.'][thanked++ % 3]!
  if (BYE.test(t)) return 'До свидания.'
  return 'Хорошо.'
}

// Слова, которыми перебивают: «стоп, а кто завтра первый?» — вопросу они не нужны. Те же, что обрывают ответ (voice/echo),
// и слова-паузы
const HUSH = new Set([...HUSH_WORDS, 'так', 'секунду', 'секундочку', 'минутку', 'минуту'])
// «Всё» — и «хватит», и начало вопроса («все пациенты подтвердили?»): снимаем, только если дальше — тоже «хватит» или
// благодарность
const ALL = 'все'
const AFTER_ALL = /^(?:спасибо|благодарю|рахмат)$/
// «Не читай», «дальше не надо» — тоже только остановили. Одно «не надо» сюда не входит: это ещё и «нет» на карточку (yesNo)
const HUSH_PHRASES = new Set(['не читай', 'не читайте', 'не читай дальше', 'дальше не читай', 'не продолжай', 'не продолжайте', 'не говори',
  'не говорите', 'дальше не надо', 'дальше не нужно', 'не надо дальше', 'не нужно дальше', 'больше не надо', 'больше не нужно', 'не надо больше',
  'не надо читать', 'не нужно читать', 'читать не надо', 'читать не нужно', 'не надо продолжать'])

/**
 * Что человек сказал, перебив ответ, — без слов, которыми перебил: «стоп, а кто завтра?» → «а кто завтра?». Пусто —
 * он только остановил ответ.
 */
export function afterHush(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  let i = 0
  while (i < parts.length) {
    const word = plain(parts[i]!)
    if (word === ALL) {
      const next = parts.slice(i + 1).map(plain).find((w) => w !== '')
      if (next !== undefined && !HUSH.has(next) && !AFTER_ALL.test(next)) break
    } else if (word !== '' && !HUSH.has(word)) break
    i++
  }
  const rest = parts.slice(i).join(' ')
  return HUSH_PHRASES.has(plain(rest).replace(POLITE, ' ').replace(/\s+/g, ' ').trim()) ? '' : rest
}

/** Вопрос подтверждения — второй раз и дальше в том же разговоре: что отвечать, человек уже знает. */
export const CONFIRM_SHORT = 'Подтвердить?'

/**
 * Попрощались («спасибо», «стоп»), а карточка ждёт «да»: молча уйти нельзя — человек решит, что записал. Спрашиваем
 * прямо, один раз на карточку; «спасибо» согласием не считаем.
 */
export const NOT_CONFIRMED = 'Подождите: это ещё не подтверждено. Да или нет?'

/** Позвали и молчат — как человек в трубку: «Вас не слышно». Один раз; промолчали снова — разговор окончен. */
export const NOT_HEARD = 'Вас не слышно. Скажите ещё раз.'
/** Речь была, а слов не разобрать (сбой распознавания) — просим повторить, тоже один раз. */
export const NOT_CLEAR = 'Не расслышал. Повторите, пожалуйста.'

/** Между тестами: приветствие и очередь реплик — с начала. `skipDay` — без приветствия по времени суток. */
export function resetPhrases(skipDay = false): void {
  greeted = skipDay
  fills = 0
  thanked = 0
}
