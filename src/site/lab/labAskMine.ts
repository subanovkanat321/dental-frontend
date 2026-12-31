import type { LinkLang } from '../linkPage'
import type { AskAnswer } from './labAsk'
import { answerOf, asks, orders, saidNumbers, type Deal, type DealOf, type Said } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { closest, kindIn, plain } from './labAskWords'
import type { MyTasks } from './labData'

/** Дела техника: взять свободную работу, начать, отметить «готово», начать и закончить смену. */
export type MyWorld = { lang: LinkLang; mine: MyTasks; today: string }
type Task = MyTasks['tasks'][number]
type Mine = DealOf<'mine'>

export const taskText = (x: Pick<Task, 'number' | 'operation' | 'work'>, lang: LinkLang) => doText(lang)('task', { n: x.number, work: x.operation ? `${x.operation}: ${x.work}` : x.work })

const TAKE = / (?:возьму|взять|возьми|беру|забираю|алам|аламын|ал) /
const DONE = / (?:готов[а-я]*|доделал[аи]?|закончил[аи]?|сделал[аи]?|сдал[аи]?|отметь готов[а-я]*|даяр|бүттү|бүтүрдүм|жасадым) /
const START = / (?:начал[аи]?|начинаю|начать|начни|начну|приступ[а-я]*|делаю|баштадым|баштайм|башта) /
const CAME = / (?:я пришел|я пришла|пришел на работу|пришла на работу|я на работе|на месте|начать смену|начал смену|начала смену|начни смену|открой смену|открыть смену|келдим|жумушка келдим|сменаны башта[а-я]*) /
const LEFT = / (?:я ушел|я ушла|ухожу|ушел с работы|ушла с работы|закончить смену|закончил смену|закончила смену|закрой смену|закрыть смену|конец смены|кеттим|кетип жатам|сменаны (?:жап|бүтүр)[а-я]*) /

const which = (mine: MyTasks, act: Mine['act']): Task[] => act === 'TAKE' ? mine.free : mine.tasks.filter((x) => x.status !== 'DONE' && (act === 'DONE' || x.status === 'NEW'))

function hearMine(said: Said, { mine }: MyWorld): Mine | undefined {
  const { text } = said
  if (asks(said) || / (?:не|эмес|смен[ауыеой]*) /.test(text)) return undefined
  const act = DONE.test(text) ? 'DONE' : START.test(text) ? 'START' : TAKE.test(text) ? 'TAKE' : undefined
  if (!act) return undefined
  const list = pick(text, which(mine, act))
  // «Готово» само по себе — о единственной работе, что сейчас в руках
  const now = list.length || saidNumbers(text, true).length ? list : act === 'DONE' ? mine.tasks.filter((x) => x.status === 'IN_WORK') : []
  if (!now.length) return undefined
  return { kind: 'mine', act, taskId: now.length === 1 ? now[0]!.id : undefined, from: now.length > 1 ? now.map((x) => x.id) : undefined }
}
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

function showMine(deal: Mine, { lang, mine }: MyWorld): AskAnswer {
  const t = doText(lang)
  const list = which(mine, deal.act)
  const x = list.find((y) => y.id === deal.taskId)
  if (!x) {
    const from = list.filter((y) => !deal.from || deal.from.includes(y.id)).slice(0, 8)
    if (!from.length) return { say: t('miNone') }
    return { deal, say: t('miWhich'), choices: from.map((y) => ({ label: taskText(y, lang), deal: { ...deal, taskId: y.id, from: undefined } })) }
  }
  const what = taskText(x, lang)
  if (deal.act !== 'TAKE' && x.waiting) return { say: t('miWait', { what }), tasks: [x] }
  return { deal, say: t(`mi${deal.act}`, { what }), ok: t(deal.act === 'TAKE' ? 'yesTake' : deal.act === 'START' ? 'yesStart' : 'yesDone') }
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
export const showTech = (deal: Deal, world: MyWorld): AskAnswer | undefined => deal.kind === 'mine' ? showMine(deal, world) : deal.kind === 'shift' ? showShift(deal, world) : undefined
export function moreTech(deal: Deal, said: Said, world: MyWorld): Deal | undefined {
  if (deal.kind !== 'mine' || deal.taskId != null || orders(said.text)) return undefined
  const from = which(world.mine, deal.act).filter((x) => !deal.from || deal.from.includes(x.id))
  const text = answerOf(said.text)
  const found = pick(text, from)
  const x = found.length === 1 ? found[0] : from[Number(/^ (\d) $/.exec(text)?.[1] ?? 0) - 1]
  return x && { ...deal, taskId: x.id, from: undefined }
}
