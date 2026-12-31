import type { LinkLang } from '../linkPage'
import type { AskAnswer } from './labAsk'
import { answerOf, asks, orders, saidNumbers, type Deal, type DealOf, type Said } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { closest, kindIn, plain } from './labAskWords'
import type { MyTasks } from './labData'

/** Дела техника: взять свободную работу, начать, отметить «готово», начать и закончить смену. */
export type MyWorld = { lang: LinkLang; mine: MyTasks; today: string; extra?: Readonly<Record<string, unknown>> }
type Task = MyTasks['tasks'][number]
type Mine = DealOf<'mine'>

export const taskText = (x: Pick<Task, 'number' | 'operation' | 'work'>, lang: LinkLang) => doText(lang)('task', { n: x.number, work: x.operation ? `${x.operation}: ${x.work}` : x.work })

const TAKE = / (?:возьму|взять|возьми|беру|забираю|алам|аламын|ал) /
const DONE = / (?:готов[а-я]*|доделал[аи]?|закончил[аи]?|сделал[аи]?|сдал[аи]?|отметь готов[а-я]*|даяр|бүттү|бүтүрдүм|жасадым) /
const REDO = / (?:в работу|не готов[а-я]*|не доделал[аи]?|рано отметил[аи]?|случайно отметил[аи]?|даяр эмес|бүтө элек|кайра ишке) /
const GIVE_BACK = / (?:верн(?:и|ите|уть|у)|откаж[а-я]*|отказ[а-я]*|не (?:могу|смогу|буду) (?:делать|сделать)|по ошибке|сними|снять|кайтар[а-яөүң]*|баш тарт[а-яөүң]*) /
const START = / (?:начал[аи]?|начинаю|начать|начни|начну|приступ[а-я]*|делаю|баштадым|баштайм|башта) /
/** «Беру», «начинаю новую работу» — дело сказано, а какая работа — нет. */
const BARE = /^ (?:(?:я|ну|уже|мен|можно|хочу|следующ[а-я]*|нов[а-я]*|работу|задание|заказ|жумушту|ишти|жаңы|кийинкини|возьму|взять|возьми|беру|начинаю|начать|начну|начни|приступаю|баштайм|баштадым|алам|аламын) )+$/
const CAME = /^ (?:пришел|пришла) $| (?:я пришел|я пришла|пришел на работу|пришла на работу|я на работе|на месте|начать смену|начал смену|начала смену|начни смену|открой смену|открыть смену|келдим|жумушка келдим|сменаны башта[а-я]*) /
const LEFT = /^ (?:ушел|ушла) $| (?:я ушел|я ушла|ухожу|ушел с работы|ушла с работы|закончить смену|закончил смену|закончила смену|закрой смену|закрыть смену|конец смены|кеттим|кетип жатам|сменаны (?:жап|бүтүр)[а-я]*) /

/** Вернуть в свободные можно этап, который ещё не сделан, и свою операцию; снова в работу — сданное, пока за него не заплатили. */
const canGive = (x: Task) => x.step != null || x.proposed
const which = (mine: MyTasks, act: Mine['act']): Task[] => act === 'TAKE' ? mine.free : act === 'REDO' ? mine.tasks.filter((x) => x.status === 'DONE' && !x.paidAt)
  : mine.tasks.filter((x) => x.status !== 'DONE' && (act !== 'START' || x.status === 'NEW'))

function hearMine(said: Said, { mine }: MyWorld): Mine | undefined {
  const { text } = said
  if (asks(said) || / (?:смен[ауыеой]*|как|кантип|кандайча) /.test(text)) return undefined
  // «12 ещё не готов», «верни 12 в работу» — отметили рано; «верни 12», «взял 12 по ошибке» — пусть возьмёт другой
  if (REDO.test(text)) { const back = pick(text, which(mine, 'REDO')); if (back.length) return { kind: 'mine', act: 'REDO', ...choice(back) } }
  if (GIVE_BACK.test(text)) { const mineNow = pick(text, which(mine, 'BACK')); return mineNow.length ? { kind: 'mine', act: 'BACK', ...choice(mineNow) } : undefined }
  if (/ (?:не|эмес) /.test(text)) return undefined
  const act = DONE.test(text) ? 'DONE' : START.test(text) ? 'START' : TAKE.test(text) ? 'TAKE' : undefined
  if (!act) return undefined
  const list = pick(text, which(mine, act))
  // «Готово» само по себе — о единственной работе, что сейчас в руках
  // «Возьму работу», «начинаю» — без номера: предложим, какие есть
  const held = list.length || saidNumbers(text, true).length ? list : act === 'DONE' ? mine.tasks.filter((x) => x.status === 'IN_WORK') : BARE.test(text) ? which(mine, act) : []
  // У заказа два задания, и одно ждёт другого техника, — речь о том, что в руках
  const now = held.filter((x) => !x.waiting || !held.some((y) => y.number === x.number && !y.waiting))
  if (!now.length) return undefined
  const numbers = new Set(saidNumbers(text, true))
  const together = numbers.size > 1 && now.length === numbers.size && new Set(now.map((x) => x.number)).size === now.length
  return { kind: 'mine', act, ...(together ? { all: now.map((x) => x.id) } : choice(now)) }
}
const choice = (list: readonly Task[]) => list.length === 1 ? { taskId: list[0]!.id } : { from: list.map((x) => x.id) }
/** Задания, о которых сказали: по номеру, по клинике, по работе. */
function pick(text: string, list: readonly Task[]): Task[] {
  const numbers = saidNumbers(text, true)
  const byNumber = list.filter((x) => numbers.includes(x.number))
  if (byNumber.length) return byNumber
  const kind = kindIn(text)
  const clinic = closest(text, list, (x) => x.clinicName)
  if (!kind && !clinic.length) return []
  return (clinic.length ? list.filter((x) => clinic.some((c) => c.clinicName === x.clinicName)) : list).filter((x) => !kind || kind[0].test(plain(x.work)))
}

const OK = { TAKE: 'yesTake', START: 'yesStart', DONE: 'yesDone', BACK: 'yesBack', REDO: 'yesBack' } as const
function showMine(deal: Mine, { lang, mine }: MyWorld): AskAnswer {
  const t = doText(lang)
  const list = which(mine, deal.act)
  if (deal.all) {
    // Ждёт другого техника — его не трогаем и говорим об этом, остальное делаем
    const said = list.filter((y) => deal.all!.includes(y.id))
    const wait = deal.act === 'TAKE' || deal.act === 'REDO' ? [] : said.filter((y) => y.waiting)
    const ready = said.filter((y) => !wait.includes(y))
    const stop = wait.map((y) => t('miWait', { what: taskText(y, lang) })).join(' ')
    if (!ready.length) return { say: stop || t('miNone'), tasks: wait }
    return { deal: { ...deal, all: ready.map((y) => y.id) }, say: `${stop && `${stop} `}${t(`mi${deal.act}`, { what: ready.map((y) => taskText(y, lang)).join('; ') })}`, ok: t(OK[deal.act]) }
  }
  const x = list.find((y) => y.id === deal.taskId)
  if (!x) {
    const from = list.filter((y) => !deal.from || deal.from.includes(y.id)).slice(0, 8)
    if (!from.length) return { say: t('miNone') }
    return { deal, say: t('miWhich'), choices: from.map((y) => ({ label: taskText(y, lang), deal: { ...deal, taskId: y.id, from: undefined } })) }
  }
  const what = taskText(x, lang)
  if (deal.act === 'BACK' && !canGive(x)) return { say: t('miAssigned', { what }), tasks: [x] }
  if ((deal.act === 'START' || deal.act === 'DONE') && x.waiting) return { say: t('miWait', { what }), tasks: [x] }
  return { deal, say: t(`mi${deal.act}`, { what }), ok: t(OK[deal.act]) }
}

function hearShift({ text }: Said, { mine }: MyWorld): DealOf<'shift'> | undefined {
  const came = CAME.test(text) ? true : LEFT.test(text) ? false : undefined
  if (came == null || / (?:сколько|когда|канча|качан) /.test(text)) return undefined
  return { kind: 'shift', came, techId: mine.shifts.length === 1 ? mine.shifts[0]!.techId : undefined }
}
function showShift(deal: DealOf<'shift'>, { lang, mine }: MyWorld): AskAnswer {
  const t = doText(lang)
  if (!mine.shifts.length) return { say: t('shNone') }
  const shift = mine.shifts.find((x) => x.techId === deal.techId)
  if (!shift) return { deal, say: t('shLab'), choices: mine.shifts.map((x) => ({ label: x.lab ?? '', deal: { ...deal, techId: x.techId } })) }
  const here = shift.cameAt != null && shift.leftAt == null
  if (deal.came && here) return { say: t('shHere') }
  if (!deal.came && !here) return { say: t('shAway') }
  return { deal, say: t(deal.came ? 'shIn' : 'shOut'), ok: t('yesMark') }
}

/** Дело техника из фразы — уже с вопросом или «Отметить?». */
export function hearTech(said: Said, world: MyWorld): AskAnswer | undefined {
  const shift = hearShift(said, world)
  if (shift) return showShift(shift, world)
  const mine = hearMine(said, world)
  return mine && showMine(mine, world)
}
/** «30» или «второй» после списка свободных работ — «взять себе?». */
export const takeIt = (tasks: readonly Task[], world: MyWorld) => showMine({ kind: 'mine', act: 'TAKE', ...choice(tasks) }, world)
export const showTech = (deal: Deal, world: MyWorld): AskAnswer | undefined => deal.kind === 'mine' ? showMine(deal, world) : deal.kind === 'shift' ? showShift(deal, world) : undefined
export function moreTech(deal: Deal, said: Said, world: MyWorld): Deal | undefined {
  if (deal.kind !== 'mine' || deal.taskId != null || deal.all || orders(said.text)) return undefined
  const from = which(world.mine, deal.act).filter((x) => !deal.from || deal.from.includes(x.id))
  const text = answerOf(said.text)
  const found = pick(text, from)
  const x = found.length === 1 ? found[0] : from[Number(/^ (\d) $/.exec(text)?.[1] ?? 0) - 1]
  return x && { ...deal, taskId: x.id, from: undefined }
}
