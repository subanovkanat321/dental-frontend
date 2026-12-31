import type { Schemas } from '../../api/client'
import { addDays, somText } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { chat, clinics as clinicsAsked, contact, help, lookFor, orderDetail, section, silent, team, techMoney } from './labAskMore'
import { askText } from './labAskTexts'
import type { Deal, Said } from './labAskDeal'
import { stepIn } from './labAskOrders'
import { again as repeat, carryOn, request, saidOf } from './labAskTalk'
import { workshop } from './labAskTools'
import { askedDay, itemText, kindIn, named, plain, stem, stockIn, words } from './labAskWords'
import { making, nextStage, whenOf, type Own, type Tech, type Work } from './labData'
import { debtorsOf, type OwnClient, type OwnStatus } from './labOwnTexts'
import { ordersHref, ownClinicHref } from './labRoute'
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
}

const STOCK = / склад| кампа/
const LEFT = / остал[а-я]* | (за)?кончил[а-я]* | закаж[а-я]* | остат[а-я]* | осталось | есть ли | сколько у нас | хватает| калды| калдык/
/** Ни у кого в работе: «что не раздали», «без техника». */
const NOBODY = / без техник[а-я]* | никто не дел| не раздал| не раздан| нераспредел| не назначен| ээсиз /
/** Тема списка — словами, которыми её можно спросить снова. */
const TOPIC: Partial<Record<string, string>> = { unread: 'сообщения', late: 'просрочено', ready: 'готово', fresh: 'новые', rework: 'переделки', fitting: 'примерка', nobody: 'без техника' }
const MONTH_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** «Что сегодня по заказам?» — всё сразу: в работе, на сегодня, просрочено, новые, готовые. */
const ALL = / сводк| итог| обстанов| как (?:у нас )?дела | что (?:у нас )?(?:нового|происходит) | (?:что|как) (?:там |у нас |сегодня |сейчас |идут )*(?:по |с |со |)(?:заказ|наряд|работ)(?:ам|ами|ы) | кандай абал | (?:заказдар|наряддар|иштер|жумуштар)[а-я]* (?:боюнча )?(?:эмне бар|эмне болуп жатат|кандай) /

const WRITE = /( запиш[а-я]*| запис(ать|ываем)| добав[а-я]*| созда[а-я]*| оформ[а-я]*| внес[а-я]*| жаз(ып)?[а-я]* )/
const NEW_ORDER = /^ (новый (заказ|наряд)|заказ жаз|жаңы заказ) /

/**
 * Вопрос с учётом прошлого: «а у Белого клыка?» — та же тема о другой клинике, «а просрочено?» — другая тема о той же.
 * Сказано полностью — прошлое не мешает.
 */
export function answer(question: string, world: AskWorld, last?: AskAnswer): AskAnswer {
  const said = saidOf(question, world.lang)
  const here = last?.key ? { ...world, about: last.key } : world
  const carried = carryOn(said, last, here)
  if (carried) return carried
  const now = answerOne(said, here)
  // Ждали ответа, а услышали непонятное — переспрашиваем о том же
  if (now.unknown && last?.deal) return repeat(last, world)
  if (now.go || !last || !/^ (а|и|ну а|ал эми) /.test(plain(question))) return now
  const again = !now.topic && now.about && last.topic ? `${last.topic} ${now.about}` : !now.about && now.topic && last.about ? `${now.topic} ${last.about}` : undefined
  return again ? answerOne(saidOf(again, 'ru'), world) : now
}

/** «Как добавить техника», «где поменять цену» — рассказать, а не сделать. */
const HOW = / (?:как|где|куда|откуда|зачем|что такое|что значит|кантип|кайда|кайдан|эмне үчүн|деген эмне) /

function answerOne(said: Said, world: AskWorld): AskAnswer {
  const { lang, own, techs, today, money } = world
  const { text } = said
  const t = askText(lang)
  if (!text.trim()) return { say: t('intro'), unknown: true }
  const talk = chat(text, lang)
  if (talk) return talk
  const how = help(text, world)
  if (how && HOW.test(text)) return how
  const deal = request(said, world)
  if (deal) return deal
  if (how) return how
  const items = stockIn(text, world.stock ?? [])
  const bench = workshop(text, items, world)
  if (bench) return bench
  if (STOCK.test(text) && WRITE.test(text)) return { say: '', go: '#/stock' }
  // «Открой прайс», «отчёт за месяц» — раздел, а не новый заказ
  const page = section(text, world)
  if (page) return page
  if (WRITE.test(text) || NEW_ORDER.test(text)) return { say: '', go: '#/orders/new' }

  const active = world.works.filter(making)
  const { day, rest } = askedDay(text, today)
  const orders = (href: string) => ({ href, label: t('toOrders') })

  const to = stepIn(text)
  const called = / (?:№|n|номер[а-я]*|заказ[а-я]*|наряд[а-я]*) ?(?:№|номер[а-я]*)? ?(\d{1,6}) /.exec(rest) ?? /^ (?:где )?(\d{1,6}) $/.exec(rest)
  // «Отдали 24» — номер без слова «заказ»; «коронка 36 готова» — это зуб
  const bare = !called && to && !kindIn(rest) ? / (\d{1,6}) /.exec(rest) : null
  const number = called ?? (bare && world.works.some((w) => w.number === Number(bare[1])) ? bare : null)
  if (number) {
    const n = Number(number[1])
    const found = world.works.filter((w) => w.number === n)
    if (!found.length) return { say: t('orderNone', { n }), link: orders('#/orders') }
    const one = found.length === 1 ? found[0]! : undefined
    const detail = one && orderDetail(text, one, world)
    if (detail) return detail
    const next = one && one.stage !== 'SHIPPED' ? (to && to !== one.stage ? to : nextStage(one)) : null
    return {
      step: next ? { work: one!, to: next } : undefined,
      say: found.map((w) => t('order', { n, clinic: w.clinic, stage: world.stage(w).toLowerCase() }) + (making(w) && w.dueOn ? t('orderDue', { day: linkDayText(lang, w.dueOn) }) : '') + (w.makers ? ` ${t('making1', { who: w.makers })}` : '')).join(' '),
      works: found,
      key: one?.key,
    }
  }

  // Клиники — и свои, и работающие в Tish: у вторых записи с долгом нет
  const clinics = [...new Map(world.works.map((w) => [w.clinicKey, { key: w.clinicKey, name: w.clinic }])).values()]
  const about = named(rest, clinics, (c) => c.name)
  const client = named(rest, own.clients, (c) => c.name)

  const tech = named(rest, techs, (x) => x.name)
  const other = contact(text, about, world) ?? silent(text, client, world) ?? (about ? undefined : techMoney(text, tech, world) ?? (tech ? undefined : team(text, world) ?? clinicsAsked(text, world)))
  if (other) return other

  const toStock = { href: '#/stock', label: t('toStock') }
  if (items.length && / (сколько|канча) /.test(text) && / ушло | (по|из)трат| расход| израсход| взяли | жумша/.test(text)) return { say: t('spent', { list: items.slice(0, 3).map(itemText).join(', ') }), link: toStock }
  if (items.length && (STOCK.test(text) || LEFT.test(text)) && !about) return { say: t('stockLeft', { list: items.slice(0, 5).map(itemText).join(', ') }), link: toStock }

  if (/ долж[а-я]* | долг| задолж| карыз| не (за|о)?плат| напомн/.test(text)) {
    const link = { href: '#/money', label: t('toMoney') }
    if (!money) return { say: t('noMoney') }
    if (client) return { about: client.name, topic: 'должен', say: client.dueSom > 0 ? t('owe1', { who: client.name, som: somText(client.dueSom) }) : t('owe1None', { who: client.name }), debtors: client.dueSom > 0 ? [client] : undefined, link: { href: ownClinicHref(client.id), label: client.name } }
    const all = [...debtorsOf(own.clients)].sort((a, b) => b.dueSom - a.dueSom)
    const top = all[0]
    return { topic: 'должен', debtors: all.slice(0, 5), say: top ? t('owe', { som: somText(own.money.dueSom), who: top.name, top: somText(top.dueSom) }) : t('oweNone'), link }
  }
  if (/ получи| получен| заработ| выруч| пришло| прибыл[ьи] | доход| ден[её]?г | по деньгам | акча | алынды | алдык /.test(text) && !/ готов| работ /.test(text)) {
    return money ? { say: t('got', { som: somText(own.money.monthSom) }), link: { href: '#/money', label: t('toMoney') } } : { say: t('noMoney') }
  }
  if (/ (потратил|тратим|расход|ушло на|чыгым)/.test(text) && !items.length) return money ? { say: t('inSection', { page: t('toMoney') }), link: { href: '#/money', label: t('toMoney') } } : { say: t('noMoney') }
  if (/ склад| кампа| заканчив| закончил| кончил| материал| закаж[а-я]* | (нужно|надо|пора) (купить|заказать|докупить)| түгөн/.test(text)) {
    const low = byNeed(world.stock ?? []).filter(isLow)
    return { say: low.length ? t('stockLow', { list: low.slice(0, 5).map(itemText).join(', ') }) : own.stockLow ? t('stock', { n: own.stockLow }) : t('stockNone'), link: toStock }
  }

  // «Сколько стоит коронка циркониевая» — из своего прайса
  if (/ стоит | стоят | цен[а-я]* | почем | расценк[а-я]* | берем за | сколько за | баасы | канча турат /.test(text) || (kindIn(rest) && / сколько $/.test(rest))) {
    const link = { href: '#/prices', label: t('toPrices') }
    if (!money) return { say: t('noMoney') }
    const said = kindIn(rest)
    const best = named(rest, own.prices, (p) => p.name)
    const rows = own.prices.filter((p) => said ? said[0].test(plain(p.name)) : p === best)
    // «Коронка циркониевая» — одна строка, «коронка» — все коронки
    const exact = rows.filter((p) => words(p.name).filter((w) => w.length > 3 && !said?.[0].test(` ${w}`)).some((w) => words(rest).some((s) => s.startsWith(stem(w)))))
    const shown = (exact.length ? exact : rows).slice(0, 4)
    return { say: shown.length ? shown.map((p) => `${p.name} — ${p.priceSom == null ? t('noPrice') : somText(p.priceSom)}`).join('; ') + '.' : t('priceNone'), link }
  }

  if (tech && !about) {
    return { say: t('tech', { who: tech.name, n: tech.open }) + (tech.overdue ? t('techLate', { n: tech.overdue }) : ''), link: { href: `#/team/${tech.id}`, label: tech.name } }
  }
  if (/ техник| свобод| загруж| бош /.test(text) && !NOBODY.test(text)) {
    const link = { href: '#/team', label: t('toTeam') }
    const makers = techs.filter((x) => x.role === 'TECHNICIAN')
    const free = makers.filter((x) => x.open === 0)
    const least = [...makers].sort((a, b) => a.open - b.open)[0]
    return { say: !least ? t('techNone') : free.length ? t('free', { who: free.map((x) => x.name).join(', ') }) : t('freeNone', { who: least.name, n: least.open }), link }
  }

  const mine = (list: Work[]) => about ? list.filter((w) => w.clinicKey === about.key) : list
  const prefix = about ? t('of', { clinic: about.name }) : ''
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
  if (NOBODY.test(text)) return list(mine(active.filter((w) => !w.makers && w.stage !== 'NEW')), 'nobody', 'nobodyNone', ordersHref({ show: 'making' }))
  if (/ передел[а-я]* | возврат| кайра жас/.test(text)) return list(mine(active.filter((w) => w.rework)), 'rework', 'reworkNone', ordersHref({ show: 'making' }))
  if (/ примерк| ченөө/.test(text)) return list(mine(world.works.filter((w) => w.stage === 'FITTING_READY')), 'fitting', 'fittingNone', ordersHref({ show: 'FITTING_READY' }))
  if (/ сообщен| пишут| написал| ответа | билдирүү/.test(text)) return list(mine(world.works.filter((w) => w.unread > 0)), 'unread', 'unreadNone', '#/orders')
  if (/ просроч| опазд| опозд| горит | горят |мөөнөтү өт| кечик/.test(text)) return list(mine(active.filter((w) => whenOf(w.dueOn, today) === 'late')), 'late', 'lateNone', ordersHref({ show: 'late' }))
  if (/ готов| даяр| (к|на|ждут|ждет) (отправк[а-я]*|выдач[а-я]*) | отправить | отвезти /.test(text) && !day) return list(mine(world.works.filter((w) => w.stage === 'DONE')), 'ready', 'readyNone', ordersHref({ show: 'DONE' }))
  if (/ новы[ехй] | новое | жаңы /.test(text)) return list(mine(world.works.filter((w) => w.stage === 'NEW')), 'fresh', 'freshNone', ordersHref({ show: 'NEW' }))

  const week = / недел[а-я]* | бул жума| жумада /.test(text)
  const due = / сда(ть|ем|вать|ч[аиу]) | срочн| срок| тапшыр/.test(text)
  // «Какая сегодня погода» — не про заказы: одного дня во фразе мало, если она не из двух-трёх слов
  if (due || ((day || week) && (/ что | какие | заказ| работ| наряд| эмне | жумуш/.test(text) || text.trim().split(' ').length <= 3))) {
    const on = day ?? today
    const works = mine(active.filter((w) => w.dueOn && (week && !day ? w.dueOn >= today && w.dueOn < addDays(today, 7) : w.dueOn === on)))
    const name = week && !day ? t('week') : on === today ? t('today') : on === addDays(today, 1) ? t('tomorrow') : linkDayText(lang, on)
    const late = on === today ? mine(active.filter((w) => whenOf(w.dueOn, today) === 'late')).length : 0
    const say = works.length ? t('due', { day: name, n: works.length }) : t('dueNone', { day: prefix ? name : name[0]!.toUpperCase() + name.slice(1) })
    return { about: about?.name, topic: `что сдать ${week && !day ? 'на неделе' : on === today ? 'сегодня' : on === addDays(today, 1) ? 'завтра' : `${Number(on.slice(8))} ${MONTH_OF[Number(on.slice(5, 7)) - 1]}`}`, say: prefix + say + (late ? ` ${t('andLate', { n: late })}` : ''), works, link: orders(week && !day ? '#/orders' : ordersHref({ day: on })) }
  }
  // «Что на обжиге», «заказ на 36 зуб», «цвет А2»
  const seen = lookFor(text, world.works.filter((w) => w.stage !== 'SHIPPED'))
  if (seen) return { say: prefix + (seen.length ? t('found', { n: seen.length }) : t('foundNone')), works: mine(seen), link: orders('#/orders') }
  // «Какие коронки в работе», «сколько виниров осталось»
  const kind = kindIn(rest)
  if (kind && !day) {
    const found = mine(active).filter((w) => kind[0].test(plain(w.work)))
    return { ...list(found, 'making', 'makingNone', ordersHref({ show: 'making', q: kind[1].toLowerCase() })), say: `${prefix}${kind[1]}. ${found.length ? t('making', { n: found.length }) : t('makingNone')}`, topic: kind[1] }
  }
  // Сданное за месяц в кабинете не лежит — его считают отчёты
  if (/ сда(ли|л|но) | сделал[аи]? | выполнил[аи]? | за (прошлый )?(месяц|год|квартал) | в (этом|прошлом) месяце /.test(text)) return { say: t('stagePast'), link: { href: '#/reports', label: t('toReports') } }
  if (about || / в работе | делаем | сколько (у нас )?(сейчас )?(всего )?(заказов|работ|нарядов) | все заказы | иштелүүдө /.test(text)) return list(mine(active), 'making', 'makingNone', ordersHref({ show: 'making' }))
  return { say: t('unknown'), unknown: true }
}
