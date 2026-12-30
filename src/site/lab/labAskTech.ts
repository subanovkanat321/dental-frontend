import { addDays, somText } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { askedDay, plain, type AskAnswer } from './labAsk'
import { askText } from './labAskTexts'
import type { MyTasks } from './labData'

type Task = MyTasks['tasks'][number]

/** Срочное, потом по сроку; без срока — в конце. */
const byNeed = (a: Task, b: Task) => Number(b.urgent) - Number(a.urgent) || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999')

/** «Мои задания», «сколько я заработал» — вопрос техника о себе: в своей лаборатории он тоже может работать руками. */
export const aboutMe = (q: string) => / (мо[ийяе]|мне|меня|я|мага|мен|менин|мени) /.test(plain(q)) && / (задан|делать|работ|заработ|выплат|кыл|тапшырма|тапты|акы)/.test(plain(q))

/** Альтрон техника: что делать, что взять и сколько начислено — по его заданиям. Начать и закончить — кнопкой в строке. */
export function answerTech(q: string, { lang, mine, today }: { lang: LinkLang; mine: MyTasks; today: string }): AskAnswer {
  const t = askText(lang)
  const text = plain(q)
  if (!text.trim()) return { say: t('introTech'), unknown: true }
  const open = mine.tasks.filter((x) => x.status !== 'DONE').sort(byNeed)
  const now = open.filter((x) => !x.waiting)
  const toMine = { href: '#/mine', label: t('toMine') }

  if (/ заработ| получ| выплат| зарплат| оклад| аванс| начисл| тапты| акча| акы| айлык/.test(text)) {
    const month = mine.stats.months.at(-1)?.som ?? 0
    return { say: `${t('myMoney', { som: somText(Math.max(0, mine.earnedSom - mine.advanceSom)) })} ${t('myMonth', { som: somText(month) })}`, link: { href: '#/earned', label: t('toEarned') } }
  }
  if (/ свобод| взять | возьму | бош /.test(text)) return { say: mine.free.length ? t('myFree', { n: mine.free.length }) : t('myFreeNone'), tasks: mine.free, link: toMine }
  if (/ жд[ау]| ожида| күт/.test(text)) {
    const waiting = open.filter((x) => x.waiting)
    return { say: waiting.length ? t('myWait', { n: waiting.length }) : t('myWaitNone'), tasks: waiting, link: toMine }
  }
  const { day, rest } = askedDay(text, today)
  const number = / (\d{1,6}) /.exec(rest)
  if (number) {
    const n = Number(number[1])
    const found = open.filter((x) => x.number === n)
    return { say: found.length ? t('myNumber', { n, k: found.length }) : t('myNumberNone', { n }), tasks: found, link: toMine }
  }
  if (/ просроч| опазд| опозд| өттү | өткөн/.test(text)) {
    const late = open.filter((x) => x.dueOn && x.dueOn < today)
    return { say: late.length ? t('late', { n: late.length }) : t('lateNone'), tasks: late, link: toMine }
  }
  if (day && day !== today) {
    const on = open.filter((x) => x.dueOn === day)
    const name = day === addDays(today, 1) ? t('tomorrow') : linkDayText(lang, day)
    return { say: on.length ? t('myDay', { day: name, n: on.length }) : t('dueNone', { day: name[0]!.toUpperCase() + name.slice(1) }), tasks: on, link: toMine }
  }
  if (day || / срочн| делать| делаю| задани| работ| сдать| сдавать| эмне | кыл| тапшыр| иш /.test(text)) {
    if (!now.length) return { say: mine.free.length ? `${t('myNone')} ${t('myFree', { n: mine.free.length })}` : t('myNone'), tasks: mine.free, link: toMine }
    // Сегодняшнее — срок пришёл, срочно или уже начато; на сегодня ничего — показываем, что дальше
    const hot = now.filter((x) => x.urgent || x.status === 'IN_WORK' || (x.dueOn && x.dueOn <= today))
    return hot.length ? { say: `${t('myToday', { n: hot.length })} ${t('myAll', { n: open.length })}`, tasks: hot, link: toMine } : { say: t('myAll', { n: open.length }), tasks: now, link: toMine }
  }
  return { say: t('unknown'), unknown: true }
}
