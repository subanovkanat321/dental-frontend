import { addDays, dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { AGAIN, ENOUGH, type AskAnswer } from './labAsk'
import { agreed, asks, refused, saidNumbers, type Said } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { clock } from './labShiftTexts'
import { hearTech, moreTech, showTech, takeIt, type MyWorld } from './labAskMine'
import { chat, helpTech } from './labAskMore'
import { support } from './labAskOthers'
import { again, saidOf } from './labAskTalk'
import { periodIn, periodName, refined } from './labAskReport'
import { askText } from './labAskTexts'
import { calculator } from './labAskTools'
import { askedDay, fromList, kindIn, nth, plain, SHOWN } from './labAskWords'
import type { MyTasks } from './labData'
import { asHow } from './labHowTo'
import { teamText } from './labTeamTexts'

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
  const heard = saidOf(q, world.lang)
  if (last && AGAIN.test(heard.text)) return last
  if (!last?.deal && ENOUGH.test(heard.text)) return { say: '', close: true }
  const said = last?.tasks && !last.deal ? { ...heard, text: fromList(heard.text, last.tasks.slice(0, SHOWN), 'заказ') } : heard
  const deal = last?.deal
  if (deal && agreed(said.text)) return last.ok ? { ...last, run: true } : last
  if (deal && refused(said.text)) return { say: doText(world.lang)('dropped') }
  const n = last?.choices && nth(plain(said.raw))
  const chosen = n && (last.choices!.find((c) => c.label.startsWith(`№ ${n},`)) ?? last.choices!.at(n > 0 ? n - 1 : n))
  if (chosen) return showTech(chosen.deal, world)!
  const more = deal && !asks(said) ? moreTech(deal, said, world) : undefined
  if (more) return showTech(more, world)!
  const letter = deal?.kind === 'support' ? support.more(deal, said) : undefined
  if (letter) return support.show(letter, world)
  const other = last?.report && refined(said.text, world.today)
  if (other) return answerTech(`${last.report} ${other}`, world)
  // Место в списке уже заменили на номер заказа — дальше говорим о нём
  const now = answerOne(said === heard ? q : said.text, said, world)
  return now.unknown && deal ? again(last, world) : now
}

const FINISHED = / (?:с?дела(?:л|ла|но)|сда(?:л|ла|но)|выполнил[а]?|закончил[а]?|готов[а-я]*|жасадым|бүтүрдүм|тапшырдым|даяр) /

const numberedIn = (text: string) => / (?:заказ|наряд)/.test(text)

function answerOne(q: string, said: Said, world: MyWorld): AskAnswer {
  const { lang, mine, today } = world
  const t = askText(lang)
  // «12нин түсү» — «12»: окончание у номера не мешает его узнать
  const text = lang === 'ky' ? plain(q).replace(/ (\d{1,6})-?(?:нин|нын|нун|нүн|ни|ны|ну|нү)(?= )/g, ' $1') : plain(q)
  if (!text.trim()) return { say: t('introTech'), unknown: true }
  const talk = chat(text, lang, today)
  if (talk) return talk.say === t('can') ? { ...talk, say: t('canTech') } : talk.say === t('hello') ? { ...talk, say: t('helloTech') } : talk
  // «Напиши в поддержку: как поменять…» — письмо, а не вопрос «как»
  const letter = support.hear(said)
  if (letter) return support.show(letter, world)
  const how = helpTech(text, lang)
  if (how) return how
  // «Закончился гипс», «сломалась печь» — не о задании: материалы ведёт руководитель
  if (/ (?:не хватает|нет|(?:за)?кончил(?:ся|ась|ось|ись)|(?:за)?кончает[а-я]*|нуж[а-я]*|сломал[а-я]*|не работает|бүттү|түгөндү|керек|жетпей|бузулду|иштебей) /.test(text) && / (?:гипс|воск|циркон|металл|керамик|пластмасс|материал|диск|фрез|печ[ьи]|компрессор|станок|инструмент|перчат|боры |мом |меш )/.test(text) && !/\d/.test(text) && !kindIn(text)) return { say: t('myStuff') }
  const deal = hearTech(said, world)
  if (deal) return deal
  const self = asHow(text)
  const told = self && helpTech(self, lang)
  if (told) return told
  // «Открой инструменты», «сколько воды на 150 г гипса»: калькуляторы и печь — и у техника
  const toTools = calculator(text, world)
  if (toTools) return toTools
  const open = mine.tasks.filter((x) => x.status !== 'DONE').sort(byNeed)
  const now = open.filter((x) => !x.waiting)
  const toMine = { href: '#/mine', label: t('toMine') }

  // Срок и технику меняет руководитель, а о болезни ему скажут сами
  if (/ (?:перенес|сдвин|продли|отлож|передай|отдай|отдать|не успева|не успею|опоздаю|жылдыр|өткөр|үлгүрбөй)/.test(text) && saidNumbers(text, true).length) return { say: t('myBoss'), link: toMine }
  if (/ (?:заболел[а]?|болею|не приду|не выйду|меня (?:\S+ )?не будет|отгул|отпуск|отпрош[а-я]*|отпроси[а-я]*|выходной|задержусь|опоздаю|ооруп|келе албайм|келбейм)/.test(text)) return { say: t('mySick') }
  // «Начать смену», «я ушёл», «сколько часов отработал» — смена у техника одна кнопка, вверху «Моих заданий»
  if (/ (?:часов|часы|саат|дней|смен|күн) /.test(text) && / (?:сколько|канча|мои|отработал[аи]?|иштедим) /.test(text) && !numberedIn(text) || / (?:график|расписани[ея]) /.test(text)) return { say: t('myHours'), link: toMine }
  if (/ (?:во сколько|когда|саат канчада|качан) /.test(text) && / (?:пришел|пришла|келдим|келгем) /.test(text)) {
    const came = mine.shifts.find((x) => x.cameAt && dateOf(x.cameAt) === today)?.cameAt
    return { say: came ? t('myCame', { t: clock(came) }) : t('myCameNone'), link: toMine }
  }
  if (/ (?:кто|ким|телефон|номер) .*(?:руководител|начальник|хозяин|директор|жетекчи|башчы)/.test(text)) return { say: t('myLab', { lab: mine.labs[0] ?? '' }), link: toMine }
  if (/ (?:напис|спрос|сообщ|уточн|жаз|сура)[а-яөүң]* .*(?:клиник|врач|доктор)|(?:клиника|врач|дарыгер)(?:га|ге|дан)? .*(?:жаз|сура)| (?:не указан[а-я]*|нет цвета|непонятн[а-я]*|не понятн[а-я]*|не ясн[а-я]*|неясн[а-я]*|ошибка в заказе|түсү жок|түшүнүксүз) /.test(text)) return { say: t('myWrite'), link: toMine }
  if (/ смен[аеуы] | (при|у)шел | (при|у)шла | келдим | кеттим /.test(text)) return { say: t('myShift'), link: toMine }
  const { period, rest: undated } = periodIn(text, today)
  const numbered = saidNumbers(text).length > 0
  // «Что я сдал сегодня», «что готово» — сами работы
  if (/ (?:что|какие|покажи|эмне|кайсы) /.test(text) && FINISHED.test(text)) {
    const on = askedDay(text, today).day
    const list = mine.tasks.filter((x) => x.status === 'DONE' && (!on || x.doneAt != null && dateOf(x.doneAt) === on))
    return { say: list.length ? t('myReady', { n: list.length }) : t('myReadyNone'), tasks: list, link: toMine }
  }
  if (FINISHED.test(text) && !/\d/.test(undated) && / (сколько|канча|за|в этом) /.test(text) || period && / (?:заработал[а]?|тапты[а-яөүң]*) /.test(text)) {
    // «Сколько я сделал в октябре», «за 3 месяца» — складываем месяцы из «Заработка»
    const now = !period || period.from === period.to && period.to === today.slice(0, 7)
    const months = now ? mine.stats.months.slice(-1) : mine.stats.months.filter((m) => m.month >= period.from && m.month <= period.to)
    const sum = (of: 'units' | 'som') => months.reduce((n, m) => n + m[of], 0)
    return { say: now ? t('myDone', { n: sum('units'), som: somText(sum('som')) }) : t('myDoneIn', { period: periodName(period, lang, today), n: sum('units'), som: somText(sum('som')) }), report: undated.replace(/ (?:этом|этот|бул) /, ' ').trim(), link: { href: '#/earned', label: t('toEarned') } }
  }
  if (/ сколько стоит (?:моя|эта) работа /.test(text)) return { say: t('myTerms'), link: toMine }
  // «Какая у меня ставка», «какой оклад» — условия, а не сколько накопилось
  if (/ ставк| расценк| оклад| сколько (мне )?плат/.test(text) && !/\d/.test(text)) return { say: `${mine.salarySom ? `${t('mySalary', { som: somText(mine.salarySom) })} ` : ''}${t('myTerms')}`, link: toMine }
  if (/ (?:заплатили|выплатили|выплачивали|төлөштү|төлөп беришти) | последн[а-я]* выплат| акыркы төлөм/.test(text)) {
    const last = [...mine.payouts].sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0]
    return { say: last ? t('myPaid', { what: teamText(lang)(last.kind), som: somText(last.som), day: linkDayText(lang, dateOf(last.paidAt)) }) : t('myPaidNone'), link: { href: '#/earned', label: t('toEarned') } }
  }
  if (mine.advanceSom > 0 && / аванс/.test(text)) return { say: t('myAdvance', { som: somText(mine.advanceSom) }), link: { href: '#/earned', label: t('toEarned') } }
  if (!numbered && / заработ| заплат| получ| выплат| зарплат| оклад| аванс| начисл| тапты| акча| акы| айлы[кг]| долж(?:ны|ен|на) /.test(text)) {
    const month = mine.stats.months.at(-1)?.som ?? 0
    return { say: `${t('myMoney', { som: somText(Math.max(0, mine.earnedSom - mine.advanceSom)) })} ${t('myMonth', { som: somText(month) })}`, report: 'сколько я заработал', link: { href: '#/earned', label: t('toEarned') } }
  }
  if (/ свобод| взять | возьму | (?:нужна|нет|дайте) (?:новая |новой |ещё |еще )?работ| работ[аы] (?:нет|нужна|жок) | нечего делать | (?:иш|жумуш) (?:жок|керек) | бош | (?:эмне|эмнени) ал(?:сам|са|ам)[а-яөү]* | дай(те)? (мне )?(работ|заказ|задани)/.test(text) && !/\d/.test(text)) return { say: mine.free.length ? t('myFree', { n: mine.free.length }) : t('myFreeNone'), tasks: mine.free, link: toMine }
  if (/ жд[аеу]| ожида| күт| до меня | менден мурун /.test(text)) {
    const waiting = open.filter((x) => x.waiting)
    const who = waiting.filter((x) => x.waitsFor).slice(0, 4).map((x) => t('myWaitWho', { n: x.number, who: x.waitsFor! })).join(', ')
    return { say: waiting.length ? t('myWait', { n: waiting.length }) + (who ? ` ${who}.` : '') : t('myWaitNone'), tasks: waiting, link: toMine }
  }
  if (/ (?:все|всю|бардык|баары) /.test(text) && / (?:задани|работ|заказ|наряд|тапшырма|жумуш|иш)/.test(text) && !/\d/.test(text)) return { say: open.length ? t('myAll', { n: open.length }) : t('myNone'), tasks: open, link: toMine }
  // «С чего начать», «что сдать первым» — одно задание: просроченное или с самым близким сроком
  if (/ (?:с чего (?:мне )?нача|что (?:мне )?(?:\S+ )?(?:перв|важн|главн)|эмнеден башта|биринчи эмне)/.test(text) && now.length) {
    const x = [...now].sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'))[0]!
    return { say: x.dueOn ? t(x.dueOn < today ? 'myFirstLate' : 'myFirst', { n: x.number, work: x.work, day: linkDayText(lang, x.dueOn) }) : `${t('myNumber', { n: x.number, k: 1 })}`, tasks: [x], link: toMine }
  }
  // «Что у меня в работе», «что ещё не начал»
  if (/ не начат| не начал| баштала элек| баштай элек/.test(text) && !/\d/.test(text)) { const list = now.filter((x) => x.status === 'NEW'); return { say: list.length ? t('myFreshJobs', { n: list.length }) : t('myFreshNone'), tasks: list, link: toMine } }
  if (/ (?:что|какие|эмне|кайсы) .*(?:в работе|начал[аи]?|начато|делаю сейчас|сейчас делаю|баштадым|башталган) /.test(text) && !/\d/.test(text)) { const list = open.filter((x) => x.status === 'IN_WORK'); return { say: list.length ? t('myBusy', { n: list.length }) : t('myBusyNone'), tasks: list, link: toMine } }
  const { day, rest } = askedDay(text, today)
  const n = saidNumbers(rest, true)[0]
  if (n != null) {
    const found = open.filter((x) => x.number === n)
    const free = mine.free.filter((x) => x.number === n)
    if (!found.length && free.length) return /^ (?:заказ |номер |№ )*\d+ $/.test(rest) ? takeIt(free, world) : { say: t('myTake', { n }), tasks: free, link: toMine }
    // «Какой цвет у заказа 12», «для кого заказ 12», «сколько за заказ 12» — по самому заданию
    if (found.length === 1 || found.length && / (цвет|оттен|что (в|за)|для кого|какая|какие|какой|чья|чей|сколько|цена|стоит|когда|срок|түсү|кимге|канча|качан|мөөнөт)/.test(text)) {
      const x = found[0]!
      const sum = / (сколько|цена|стоит|канча)/.test(text) ? ` ${x.amountSom == null ? t('myRateNone') : t('myRate', { som: somText(x.amountSom) })}` : ''
      return { say: t('myOrder', { n, clinic: x.clinicName, work: x.work }) + sum + (x.dueOn ? t('orderDue', { day: linkDayText(lang, x.dueOn) }) : ''), tasks: found, link: toMine }
    }
    const done = found.length ? [] : mine.tasks.filter((x) => x.number === n && x.status === 'DONE')
    return { say: found.length ? t('myNumber', { n, k: found.length }) : t(done.length ? 'myNumberDone' : 'myNumberNone', { n }), tasks: found.length ? found : done, link: toMine }
  }
  if (/ просроч| опазд| опозд| горит | горят | күйүп | кечик| өттү | өткөн/.test(text)) {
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
  if (day || /^ (?:а )?(?:что|эмне) (?:у меня|менде)(?: есть| бар)? $| срочн| делать| делаю| задани| работ| сдать| сдавать| эмне | кыл| тапшыр| иш /.test(text)) {
    if (!now.length) return { say: mine.free.length ? `${t('myNone')} ${t('myFree', { n: mine.free.length })}` : t('myNone'), tasks: mine.free, link: toMine }
    // Сегодняшнее — срок пришёл, срочно или уже начато; на сегодня ничего — показываем, что дальше
    const hot = now.filter((x) => x.urgent || x.status === 'IN_WORK' || (x.dueOn && x.dueOn <= today))
    return hot.length ? { say: `${t('myToday', { n: hot.length })} ${t('myAll', { n: open.length })}`, tasks: hot, link: toMine } : { say: t('myAll', { n: open.length }), tasks: now, link: toMine }
  }
  return { say: t('unknown'), unknown: true }
}
