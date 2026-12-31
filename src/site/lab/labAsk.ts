import type { Schemas } from '../../api/client'
import { dateOf, somText } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { chat, clinics as clinicsAsked, contact, help, lookFor, orderDetail, person, section, silent, team, techMoney } from './labAskMore'
import { askText } from './labAskTexts'
import { saidNumbers, type Deal, type Said } from './labAskDeal'
import { stepIn, TO_WHOM, without } from './labAskOrders'
import { support } from './labAskOthers'
import { again as repeat, carryOn, request, saidOf } from './labAskTalk'
import { asHow } from './labHowTo'
import { dueSpan } from './labAskDue'
import { deliver, load, now as whatNow, WHERE } from './labAskNow'
import { payments } from './labAskPay'
import { COSTS, prices, sendPrices } from './labAskPrices'
import { atWork, refined, report } from './labAskReport'
import { workshop } from './labAskTools'
import { askedDay, fromList, itemText, kindIn, named, plain, SHOWN, stockIn } from './labAskWords'
import { making, nextStage, whenOf, type Own, type Tech, type Work } from './labData'
import type { OwnClient, OwnStatus } from './labOwnTexts'
import { ordersHref, ownClinicHref, techHref } from './labRoute'
import { byNeed, isLow, type StockItem } from './labStockTexts'

/**
 * «Альтрон» лаборатории: вопрос словами → ответ. Всё, что нужно, уже загружено в кабинет, поэтому отвечаем здесь, без
 * сервера и без внешнего ИИ: клиники, суммы и люди с устройства не уходят. Дела — записать расход, перенести срок, отдать
 * технику — делает сам, но только после «да» (labAskTalk).
 */
export type AskWorld = {
  lang: LinkLang; works: Work[]; own: Own; techs: Tech[]; stock?: readonly StockItem[]; today: string
  /** Видит деньги; меняет людей и прайс; хозяин лаборатории */
  money: boolean; setup: boolean; owner: boolean
  stage: (w: Work) => string
  /** Что окно загрузило по просьбе ответа (need): адрес → данные */
  extra?: Readonly<Record<string, unknown>>
  /** Заказ, о котором говорили только что: «перенеси на пятницу» */
  about?: string
}
export type AskAnswer = {
  say: string
  works?: Work[]
  /** Задания — технику */
  tasks?: Schemas['LabTeamViewsTask'][]
  /** Кому напомнить о долге: у каждого — кнопка WhatsApp */
  debtors?: OwnClient[]
  /** Сделать за человека — по его нажатию: перевести заказ в состояние */
  step?: { work: Work; to: OwnStatus }
  /** Кнопка под ответом */
  link?: { href: string; label: string }
  /** Сразу перейти (заполненная форма заказа) */
  go?: string
  /** «Закрой», «хватит» — убрать окно */
  close?: true
  /** Не понял — показать примеры */
  unknown?: boolean
  /** О чём был ответ — чтобы понять «а у Арчи?» и «а просрочено?» следом */
  about?: string
  topic?: string
  /** Начатое дело — что уже понял. ok — подпись «Да, …»: известно всё, ждём согласия; choices — варианты кнопками */
  deal?: Deal
  ok?: string
  choices?: { label: string; deal: Deal }[]
  /** То же дело — заполненной формой */
  form?: string
  /** Согласились: выполнить */
  run?: true
  /** Без этих данных не ответить: окно загрузит и покажет ответ снова */
  need?: string[]
  /** Заказ, о котором ответ (Work.key) */
  key?: string
  /** Вопрос без периода и граммов: «а за октябрь?», «а на 200 г?» — тот же, с другой цифрой */
  report?: string
}

const STOCK = / склад| кампа/
const LEFT = / остал[а-я]* | (?:за)?канчива| кончает| (за)?кончил[а-я]* | закаж[а-я]* | остат[а-я]* | осталось | есть ли | сколько у нас | хватает| хватит | жетеби | жетет | калды| калдык/
const LATE = / күйүп | просроч| опазд| опозд| горит | горят |мөөнөтү өт| кечик/
/** Ни у кого в работе: «что не раздали», «без техника». */
const NOBODY = / раздай| раздать| раздадим | распредел| без техник[а-я]* | техниги жок | техниксиз | бөлүнбөгөн | никто не дел| (?:никому|технику|техникам) (?:еще )?не (?:отда|разда|назнач|поруч)| не отда[а-я]* техник| кому не (?:отда|дали)| не раздал| не роздан| не роздал| не раздан| нераспредел| не назначен| ээсиз /
/** Тема списка — словами, которыми её можно спросить снова. */
const TOPIC: Partial<Record<string, string>> = { unread: 'сообщения', late: 'просрочено', ready: 'готово', fresh: 'новые', rework: 'переделки', fitting: 'примерка', nobody: 'без техника' }

/** «Что сегодня по заказам?» — всё сразу: в работе, на сегодня, просрочено, новые, готовые. */
const ALL = / (?:план|задач[аи]?) на (?:сегодня|день)| с чего начать| (?:что|чем) (?:мне |нам )?(?:сейчас |сегодня )?(?:делать|заняться) | что (?:самое )?(?:важно|важное|главное) | эмне (?:кылам|кылабыз|кылышым керек) | эмнеден баштайм| жаңылык| сводк| итог| обстанов| как (?:у нас )?дела | что (?:у нас )?(?:нового|происходит) | (?:что|как) (?:там |у нас |сегодня |сейчас |идут )*(?:по |с |со |)(?:заказ|наряд|работ)(?:ам|ами|ы) | кандай абал | (?:заказдар|наряддар|иштер|жумуштар)[а-я]* (?:боюнча )?(?:эмне бар|эмне болуп жатат|кандай) /

/** «Асанова Г.» в конце предложения: вторая точка не нужна. */
const dotless = (name: string) => name.replace(/\.$/, '')

const WRITE = /( запиш[а-я]*| запис(ать|ываем)| добав[а-я]*| созда[а-я]*| оформ[а-я]*| внес[а-я]*| жаз(ып)?[а-я]* )/
const NEW_ORDER = /^ (новый (заказ|наряд)|заказ жаз|жаңы заказ) /

/**
 * Вопрос с учётом прошлого: «а у Белого клыка?» — та же тема о другой клинике, «а просрочено?» — другая тема о той же.
 * Сказано полностью — прошлое не мешает.
 */
export function answer(question: string, world: AskWorld, last?: AskAnswer): AskAnswer {
  const heard = saidOf(question, world.lang)
  if (last && AGAIN.test(heard.text)) return last
  if (!last?.deal && ENOUGH.test(heard.text)) return { say: '', close: true }
  const said = last?.works && !last.deal ? { ...heard, text: fromList(heard.text, last.works.slice(0, SHOWN), 'заказ') } : heard
  // «Перенеси на завтра» после ответа об одном заказе — о нём же
  const about = last?.key ?? (last?.works?.length === 1 ? last.works[0]!.key : undefined)
  const here = about ? { ...world, about } : world
  const carried = carryOn(said, last, here)
  if (carried) return carried
  const other = last?.report && refined(said.text, world.today)
  if (other) return answerOne(saidOf(`${last.report} ${other}`, 'ru'), world)
  const now = answerOne(said, here)
  // Ждали ответа, а услышали непонятное — переспрашиваем о том же
  if (now.unknown && last?.deal) return repeat(last, world)
  if (now.go || !last || !/^ (а|и|ну а|ал эми) /.test(plain(question))) return now
  const again = !now.topic && now.about && last.topic ? `${last.topic} ${now.about}` : !now.about && now.topic && last.about ? `${now.topic} ${last.about}` : undefined
  return again ? answerOne(saidOf(again, 'ru'), world) : now
}

/** «Повтори», «не расслышал» — тот же ответ ещё раз; «закрой», «хватит» — убрать окно. */
export const AGAIN = /^ (?:(?:ну|а) )?(?:повтори(?:те)?|(?:скажи )?еще раз|не расслышал[аи]?|что ты сказал|дагы бир жолу|кайтала[а-яөүң]*)(?: пожалуйста)? $/
export const ENOUGH = /^ (?:закрой(?:ся|те)?|закрыть|стоп|хватит|отмена|назад|выйди|выход|убери окно|закрой окно|токто|жап|жаап кой) $/

/** «Как добавить техника», «где поменять цену» — рассказать, а не сделать. */
const HOW = / (?:как|где|куда|откуда|зачем|что такое|что значит|кантип|кайда|кайдан|эмне үчүн|деген эмне) /

/** Из чего работа — если назвали: словами заказа. */
const STUFF: readonly [RegExp, string][] = [[/ цирк/, 'цирконий'], [/ металлокерам| мк /, 'металлокерамика'], [/ (?:e\.?max|емакс|имакс|эмакс)/, 'E.max'], [/ пластмас/, 'пластмасса'], [/ временн/, 'временная']]
/** Новые наряды клиник из Tish. */
function freshOnes({ lang, works }: AskWorld): AskAnswer {
  const t = askText(lang)
  const fresh = works.filter((w) => w.stage === 'NEW')
  return { say: fresh.length ? t('fresh', { n: fresh.length }) : t('freshNone'), works: fresh, topic: TOPIC.fresh }
}

/** «Кто свободен», «кому отдать новый заказ»: у кого нет работы, а если заняты все — у кого меньше. */
function whoIsFree({ lang, techs }: AskWorld): AskAnswer {
  const t = askText(lang)
  const makers = techs.filter((x) => x.role === 'TECHNICIAN')
  const free = makers.filter((x) => x.open === 0)
  const least = [...makers].sort((a, b) => a.open - b.open)[0]
  return { say: !least ? t('techNone') : free.length ? t('free', { who: free.map((x) => x.name).join(', ') }) : t('freeNone', { who: least.name, n: least.open }), link: { href: '#/team', label: t('toTeam') } }
}

function answerOne(said: Said, world: AskWorld): AskAnswer {
  const { lang, own, techs, today, money } = world
  const { text } = said
  const t = askText(lang)
  if (!text.trim()) return { say: t('intro'), unknown: true }
  const talk = chat(text, lang, today)
  if (talk) return talk
  const how = help(text, world)
  if (how && HOW.test(text) && !support.hear(said)) return how
  const deal = request(said, world)
  if (deal) return deal
  if (TO_WHOM.test(text)) return whoIsFree(world)
  if (how) return how
  const page0 = whatNow(text, world) ?? atWork(text, world) ?? report(text, world)
  if (page0) return page0
  const items = stockIn(text, world.stock ?? [])
  const bench = workshop(text, items, world)
  if (bench) return bench
  if (STOCK.test(text) && WRITE.test(text)) return { say: '', go: '#/stock' }
  const sent = sendPrices(text, world)
  if (sent) return sent
  // «Открой прайс», «отчёт за месяц» — раздел, а не новый заказ
  const page = section(text, world)
  if (page) return page
  const self = asHow(text)
  const told = self && help(self, world)
  if (told) return told
  // «Ким жазды» — кто написал, а не «запиши»
  const wrote = / (?:ким|кто) (?:нам |бизге )?(?:жазды|жазган|жазыптыр|написал[аи]?|пишет) | кат (?:бар|келди|келген)(?:бы|би)? /.test(text)
  if (!wrote && (WRITE.test(text) || NEW_ORDER.test(text))) return { say: '', go: '#/orders/new' }

  const active = world.works.filter(making)
  const { day, rest } = askedDay(text, today)
  const orders = (href: string) => ({ href, label: t('toOrders') })

  const to = stepIn(text)
  const lone = /^ (?:где |кайда )?(\d{1,6}) $/.exec(rest)
  const called = lone ? [Number(lone[1])] : saidNumbers(rest)
  // «Отдали 24» — номер без слова «заказ»; «коронка 36 готова» — это зуб
  const bare = !called.length && to && !kindIn(rest) ? / (\d{1,6}) /.exec(rest) : null
  const numbers = bare && world.works.some((w) => w.number === Number(bare[1])) ? [Number(bare[1])] : called
  if (numbers.length) {
    const lost = numbers.find((n) => !world.works.some((w) => w.number === n))
    if (lost != null) return { say: t('orderNone', { n: lost }), link: orders('#/orders') }
    const found = world.works.filter((w) => numbers.includes(w.number))
    const one = found.length === 1 ? found[0]! : undefined
    const detail = one && orderDetail(text, one, world)
    if (detail) return detail
    const next = one && one.stage !== 'SHIPPED' ? (to && to !== one.stage ? to : nextStage(one)) : null
    return {
      step: next ? { work: one!, to: next } : undefined,
      say: found.map((w) => t('order', { n: w.number, clinic: w.clinic, stage: world.stage(w).toLowerCase() }) + (making(w) && w.dueOn ? t('orderDue', { day: linkDayText(lang, w.dueOn) }) : '') + (w.makers ? ` ${t('making1', { who: w.makers })}` : '')).join(' '),
      works: found,
      key: one?.key,
    }
  }

  // Клиники — и свои, и работающие в Tish: у вторых записи с долгом нет
  const clinics = [...new Map(world.works.map((w) => [w.clinicKey, { key: w.clinicKey, name: w.clinic }])).values()]
  const about = named(rest, clinics, (c) => c.name)
  const client = named(rest, own.clients, (c) => c.name)

  // «Что везёт курьер»: он один — значит, о нём
  const couriers = / курьер/.test(rest) ? techs.filter((x) => x.role === 'COURIER') : []
  const tech = named(rest, techs, (x) => x.name) ?? (couriers.length === 1 ? couriers[0] : undefined)
  const other = contact(text, about, world) ?? silent(text, client, world) ?? (tech && !about ? person(text, tech, world) : undefined) ?? (about ? undefined : techMoney(text, tech, world) ?? (tech ? undefined : team(text, world) ?? clinicsAsked(text, world)))
  if (other) return other

  const toStock = { href: '#/stock', label: t('toStock') }
  if (items.length && / (сколько|канча) /.test(text) && / ушло | (по|из)трат| расход| израсход| взяли | жумша/.test(text)) return { say: t('spent', { list: items.slice(0, 3).map(itemText).join(', ') }), link: toStock }
  if (items.length && (STOCK.test(text) || LEFT.test(text) || / (?:сколько|канча) /.test(text) && !kindIn(text) && !COSTS.test(text) && text.trim().split(' ').length <= 4) && !about) return { say: t('stockLeft', { list: items.slice(0, 5).map(itemText).join(', ') }), link: toStock }

  const paid = payments(text, { client, about }, world)
  if (paid) return paid
  // «Что нам пришло» — новые заказы; «сколько пришло» — деньги
  if (/ что (?:к нам |нам |у нас |нового |сегодня )*(?:пришло|поступило) | эмне келди /.test(text) && !items.length) return { ...freshOnes(world), link: orders(ordersHref({ show: 'NEW' })) }
  if (/ получи| получен| заработ| выруч| пришло| прибыл[ьи] | доход| ден[её]?г | по деньгам | акча | алынды | алдык /.test(text) && !/ готов| работ /.test(text)) {
    return money ? { say: t('got', { som: somText(own.money.monthSom) }), link: { href: '#/money', label: t('toMoney') } } : { say: t('noMoney') }
  }
  if (/ (потратил|тратим|расход|ушло на|чыгым)/.test(text) && !items.length) return money ? { say: t('inSection', { page: t('toMoney') }), link: { href: '#/money', label: t('toMoney') } } : { say: t('noMoney') }
  if (/ (?:хватит|хватает|жетеби|жетет) (?:ли )?/.test(text) && !items.length && !tech && !about && !/ (?:времени|денег|людей|техник|акча|убакыт)/.test(text)) return { say: t('stockNo'), link: toStock }
  // «Что есть на складе», «какие остатки» — всё, что записано; «что заканчивается» — ниже
  if (/ (?:что|чего|эмне) (?:у нас |сейчас |там |есть |лежит )*на складе(?: есть| лежит| сейчас)? $| кампада эмне(?:лер)? бар | остатк[а-я]* | сколько (?:всего )?(?:позиций|материалов)/.test(text) && !/ (?:мало|заканч|конча|не хвата)/.test(text)) {
    const all = world.stock ?? []
    return { say: all.length ? t('stockLeft', { list: all.slice(0, 6).map(itemText).join(', ') + (all.length > 6 ? `, ${t('more', { n: all.length - 6 })}` : '') }) : t('stockEmpty'), link: toStock }
  }
  if (/ склад| кампа| заканчив| закончил| кончил| материал| закаж[а-я]* | (нужно|надо|пора|что|чего) (купить|заказать|докупить|закупить)| түгөн| эмне сатып/.test(text)) {
    const low = byNeed(world.stock ?? []).filter(isLow)
    return { say: low.length ? t('stockLow', { list: low.slice(0, 5).map(itemText).join(', ') }) : own.stockLow ? t('stock', { n: own.stockLow }) : t('stockNone'), link: toStock }
  }

  if (!tech) {
    const priced = prices(text, rest, { client, about: about != null }, world)
    if (priced) return priced
  }

  if (tech && !about) {
    const link = { href: techHref(tech.id), label: tech.name }
    if (/ (?:уволь|уволить|удали|убери|убрать|исключи|чыгар) /.test(text)) return { say: t('techDrop', { who: tech.name }), link }
    if (/ (?:ставк|расценк)/.test(text)) return { say: t('techRate'), link }
    // Заказы, которые сейчас у этого человека; спросили о просроченных — только они
    const his = active.filter((w) => (w.makers ?? '').split(', ').some((m) => m === tech.name)).filter((w) => !LATE.test(text) || whenOf(w.dueOn, today) === 'late')
    const busy = load(text, tech, his, world)
    if (busy) return busy
    if (LATE.test(text)) return { works: his, say: t('behind', { list: `${tech.name} — ${tech.overdue}` }), link }
    return { works: his, say: t(tech.role === 'COURIER' ? 'courier' : 'tech', { who: tech.name, n: tech.open }) + (tech.overdue ? t('techLate', { n: tech.overdue }) : ''), link }
  }
  if (/ курьер/.test(text) && !couriers.length) return { say: t('courierNone'), link: { href: '#/team', label: t('toTeam') } }
  if (/ техник| свобод| загруж| бош /.test(text) && !NOBODY.test(text)) return whoIsFree(world)

  // «Заказы доктора Асановой», «что у Асановой из Улыбки»: врач записан в самом заказе
  const there = about ? world.works.filter((w) => w.clinicKey === about.key) : world.works
  const doctor = named(about ? without(rest, about.name) : rest, [...new Set(there.flatMap((w) => w.doctor ?? []))], (d) => d)
  if (!about && !doctor && / (?:врача|доктора|дарыгер(?:дин|ге)?|врачтын) [а-яөүң]{4,}/.test(rest)) {
    const doctors = [...new Set(world.works.flatMap((w) => w.doctor ?? []))]
    return { say: `${t('doctorLost')}${doctors.length ? ` ${t('doctorsAre', { list: doctors.slice(0, 6).map(dotless).join(', ') })}` : ''}`, link: orders('#/orders') }
  }
  // «Кто врач в Улыбке», «какие врачи у нас»
  if (!doctor && / (?:врач|доктор|дарыгер)/.test(rest) && / (?:кто|какие|как зовут|список|покажи|сколько|ким|кимдер|кандай|канча) /.test(text) && !/ (?:заказ|наряд|работ)/.test(text)) {
    const known = [...new Set([...(client?.doctors ?? []), ...there.flatMap((w) => w.doctor ?? [])])]
    return { say: (about ? t('of', { clinic: about.name }) : '') + (known.length ? t('doctorsList', { list: known.slice(0, 8).map(dotless).join(', ') }) : t('doctorsNone')), about: about?.name, link: client ? { href: ownClinicHref(client.id), label: client.name } : orders('#/orders') }
  }
  const mine = (list: Work[]) => list.filter((w) => (!about || w.clinicKey === about.key) && (!doctor || w.doctor === doctor))
  const prefix = about || doctor ? t('of', { clinic: [about?.name, doctor && dotless(doctor)].filter(Boolean).join(', ') }) : ''
  const list = (works: Work[], some: Parameters<typeof t>[0], none: Parameters<typeof t>[0], href: string): AskAnswer =>
    ({ say: prefix + (works.length ? t(some, { n: works.length }) : t(none)), works, link: orders(href), about: about?.name, topic: TOPIC[some] })

  if ((!day || day === today) && ALL.test(text)) {
    const open = mine(active)
    const on = open.filter((w) => w.dueOn === today)
    const late = open.filter((w) => whenOf(w.dueOn, today) === 'late')
    const count = (stage: Work['stage']) => mine(world.works.filter((w) => w.stage === stage)).length
    const parts = [t('making', { n: open.length }), t('due', { day: t('today'), n: on.length }), late.length && t('late', { n: late.length }), count('NEW') && t('fresh', { n: count('NEW') }), count('DONE') && t('ready', { n: count('DONE') })]
    return { say: prefix + parts.filter(Boolean).join(' '), works: [...late, ...on], link: orders(ordersHref({ show: 'making' })), about: about?.name }
  }
  if (/ (?:заказ|наряд|работ)[а-яөү]* (?:\S+ )?(?:из|от|с) (?:tish|тиш)[а-я]* | (?:tish|тиш)тен .*(?:заказ|наряд)/.test(text)) return list(mine(active.filter((w) => w.labId != null)), 'making', 'makingNone', ordersHref({ show: 'making' }))
  const asked = kindIn(rest)
  if (asked && / (?:кто|какие клиники|ким) (?:\S+ )?(?:заказыва|заказал|заказ кыл|заказ бер)/.test(text)) {
    const count = new Map<string, number>()
    for (const w of world.works) if (asked[0].test(plain(w.work))) count.set(w.clinic, (count.get(w.clinic) ?? 0) + 1)
    const by = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5)
    return { say: by.length ? t('whoOrdered', { what: asked[1], list: by.map(([who, n]) => `${who} — ${n}`).join(', ') }) : t('whoOrderedNone', { what: asked[1] }), link: orders(ordersHref({ q: asked[1].toLowerCase() })) }
  }
  // «Какой заказ самый старый», «какие самые дорогие»
  if (/ (?:сам(?:ый|ые|ая)|эң) (?:стар|давн|долг|эски)[а-яөү]* | дольше всех /.test(text)) {
    const old = mine(active.filter((w) => w.own)).sort((a, b) => a.own!.createdAt.localeCompare(b.own!.createdAt))[0]
    return old ? { say: t('oldest', { n: old.number, clinic: old.clinic, day: linkDayText(lang, dateOf(old.own!.createdAt)) }), works: [old], link: orders(ordersHref({ show: 'making' })) } : { say: t('makingNone') }
  }
  if (/ (?:сам(?:ый|ые|ая)|эң) (?:дорог|крупн|кымбат)[а-яөү]* /.test(text)) {
    if (!money) return { say: t('noMoney') }
    const dear = mine(active.filter((w) => w.priceSom)).sort((a, b) => b.priceSom! - a.priceSom!).slice(0, 3)
    return dear.length ? { say: t('dearest', { n: dear[0]!.number, som: somText(dear[0]!.priceSom!) }), works: dear, link: orders(ordersHref({ show: 'making' })) } : { say: t('makingNone') }
  }
  if (NOBODY.test(text)) return list(mine(active.filter((w) => !w.makers && w.stage !== 'NEW')), 'nobody', 'nobodyNone', ordersHref({ show: 'making' }))
  if (/ передел[а-я]* | возврат| кайра жас/.test(text)) return list(mine(active.filter((w) => w.rework)), 'rework', 'reworkNone', ordersHref({ show: 'making' }))
  if (/ примерк| ченөө/.test(text)) return list(mine(world.works.filter((w) => w.stage === 'FITTING_READY')), 'fitting', 'fittingNone', ordersHref({ show: 'FITTING_READY' }))
  if (/ без (?:срок|дат)| срок[а-я]* (?:не |нет)| мөөнөтсүз| мөөнөтү (?:жок|коюлган эмес)/.test(text)) return list(mine(active.filter((w) => !w.dueOn)), 'noDue', 'noDueNone', ordersHref({ show: 'making' }))
  if (wrote || / сообщен| пишут| написал| ответил| спросил| спрашива| ответа | билдирүү/.test(text)) return list(mine(world.works.filter((w) => w.unread > 0)), 'unread', 'unreadNone', '#/orders')
  if (LATE.test(text)) return list(mine(active.filter((w) => whenOf(w.dueOn, today) === 'late')), 'late', 'lateNone', ordersHref({ show: 'late' }))
  // «Что ещё не готово», «что осталось сделать»
  if (/ не (?:готов|доделан|закончен|сделан)[а-я]* | осталось (?:сделать|доделать)| даяр эмес| бүтө элек/.test(text) && !day && !kindIn(rest)) return list(mine(active.filter((w) => w.stage !== 'DONE')), 'notYet', 'makingNone', ordersHref({ show: 'making' }))
  // «Куда везти», «что можно отдавать» — готовое и чьё оно
  if (WHERE.test(text)) {
    const out = deliver(mine(world.works.filter((w) => w.stage === 'DONE')), world)
    return { ...out, say: prefix + out.say, about: about?.name, topic: TOPIC.ready }
  }
  if (/ готов| даяр| бериле элек| (?:еще )?не (?:отдали|отдано|отвезли|забрали|отдан[ыа]) | (к|на|ждут|ждет) (отправк[а-я]*|выдач[а-я]*) | отправить | отвезти /.test(text) && !day) return list(mine(world.works.filter((w) => w.stage === 'DONE')), 'ready', 'readyNone', ordersHref({ show: 'DONE' }))
  if (/ новы[ехй] | новое | жаңы /.test(text)) return list(mine(world.works.filter((w) => w.stage === 'NEW')), 'fresh', 'freshNone', ordersHref({ show: 'NEW' }))

  const due = / сда(ть|ем|вать|ч[аиу]) | срочн| срок| тапшыр/.test(text)
  const span = dueSpan(text, day, lang, today)
  // «Когда ближайшая сдача» — первый срок впереди
  if (!span && / (?:когда|качан) (?:\S+ ){0,3}(?:сда|срок|тапшыр)| ближайш[а-я]* (?:сда|срок|заказ)| эң жакын/.test(text)) {
    const soon = mine(active.filter((w) => w.dueOn && w.dueOn >= today)).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!))
    const first = soon.filter((w) => w.dueOn === soon[0]!.dueOn)
    const late = mine(active.filter((w) => whenOf(w.dueOn, today) === 'late'))
    return { say: prefix + (first.length ? t('nextDue', { day: dueSpan('', first[0]!.dueOn, lang, today)!.name, n: first.length }) : t('nextDueNone')) + (late.length ? ` ${t('late', { n: late.length })}` : ''), works: first.length ? first : late, about: about?.name, link: orders('#/orders') }
  }
  // «Какая сегодня погода» — не про заказы: одного дня во фразе мало, если она не из двух-трёх слов
  if (due || span && (/ что | какие | заказ| работ| наряд| эмне | жумуш| загрузк/.test(text) || text.trim().split(' ').length <= 3)) {
    const { from, to: until, name, topic } = span ?? dueSpan('', today, lang, today)!
    // «Какие коронки сдать завтра» — только коронки
    const only = kindIn(rest)
    const works = mine(active.filter((w) => w.dueOn && w.dueOn >= from && w.dueOn <= until && (!only || only[0].test(plain(w.work)))))
    const late = from === today ? mine(active.filter((w) => whenOf(w.dueOn, today) === 'late')).length : 0
    const said = works.length ? t('due', { day: name, n: works.length }) : t('dueNone', { day: prefix ? name : name[0]!.toUpperCase() + name.slice(1) })
    return { about: about?.name, topic, say: prefix + said + (late ? ` ${t('andLate', { n: late })}` : ''), works, link: orders(from !== until ? '#/orders' : ordersHref({ day: from })) }
  }
  // «Что на обжиге», «заказ на 36 зуб», «цвет А2»
  const seen = lookFor(text, world.works.filter((w) => w.stage !== 'SHIPPED'))
  if (seen) return { say: prefix + (seen.length ? t('found', { n: seen.length }) : t('foundNone')), works: mine(seen), link: orders('#/orders') }
  // «Какие коронки в работе», «сколько виниров осталось»
  const stuff = STUFF.find(([re]) => re.test(rest))
  const kind = kindIn(rest)
  if (!kind && !day && stuff && !tech) return { ...list(mine(active).filter((w) => stuff[0].test(plain(w.work))), 'making', 'makingNone', ordersHref({ show: 'making', q: stuff[1] })), topic: stuff[1] }
  if (kind && !day) {
    // «Циркониевых коронок» — только из циркония
    const found = mine(active).filter((w) => kind[0].test(plain(w.work)) && (!stuff || stuff[0].test(plain(w.work))))
    return { ...list(found, 'making', 'makingNone', ordersHref({ show: 'making', q: kind[1].toLowerCase() })), say: `${prefix}${kind[1]}${stuff ? `, ${stuff[1]}` : ''}. ${found.length ? t('making', { n: found.length }) : t('makingNone')}`, topic: kind[1],
      // Такой работы у клиники сейчас нет — может, это новый заказ
      ...!found.length && client && { link: { href: `#/orders/new?${new URLSearchParams({ client: String(client.id), work: kind[1] })}`, label: appText(lang)('add') } } }
  }
  // Сданное за месяц в кабинете не лежит — его считают отчёты
  if (/ сда(ли|л|но) | сделал[аи]? | выполнил[аи]? | за (прошлый )?(месяц|год|квартал) | в (этом|прошлом) месяце /.test(text)) return { say: t('stagePast'), link: { href: '#/reports', label: t('toReports') } }
  if (about || doctor || / в работе | делаем | сколько (у нас )?(сейчас )?(всего )?(заказов|работ|нарядов) | все заказы | иштелүүдө | канча (?:азыр |баары )?(?:заказ|жумуш|иш|наряд)[а-яөү]* /.test(text)) return list(mine(active), 'making', 'makingNone', ordersHref({ show: 'making' }))
  return { say: t('unknown'), unknown: true }
}
