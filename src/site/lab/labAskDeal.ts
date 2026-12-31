import type { Schemas } from '../../api/client'
import type { AskAnswer, AskWorld } from './labAsk'
import { askedDay, closest, kindIn, plain, words } from './labAskWords'
import { linkDayText, type LinkLang } from '../linkPage'
import { addDays } from '../../lib/time'
import { whenOf, type Work } from './labData'
import type { OwnStatus } from './labOwnTexts'
import type { ReworkFault, ReworkReason } from './labReworkTexts'
import { teethOf } from './labTeethCodes'

export type Category = Schemas['LabMoneyViewsExpense']['category']
export type Role = Schemas['LabTeamViewsTech']['role']
/** Работа нового заказа: название из прайса или обычное («Коронка»); зубы, цвет и число — как назвали. pick — строк прайса подошло несколько, noTeeth — зубы пока не знают. */
export type AskedWork = { work: string; teeth: string; shade: string; units?: number; pick?: string[]; noTeeth?: true }

/**
 * Дело, которое Альтрон сделает после «да», — то, что уже понял из слов. Храним номера, а не сами записи: пока человек отвечает,
 * кабинет мог перечитать данные. keys — о каких заказах речь (Work.key), from — из чего выбрать, если подошло несколько.
 */
export type Deal =
  | { kind: 'expense'; som?: number; category?: Category; note?: string; day?: string }
  | { kind: 'pay'; clientId?: number; orderId?: number; som?: number; all?: boolean }
  | { kind: 'payout'; techId?: number; what: 'ALL' | 'ADVANCE' | 'BONUS' | 'SALARY'; som?: number; held?: number; month?: string }
  | { kind: 'price'; from: number[]; id?: number; som?: number }
  | { kind: 'due'; keys: string[]; from?: string[]; day?: string; shift?: number; at?: string }
  | { kind: 'task'; keys: string[]; from?: string[]; techId?: number; courier?: boolean; day?: string; urgent?: boolean; /** Уже у этого техника: меняется только срок или «срочно» */ same?: true }
  | { kind: 'stage'; keys: string[]; from?: string[]; to: OwnStatus }
  | { kind: 'rework'; keys: string[]; from?: string[]; day?: string; reason?: ReworkReason; fault?: ReworkFault }
  | { kind: 'order'; clientId?: number; works: AskedWork[]; day?: string; at?: string; doctor?: string; mark?: string; note?: string }
  | { kind: 'message'; keys: string[]; from?: string[]; text?: string }
  | { kind: 'stock'; itemId?: number; from?: number[]; move: 'IN' | 'OUT' | 'COUNT'; qty?: number; som?: number }
  | { kind: 'client'; name?: string; phone?: string }
  | { kind: 'person'; name?: string; phone?: string; role: Role }
  | { kind: 'support'; text?: string }
  | { kind: 'mine'; taskId?: number; from?: number[]; /** Назвали несколько: «12 и 13 готовы» */ all?: number[]; act: 'TAKE' | 'START' | 'DONE' | 'BACK' | 'REDO' }
  | { kind: 'shift'; techId?: number; came: boolean }
export type DealOf<K extends Deal['kind']> = Extract<Deal, { kind: K }>

/** Что сказали: ровный текст с числами цифрами и как было — из него берём названия и комментарий. */
export type Said = { text: string; raw: string }

/** Каждое дело умеет три вещи: узнать себя во фразе, дополнить себя ответом и показать, что понял. */
export type Doing<K extends Deal['kind']> = {
  hear: (said: Said, world: AskWorld) => DealOf<K> | AskAnswer | undefined
  /** «3500», «на пятницу», «Азамату»: ответ на вопрос или поправка. Ничего нового не сказали — undefined */
  more: (deal: DealOf<K>, said: Said, world: AskWorld) => DealOf<K> | undefined
  /** Спросить недостающее — по одному вопросу — или «Записать?» */
  show: (deal: DealOf<K>, world: AskWorld) => AskAnswer
}

/** Слова, с которых начинают просьбу: сама просьба — дальше. «Можешь», «надо» — туда же. */
const POLITE = /^ (?:альтрон|слушай|слушайте|эй|ну|так|вот|а|и|еще|ещё|теперь|тогда|давай|давайте|пожалуйста|прошу|можешь|можете|сможешь|надо|нужно|хочу|мне|сейчас|быстро|быстренько|кана|анан|дагы) (?=.)/
export function unpolite(text: string): string {
  let t = text
  while (POLITE.test(t)) t = t.replace(POLITE, ' ')
  return t.replace(/ пожалуйста | пжл | суранам /g, ' ')
}

/** Просьба сделать: «запиши…», «отдай…», «перенеси…»; по-кыргызски глагол — в конце: «…жаз», «…бер». */
const ORDERS_ME = /^ (?:запиш|запис|добав|внес|впиш|отмет|отмеч|постав|перенес|перенос|сдвин|отлож|продли|отда[йт]|отпра|поруч|назнач|переда[йт]|выплат|заплат|выда[йт]|дай |прими|принять|спиш|списа|возьми|взять|начни|начать|закончи|напиш|написа|ответ|сообщ|созда|оформ|измен|поменя|подним|подня|сниз|сдела|убер|рассчита|раздай|верни|скажи|спрос|посчитай)|[а-яөүң] (?:жаз|жазып кой|жазып койчу|кош|кошуп кой|бер|берчи|бергиле|жылдыр|жылдырып кой|белгиле|белгилеп кой|өткөр|төлө|чыгар|ал|алып кой) $/
export const orders = (text: string) => ORDERS_ME.test(text) && !/ ли /.test(text)

const QUESTION = / (?:сколько|кто|кому|кого|чей|чья|чье|чьи|какой|какая|какое|какие|какую|каких|каким|какого|когда|где|куда|откуда|почему|зачем|ли|канча|канчага|ким|кимге|кимдин|кимге|качан|кайда|кайдан|кайсы|кайсынын|эмнеге|эмне|барбы|жокпу) |^ (?:а |и )?(?:что|чего) /
const KY_QUESTION = /[а-яөүң](?:дыбы|диби|дубу|дүбү|тыбы|тиби|тубу|түбү|дыкпы|дикпи|дукпу|дүкпү|ярбы|рылабы|болобу) $/
/** Это вопрос, а не просьба: «Улыбка заплатила?», «кто оплатил», «какой срок у пятого». */
export const asks = ({ text, raw }: Said) => !orders(text) && (QUESTION.test(text) || KY_QUESTION.test(text) || /\?\s*$/.test(raw))

const YES = /^(?:да|ага|угу|давай|верно|правильно|точно|конечно|подтверждаю|подтвердить|согласен|согласна|запиши|записывай|записать|записывайте|отметь|отмечай|отметить|сделай|делай|сделать|отправь|отправляй|отправить|отдай|отдать|отдавай|перенеси|перенести|переноси|добавь|добавляй|добавить|ок|окей|хорошо|ладно|именно|все|так|и|есть|можно|пойдет|годится|сохрани|сохраняй|сохранить|пожалуйста|ооба|оба|макул|жарайт|туура|болот|жаз|кой|жазып|кош|кошуп|бер|сакта|белгиле|жылдыр|жөнөт|мейли)$/
const NO = /^(?:нет|неа|не|надо|нужно|отмена|отмени|отменить|отменяй|стоп|забудь|передумал|передумала|неверно|неправильно|ошибка|ошибся|ошиблась|хватит|убери|ничего|все|жок|жо|керек|эмес|токто|калсын|кереги|болбойт|туура)$/
const only = (text: string, re: RegExp) => { const w = text.trim().split(' ').filter(Boolean); return w.length > 0 && w.length <= 5 && w.every((x) => re.test(x)) }
/** «Не надо», «отмена», «жок» — но не «не 5000, а 3000». */
export const refused = (text: string) => only(text, NO) && !/^ (?:все|ничего|надо|нужно|керек|туура) $/.test(text)
/** «Да», «ага, записывай», «ооба, жаз». «Все так» — тоже да, а «все» само по себе — ответ на «Сколько?». */
export const agreed = (text: string) => !/^ (?:все|так|и|есть) $/.test(text) && only(text, YES)

/** Слова ответа без «да», «нет», «лучше» впереди: «нет, 3500» — это 3500. */
export const answerOf = (text: string) => text.replace(/^(?: (?:да|нет|неа|ой|ага|не|а|и|ну|тогда|лучше|давай|только|пусть|будет|жок|ооба|анда))+ (?=.)/, ' ')

/** Те же слова, как их написали: «гипс супер» → «Гипс Супер». Порядок — из исходной фразы. */
export function asWritten(raw: string, kept: string): string {
  const left = words(kept)
  return raw.split(/\s+/).filter((token) => {
    const own = words(token)
    const all = own.length > 0 && own.every((w) => left.includes(w))
    if (all) own.forEach((w) => left.splice(left.indexOf(w), 1))
    return all
  }).join(' ').replace(/^[\s,.:;«»"“”-]+|[\s,.:;«»"“”-]+$/g, '')
}
export const capital = (s: string) => s ? s[0]!.toUpperCase() + s.slice(1) : s

/** Номера заказов во фразе: «заказ 5», «заказы 5, 7 и 9», «5-заказ». loose — и без слова «заказ»: «перенеси 5 на пятницу». */
export function saidNumbers(text: string, loose = false): number[] {
  const list = / (?:№|n|номер[а-я]*|заказ[а-яөүң]*|наряд[а-яөүң]*) ?(?:№|номер[а-я]*)? ?(\d{1,6}(?:(?:[ ,]| и | да | жана | менен )+\d{1,6})*)(?= |-)/.exec(text)?.[1]
    ?? / (\d{1,6}(?:(?:[ ,]| и | да | жана | менен )+\d{1,6})*)(?:-?(?:й|ый|ой|го|му|м|я|ю|чи|инчи))?[ -]?(?:заказ|наряд)/.exec(text)?.[1]
  if (list) return list.match(/\d+/g)!.map(Number)
  return loose ? text.trim().split(' ').flatMap((w) => /^(?:№)?\d{1,6}(?:-?(?:й|го|му|я))?$/.test(w) ? Number(/\d+/.exec(w)![0]) : []) : []
}

export type Found = { works: Work[]; /** Нашли по номеру */ byNumber?: true; /** Назвали номер, которого нет */ lost?: number; /** Подошло больше, чем назвали, — спросить, какой */ several: boolean }

/**
 * О каких заказах речь: по номеру, по метке («К-482»), по клинике и работе («коронку Улыбки»). which — какие подходят делу: «отдай технику» —
 * про то, что ещё делают. Дату и сумму из текста уберите раньше: «на 20 ноября» — не заказ № 20.
 */
export function worksIn(text: string, world: AskWorld, which: (w: Work) => boolean): Found {
  const clinics = [...new Map(world.works.map((w) => [w.clinicKey, { key: w.clinicKey, name: w.clinic }])).values()]
  const near = closest(text, clinics, (c) => c.name)
  const there = (w: Work) => near.length === 0 || near.some((c) => c.key === w.clinicKey)
  const kind = kindIn(text)
  const strict = saidNumbers(text)
  const numbers = strict.length ? strict : saidNumbers(text, true).filter((n) => world.works.some((w) => w.number === n) && !(kind && teethOf(String(n)).length))
  if (numbers.length) {
    // Номера клиник Tish и свои могут совпасть: берём названную клинику, а из остальных — ту, где работа ещё идёт
    const found = numbers.map((n) => {
      const same = world.works.filter((w) => w.number === n)
      const here = same.filter(there)
      const fit = (here.length ? here : same).filter(which)
      return fit.length ? fit : here.length ? here : same
    })
    const lost = numbers.find((_, i) => found[i]!.length === 0)
    return { works: [...new Set(found.flat())], byNumber: true, lost, several: found.some((f) => f.length > 1) }
  }
  const mark = / ([а-яa-z])-?(\d{2,6}) /.exec(text)
  const marked = mark ? world.works.filter((w) => new RegExp(`${mark[1]}-0*${Number(mark[2])}(?!\\d)`, 'i').test(w.work)) : []
  if (marked.length) return { works: marked, several: marked.length > 1 }
  const teeth = kind ? teethOf(text) : []
  if (!near.length && !(kind && teeth.length)) return { works: [], several: false }
  const works = world.works.filter((w) => which(w) && there(w) && (!kind || kind[0].test(plain(w.work))) && teeth.every((n) => teethOf(w.work).includes(n)))
  return { works, several: works.length > 1 }
}

const MANY = / (?:заказы|наряды|заказдар[а-яөүң]*|наряддар[а-яөүң]*) /
/** «Все просроченные», «все сегодняшние», «все заказы Улыбки» — сразу несколько; клинику назвали — только её. */
export function bunch(text: string, world: AskWorld, which: (w: Work) => boolean): Work[] | undefined {
  const late = / просроч| мөөнөтү өт/.test(text)
  const today = / сегодняшн| бүгүнкү/.test(text)
  const fresh = / (?:новы[ехй]|жаңы) /.test(text)
  // «Прими новые заказы»: «все» и так понятно
  if (!late && !today && !/ (?:все|всё|всех|бардык|баары|баарын) /.test(text) && !(fresh && MANY.test(text))) return undefined
  const near = closest(text, [...new Map(world.works.map((w) => [w.clinicKey, w])).values()], (w) => w.clinic)
  if (!late && !today && !fresh && !near.length) return undefined
  return world.works.filter((w) => which(w) && (!near.length || near.some((c) => c.clinicKey === w.clinicKey)) && (!late || whenOf(w.dueOn, world.today) === 'late') && (!today || w.dueOn === world.today) && (!fresh || w.stage === 'NEW'))
}
/** Кроме номера заказа ничего не сказано: «заказ 5 — пятница», «заказ 5 Азамату» (день и имя уже убрали). */
export const justNumber = (text: string) => saidNumbers(text).length > 0 && words(text).every((w) => /^(?:\d+|№\d*|[—–]|заказ[а-я]*|наряд[а-я]*|номер[а-я]*|на|к|и|до|га|ге|го|гө|срок|срочно|кой|коюп|технику|курьеру|техникке)$/.test(w))

/** Заказы дела: выбранные — keys, на выбор — from. */
export const target = (found: Found): { keys: string[]; from?: string[] } => found.several ? { keys: [], from: found.works.map((w) => w.key) } : { keys: found.works.map((w) => w.key) }
export const byKeys = (keys: readonly string[], world: AskWorld) => keys.flatMap((k) => world.works.find((w) => w.key === k) ?? [])

/** «На 2 дня», «на неделю», «на пару дней», «2 күнгө» — на сколько сдвинуть. */
export function shiftIn(text: string): { shift?: number; rest: string } {
  const m = / (?:еще )?на (?:(\d{1,2}) |пару )?(дн[а-я]*|день|сутки|недел[а-я]*)(?= )/.exec(text) ?? / (\d{1,2}|бир) (күнгө|жумага)(?= )/.exec(text)
  if (!m) return { rest: text }
  const n = m[1] === 'бир' ? 1 : m[1] ? Number(m[1]) : / пару /.test(m[0]) ? 2 : 1
  const back = / (?:назад|раньше|эрте|эртерээк) /.test(text) ? -1 : 1
  return { shift: n * back * (/недел|жумага/.test(m[2]!) ? 7 : 1), rest: text.replace(m[0], '').replace(/ (?:назад|раньше|вперед|позже|эрте|эртерээк) /, ' ') }
}

/** День из ответа: «на пятницу», «20-го», просто «20» — когда спросили «На какой день?». */
export function dayIn(text: string, today: string, bare: (day: number) => string | undefined): { day?: string; rest: string } {
  const said = askedDay(text, today)
  if (said.day) return said
  const m = / (?:на|к|до) (\d{1,2})(?= )/.exec(text) ?? /^ (\d{1,2}) $/.exec(text)
  const day = m ? bare(Number(m[1])) : undefined
  return day ? { day, rest: text.replace(m![0], ' ').replace(/ {2,}/g, ' ') } : { rest: text }
}

const DAYS = { ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'], ky: ['жекшемби', 'дүйшөмбү', 'шейшемби', 'шаршемби', 'бейшемби', 'жума', 'ишемби'] }
/** «сегодня», «завтра», «13 ноября, пятница»: в день недели человек сразу видит, что понял не то. */
export function dayName(lang: LinkLang, day: string, today: string, t: (key: 'today' | 'tomorrow' | 'yesterday') => string): string {
  if (day === today) return t('today')
  const near = day === addDays(today, 1) ? t('tomorrow') : day === addDays(today, -1) ? t('yesterday') : linkDayText(lang, day)
  return `${near}, ${DAYS[lang][new Date(`${day}T00:00:00Z`).getUTCDay()]}`
}
