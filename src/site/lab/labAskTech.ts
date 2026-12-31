import { addDays, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import type { AskAnswer } from './labAsk'
import { agreed, asks, refused, type Said } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { hearTech, moreTech, showTech, type MyWorld } from './labAskMine'
import { chat, helpTech } from './labAskMore'
import { again, saidOf } from './labAskTalk'
import { askText } from './labAskTexts'
import { calculator } from './labAskTools'
import { askedDay, plain } from './labAskWords'
import type { MyTasks } from './labData'
import { toolText } from './labToolTexts'

type Task = MyTasks['tasks'][number]

/** Срочное, потом по сроку; без срока — в конце. */
const byNeed = (a: Task, b: Task) => Number(b.urgent) - Number(a.urgent) || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999')

/** «Мои задания», «сколько я заработал» — вопрос техника о себе: в своей лаборатории он тоже может работать руками. */
export const aboutMe = (q: string) => {
  const text = plain(q)
  return / (?:я (?:пришел|пришла|ушел|ушла)|келдим|кеттим) | (?:начать|начни|закончить|закрыть|закрой|открыть|открой) смену /.test(text)
    || / (мо[ийяе]|мне|меня|я|мага|мен|менин|мени) /.test(text) && / (задан|делать|работ|заработ|выплат|кыл|тапшырма|тапты|акы|ставк|расценк|оклад)/.test(text)
}

/** Альтрон техника: что делать, что взять и сколько начислено — по его заданиям. Начать и закончить — кнопкой в строке. */
export function answerTech(q: string, world: MyWorld, last?: AskAnswer): AskAnswer {
  const said = saidOf(q, world.lang)
  const deal = last?.deal
  if (deal && agreed(said.text)) return last.ok ? { ...last, run: true } : last
  if (deal && refused(said.text)) return { say: doText(world.lang)('dropped') }
  const more = deal && !asks(said) ? moreTech(deal, said, world) : undefined
  if (more) return showTech(more, world)!
  const now = answerOne(q, said, world)
  return now.unknown && deal ? again(last, world) : now
}

function answerOne(q: string, said: Said, world: MyWorld): AskAnswer {
  const { lang, mine, today } = world
  const t = askText(lang)
  const text = plain(q)
  if (!text.trim()) return { say: t('introTech'), unknown: true }
  const talk = chat(text, lang)
  if (talk) return talk.say === t('can') ? { ...talk, say: t('canTech') } : talk.say === t('hello') ? { ...talk, say: t('helloTech') } : talk
  const how = helpTech(text, lang)
  if (how) return how
  const deal = hearTech(said, world)
  if (deal) return deal
  // «Открой инструменты», «сколько воды на 150 г гипса»: калькуляторы и печь — и у техника
  const toTools = / (инструмент[а-я]*|калькулятор[а-я]*|куралдар[а-я]*) /.test(text) ? { say: t('inTools'), link: { href: '#/tools', label: toolText(lang)('title') } } : calculator(text, lang)
  if (toTools) return toTools
  const open = mine.tasks.filter((x) => x.status !== 'DONE').sort(byNeed)
  const now = open.filter((x) => !x.waiting)
  const toMine = { href: '#/mine', label: t('toMine') }

  // «Начать смену», «я ушёл», «сколько часов отработал» — смена у техника одна кнопка, вверху «Моих заданий»
  if (/ смен[аеуы] | (при|у)шел | (при|у)шла | часов | келдим | кеттим /.test(text)) return { say: t('myShift'), link: toMine }
  if (/ (с?дела(л|ла|но)|сда(л|ла|но)|выполнил[а]?|закончил[а]?) /.test(text) && !/\d/.test(text) && / (сколько|канча|за|в этом) /.test(text)) {
    const month = mine.stats.months.at(-1)
    return { say: t('myDone', { n: month?.units ?? 0, som: somText(month?.som ?? 0) }), link: { href: '#/earned', label: t('toEarned') } }
  }
  // «Какая у меня ставка», «какой оклад» — условия, а не сколько накопилось
  if (/ ставк| расценк| оклад| сколько (мне )?плат/.test(text) && !/\d/.test(text)) return { say: `${mine.salarySom ? `${t('mySalary', { som: somText(mine.salarySom) })} ` : ''}${t('myTerms')}`, link: toMine }
  if (/ заработ| заплат| получ| выплат| зарплат| оклад| аванс| начисл| тапты| акча| акы| айлык/.test(text)) {
    const month = mine.stats.months.at(-1)?.som ?? 0
    return { say: `${t('myMoney', { som: somText(Math.max(0, mine.earnedSom - mine.advanceSom)) })} ${t('myMonth', { som: somText(month) })}`, link: { href: '#/earned', label: t('toEarned') } }
  }
  if (/ свобод| взять | возьму | бош | дай(те)? (мне )?(работ|заказ|задани)/.test(text) && !/\d/.test(text)) return { say: mine.free.length ? t('myFree', { n: mine.free.length }) : t('myFreeNone'), tasks: mine.free, link: toMine }
  if (/ жд[ау]| ожида| күт/.test(text)) {
    const waiting = open.filter((x) => x.waiting)
    return { say: waiting.length ? t('myWait', { n: waiting.length }) : t('myWaitNone'), tasks: waiting, link: toMine }
  }
  const { day, rest } = askedDay(text, today)
  const number = / (\d{1,6}) /.exec(rest)
  if (number) {
    const n = Number(number[1])
    const found = open.filter((x) => x.number === n)
    const free = mine.free.filter((x) => x.number === n)
    if (!found.length && free.length) return { say: t('myTake', { n }), tasks: free, link: toMine }
    // «Какой цвет у заказа 12», «для кого заказ 12», «сколько за заказ 12» — по самому заданию
    if (found.length && / (цвет|оттен|что (в|за)|для кого|какая|какие|какой|чья|чей|сколько|цена|стоит|когда|срок|түсү|кимге|канча|качан|мөөнөт)/.test(text)) {
      const x = found[0]!
      const sum = / (сколько|цена|стоит|канча)/.test(text) ? ` ${x.amountSom == null ? t('myRateNone') : t('myRate', { som: somText(x.amountSom) })}` : ''
      return { say: t('myOrder', { n, clinic: x.clinicName, work: x.work }) + sum + (x.dueOn ? t('orderDue', { day: linkDayText(lang, x.dueOn) }) : ''), tasks: found, link: toMine }
    }
    return { say: found.length ? t('myNumber', { n, k: found.length }) : t('myNumberNone', { n }), tasks: found, link: toMine }
  }
  if (/ просроч| опазд| опозд| өттү | өткөн/.test(text)) {
    const late = open.filter((x) => x.dueOn && x.dueOn < today)
    return { say: late.length ? t('late', { n: late.length }) : t('lateNone'), tasks: late, link: toMine }
  }
  if (/ недел[а-я]* | жумада | бул жума /.test(text) && !day) {
    const on = open.filter((x) => x.dueOn && x.dueOn < addDays(today, 7))
    return { say: t('myWeek', { n: on.length }), tasks: on, link: toMine }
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
