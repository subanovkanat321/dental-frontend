import type { Schemas } from '../../api/client'
import { addDays, somText } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { chat, clinics as clinicsAsked, contact, help, lookFor, orderDetail, section, silent, team, techMoney } from './labAskMore'
import { askText } from './labAskTexts'
import { workshop } from './labAskTools'
import { making, nextStage, whenOf, type Own, type Tech, type Work } from './labData'
import { debtorsOf, type OwnClient, type OwnStatus } from './labOwnTexts'
import { ordersHref, ownClinicHref } from './labRoute'
import { byNeed, isLow, type StockItem } from './labStockTexts'
import { teethOf } from './labTeethCodes'

/**
 * «Альтрон» лаборатории: вопрос словами → ответ. Всё, что нужно, уже загружено в кабинет, поэтому отвечаем здесь, без
 * сервера и без внешнего ИИ: клиники, суммы и люди с устройства не уходят. Записать заказ — только заполнить форму:
 * сохраняет человек.
 */
export type AskWorld = { lang: LinkLang; works: Work[]; own: Own; techs: Tech[]; stock?: readonly StockItem[]; today: string; money: boolean; stage: (w: Work) => string }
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
}

export const plain = (s: string) => ` ${s.toLowerCase().replaceAll('ё', 'е').replace(/[«»"“”?!;:()]/g, ' ').replace(/[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim()} `

/** Слова, по которым клинику не узнать: они есть почти в каждом названии. */
const COMMON = /^(стоматолог|клиник|доктор|дент|лаборатор|центр|кабинет|врач)/
const words = (s: string) => plain(s).trim().split(/[\s-]+/).filter(Boolean)
/** Начало слова без окончания: «Улыбка» — «для Улыбки», «Азамат» — «у Азамата». */
const stem = (w: string) => w.slice(0, Math.max(3, w.length - (w.length > 5 ? 2 : 1)))

const ASKING = /^(работ[а-я]{0,3}|готов[а-я]{0,2}|сдать|сдаем|сегодня|завтра|просроч[а-я]+|должен|должны|должна|стоит|цена|заказ[а-я]{0,2})$/
/** Кого назвали: в тексте есть самое длинное своё слово из названия; подошло несколько — тот, у кого совпало больше. */
function named<T>(text: string, list: readonly T[], name: (x: T) => string): T | undefined {
  // «Что в работе» — вопрос, а не клиника «Работ…»: такие слова именем не считаем
  const said = words(text).filter((w) => !ASKING.test(w))
  let best: { item: T; score: number } | undefined
  for (const item of list) {
    const own = words(name(item)).filter((w) => w.length > 2 && !COMMON.test(w))
    const hit = own.filter((w) => said.some((s) => s.startsWith(stem(w)) && s.length <= w.length + 3))
    const score = hit.reduce((n, w) => n + w.length, 0)
    if (score > (best?.score ?? 0)) best = { item, score }
  }
  return best?.item
}

const STOCK = / склад| кампа/
const LEFT = / остал[а-я]* | (за)?кончил[а-я]* | закаж[а-я]* | остат[а-я]* | осталось | есть ли | сколько у нас | хватает| калды| калдык/
const CAME = / пришл[а-я]* | привез[а-я]* | купил[а-я]* | приход[а-я]* | поступил[а-я]* | келди | сатып алдык /
const TOOK = / взял[а-я]* | взят[а-я]* | потратил[а-я]* | израсходова[а-я]* | списа[а-я]* | спиш[а-я]* | жумшадык /

/** Материалы из вопроса: общее начало слова — от четырёх букв («циркония» — «Диск циркониевый», но «виниров» — не «Винт»). */
function stockIn(text: string, stock: readonly StockItem[]): StockItem[] {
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
const itemText = (i: StockItem) => `${i.name} — ${i.qty} ${i.unit}`

/** «Пришло 10 винтов», «взяли 2 диска» → открытая позиция склада с числом. Сохраняет человек. */
function stockDraft(text: string, found: readonly StockItem[]): string | undefined {
  const kind = TOOK.test(text) ? 'OUT' : CAME.test(text) || (WRITE.test(text) && STOCK.test(text)) ? 'IN' : undefined
  if (!kind || / сколько | канча /.test(text) || found.length !== 1) return undefined
  // Число из названия («M1.6», «A2») — не количество
  const qty = / (\d{1,5}) /.exec(text)?.[1]
  return `#/stock?item=${found[0]!.id}&kind=${kind}${qty ? `&qty=${qty}` : ''}`
}

const WEEKDAYS: readonly RegExp[] = [/ (в |к |до )?(воскресень[а-я]*|жекшемби[а-я]*) /, / (в |к |до )?(понедельник[а-я]*|дүйшөмбү[а-яө]*) /, / (во |в |ко |до )?(вторник[а-я]*|шейшемби[а-я]*) /, / (в |к |до )?(сред[ауые]|шаршемби[а-я]*) /,
  / (в |к |до )?(четверг[а-я]*|бейшемби[а-я]*) /, / (в |к |до )?(пятниц[а-я]*|жумага|жума күнү) /, / (в |к |до )?(суббот[а-я]*|ишемби[а-я]*) /]
const MONTHS: readonly RegExp[] = [/янв/, /фев/, /мар/, /апр/, /ма[йя]/, /июн/, /июл/, /авг/, /сен/, /окт/, /ноя/, /дек/]

/** День из фразы и фраза без него: «к 5 января» не должно стать пятым зубом. */
export function askedDay(text: string, today: string): { day?: string; rest: string } {
  const cut = (m: RegExpExecArray, day: string) => ({ day, rest: text.replace(m[0], ' ') })
  let m = / (к |на |до )?(послезавтра|бүрсүгүнү[а-я]*) /.exec(text)
  if (m) return cut(m, addDays(today, 2))
  m = / (к |на |до )?(завтра|завтрашн[а-я]*|эртең[а-я]*) /.exec(text)
  if (m) return cut(m, addDays(today, 1))
  m = / (к |на |до )?(сегодня|сегодняшн[а-я]*|бүгүн[а-яү]*) /.exec(text)
  if (m) return cut(m, today)
  m = / через (\d{1,2}|один|два|три|четыре|пять|неделю) ?(дн[а-я]*|день)? /.exec(text)
  if (m) return cut(m, addDays(today, { один: 1, два: 2, три: 3, четыре: 4, пять: 5, неделю: 7 }[m[1]!] ?? Number(m[1])))
  m = / (к |на |до )?(\d{1,2})(-?го)? (янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)[а-я]* /.exec(text)
  if (m) {
    const month = MONTHS.findIndex((x) => x.test(m![4]!)) + 1
    const of = (year: number) => `${year}-${String(month).padStart(2, '0')}-${m![2]!.padStart(2, '0')}`
    const year = Number(today.slice(0, 4))
    const day = of(year)
    // Февраль 31-го не бывает: такую дату не подставляем
    if (new Date(`${day}T00:00:00Z`).getUTCDate() === Number(m[2])) return cut(m, day < addDays(today, -60) ? of(year + 1) : day)
  }
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  for (const [i, re] of WEEKDAYS.entries()) {
    m = re.exec(text)
    if (m) return cut(m, addDays(today, (i - weekday + 7) % 7))
  }
  return { rest: text }
}

const LATIN: Record<string, string> = { а: 'A', в: 'B', б: 'B', с: 'C', ц: 'C', д: 'D', a: 'A', b: 'B', c: 'C', d: 'D' }
/** Обычные работы, если в прайсе такой нет. */
const KINDS: readonly [RegExp, string][] = [[/ коронк/, 'Коронка'], [/ мост/, 'Мост'], [/ винир/, 'Винир'], [/ вкладк/, 'Вкладка'], [/ протез/, 'Протез'], [/ кап[ауыеп]/, 'Капа'], [/ ретейнер/, 'Ретейнер'], [/ абатмент/, 'Абатмент']]

const kindIn = (text: string) => KINDS.find(([re]) => re.test(text))
/** Ни у кого в работе: «что не раздали», «без техника». */
const NOBODY = / без техник[а-я]* | никто не дел| не раздал| не раздан| нераспредел| не назначен| ээсиз /
/** Тема списка — словами, которыми её можно спросить снова. */
const TOPIC: Partial<Record<string, string>> = { unread: 'сообщения', late: 'просрочено', ready: 'готово', fresh: 'новые', rework: 'переделки', fitting: 'примерка', nobody: 'без техника' }
const MONTH_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** «Запиши заказ для Улыбки: коронка 36, цвет A2, к пятнице» → адрес заполненной формы. Сохраняет человек. */
export function orderDraftHref(text: string, own: Own, today: string): string {
  const { day, rest } = askedDay(plain(text), today)
  const q = new URLSearchParams()
  const client = named(rest, own.clients, (c) => c.name)
  if (client) q.set('client', String(client.id))
  let left = rest
  const shade = / (?:цвет[а-я]* |түсү )?(bl|бл|[abcdабвсцд]) ?([1-4](?:[.,]5)?) /.exec(left)
  if (shade) {
    q.set('shade', (/^(bl|бл)$/.test(shade[1]!) ? 'BL' : LATIN[shade[1]!]!) + shade[2]!.replace(',', '.'))
    left = left.replace(shade[0], ' ')
  }
  const row = named(left, own.prices, (p) => p.name)
  const kind = KINDS.find(([re]) => re.test(left))
  const work = row && (!kind || kind[0].test(plain(row.name))) ? row.name : kind?.[1]
  if (work) q.set('work', work)
  const teeth = [...new Set(teethOf(left))]
  if (teeth.length) q.set('teeth', teeth.join(', '))
  if (day && day >= today) q.set('due', day)
  return `#/orders/new${q.size ? `?${q}` : ''}`
}

/** «Улыбка заплатила 5000», «получили от Арчи 12 тысяч» — оплата, а не вопрос о долге. */
const PAID = / (за|о)плат(ил[аио]?|у)? | внес(ла|ли)? | перевел[аи]? | перечислил[аи]? | получил[аи]? от | дал[аи]? | отдал[аи]? | төлөд[а-яү]* | төлөм /
const NOT_PAID = / не | сколько | кто | канча | ким | почему | когда /

/** Сумма из фразы: «5000», «5 000», «5 тысяч», «5 тыс». Мелкие числа — не деньги. */
function sumIn(text: string): number | undefined {
  const k = / (\d{1,3})(?:[.,](\d))? ?(?:тысяч[а-я]*|тыс|миң) /.exec(text)
  if (k) return Number(k[1]) * 1000 + Number(k[2] ?? 0) * 100
  const n = / (\d{1,3}(?:[ .]\d{3})+|\d{3,7}) /.exec(text)
  return n ? Number(n[1]!.replace(/[ .]/g, '')) : undefined
}

/** Что просят сделать с заказом: «заказ 5 готов», «отдали пятый», «прими 24». */
const STEPS: readonly [RegExp, OwnStatus][] = [
  [/ отдал[аи]? | отдан[аыо]? | отдать | отгруз| забрал[аи]? | отправил[аи]? | берилди | бердик /, 'SHIPPED'],
  [/ примерк| ченөө/, 'FITTING_READY'],
  [/ готов[а-я]* | доделал[аи]? | закончил[аи]? | даяр /, 'DONE'],
  [/ начал[аи]? | в работу | баштадык /, 'IN_WORK'],
  [/ прими | принять | принимаю | приняли | кабыл /, 'ACCEPTED'],
]

const WRITE = /( запиш[а-я]*| запис(ать|ываем)| добав[а-я]*| созда[а-я]*| оформ[а-я]*| внес[а-я]*| жаз(ып)?[а-я]* )/
const NEW_ORDER = /^ (новый (заказ|наряд)|заказ жаз|жаңы заказ) /

/**
 * Вопрос с учётом прошлого: «а у Белого клыка?» — та же тема о другой клинике, «а просрочено?» — другая тема о той же.
 * Сказано полностью — прошлое не мешает.
 */
export function answer(question: string, world: AskWorld, last?: AskAnswer): AskAnswer {
  const now = answerOne(question, world)
  if (now.go || !last || !/^ (а|и|ну а|ал эми) /.test(plain(question))) return now
  const again = !now.topic && now.about && last.topic ? `${last.topic} ${now.about}` : !now.about && now.topic && last.about ? `${now.topic} ${last.about}` : undefined
  return again ? answerOne(again, world) : now
}

function answerOne(question: string, world: AskWorld): AskAnswer {
  const { lang, own, techs, today, money } = world
  const t = askText(lang)
  const text = plain(question)
  if (!text.trim()) return { say: t('intro'), unknown: true }
  const talk = chat(text, lang)
  if (talk) return talk
  // «Как добавить техника», «где поменять цену» — что нажать в самом кабинете
  const how = help(text, world)
  if (how) return how
  // Оплату вписываем в карточку клиники: сохраняет человек
  const som = PAID.test(text) && !NOT_PAID.test(text) ? sumIn(text) : undefined
  const payer = som && named(text, own.clients, (c) => c.name)
  if (payer) return money ? { say: t('toPay'), go: `${ownClinicHref(payer.id)}?pay=${som}` } : { say: t('noMoney') }
  const items = stockIn(text, world.stock ?? [])
  const bench = workshop(text, items, world)
  if (bench) return bench
  const toItem = stockDraft(text, items)
  if (toItem) return { say: t('toStockForm'), go: toItem }
  if (STOCK.test(text) && WRITE.test(text)) return { say: t('toStockForm'), go: '#/stock' }
  // «Открой прайс», «как добавить техника», «запиши расход» — раздел, а не новый заказ
  const page = section(text, world)
  if (page) return page
  if (WRITE.test(text) || NEW_ORDER.test(text)) return { say: t('toForm'), go: orderDraftHref(question, own, today) }

  const active = world.works.filter(making)
  const { day, rest } = askedDay(text, today)
  const orders = (href: string) => ({ href, label: t('toOrders') })

  const to = STEPS.find(([re]) => re.test(text))?.[1]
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

  if (/ сводк| итог| обстанов| как (у нас )?дела | что (у нас )?(нового|происходит) | кандай абал /.test(text)) {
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
