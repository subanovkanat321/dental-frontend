import { addDays, somText } from '../../lib/time'
import type { AskWorld } from './labAsk'
import { answerOf, asWritten, asks, capital, dayName, orders, saidNumbers, type Category, type DealOf, type Doing } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { askedDay, closest, kindIn, plain, sumIn, withoutSum, words } from './labAskWords'
import { unpaid, type Tech } from './labData'
import { CATEGORIES, moneyText } from './labMoneyTexts'
import { debtorsOf, rest, type OwnClient } from './labOwnTexts'
import { clinicPricesHref, ownClinicHref, techHref } from './labRoute'
import { monthText } from './labTeamTexts'

/** Дела Альтрона про деньги: расход, оплата клиники, выплата технику, цена в прайсе. Что говорим — labAskDoTexts, кто делает — labAskRun. */

/** Просто число ответом: «50» на «Сколько?». */
export const bareNumber = (text: string): number | undefined => { const m = /^ (\d{1,7}) (?:сом[а-я]* )?$/.exec(text); return m ? Number(m[1]) : undefined }

/** На что ушло — по словам. Порядок важен: «фрезерный станок» — оборудование, «фрезы» — материалы. */
const CATEGORY: readonly [RegExp, Category][] = [
  [/ (аренд|ижара|помещени)/, 'RENT'],
  [/ (налог|патент|соцфонд|салык)/, 'TAX'],
  [/ (оборудован|жабдуу|станок|станк|фрезер|компрессор|сканер|принтер|микромотор|наконечник|ремонт|запчаст|инструмент)| печ[ьи] | печк/, 'EQUIPMENT'],
  [/ (доставк|жеткир|такси|курьер|бензин|солярк|топлив|проезд|маршрутк|яндекс)| дорог[уаи] /, 'DELIVERY'],
  [/ (материал|гипс|воск|диск|циркон|металл|керамик|полир|пластмасс|акрил|порошо?к|смол|глазур|кобальт|титан|винт|абатмент|аналог|изоляц|артикулятор|перчат|паст[аыу]|масс[аыу]|щетк|калып|слепочн|альгинат|силикон|фотополимер|блок[иов]* )| фрез[аыу]? | бор[ыов]* | песок | песк[аеу] | лак[аиу]? /, 'MATERIALS'],
]
const categoryIn = (text: string) => CATEGORY.find(([re]) => re.test(text))?.[1]
/** Само название раздела расходов: «аренда» — не комментарий, а «такси» — комментарий к «Доставке». */
const JUST_CATEGORY = /^(?:аренд[а-я]*|ижара[а-я]*|налог[а-я]*|салык[а-я]*|оборудовани[а-я]*|доставк[а-я]*|материал[а-я]*|друг[а-я]*|жабдуу[а-я]*|жеткирүү[а-яүө]*|башка|прочее|разное|помещени[а-я]*)$/

/** «Гипс 300», «цирконий 2000» — может быть и склад, и цена: одного слова мало. */
const STOCKED = / (?:материал|гипс|воск|диск|циркон|металл|керамик|титан|винт|абатмент|аналог|блок|фрез|печ|зуб|коронк)/
const SPENT = / (?:минус|расход[а-я]*|потрат[а-я]*|истрат[а-я]*|купил[аи]?|закупил[аи]?|покупал[аи]?|ушло|чыгым[а-яөүң]*|кетти|короттук|жумшадык|жумшадым|сатып алд[а-яөүң]*) /
const BOUGHT = / (?:купил[аи]?|закупил[аи]?|сатып алд[а-яөүң]*) /
const PAID_FOR = / (?:оплат[а-я]*|заплат[а-я]*|отдал[аи]?|внес(?:ла|ли)?|төлөд[а-яөүң]*) /
/** Слова самой просьбы: в комментарий к расходу не идут. */
const NOISE = /^(?:расход[а-я]*|запиш[а-я]*|запис[а-я]*|добав[а-я]*|внес[а-я]*|впиш[а-я]*|отмет[а-я]*|потрат[а-я]*|истрат[а-я]*|купил[аи]?|закупил[аи]?|покупал[аи]?|оплат[а-я]*|заплат[а-я]*|отдал[аи]?|ушло|на|за|в|во|из|по|для|и|мы|я|мне|нам|это|еще|сом[а-я]*|руб[а-я]*|чыгым[а-яөүң]*|кетти|короттук|жумшадык|жумшадым|жаз[а-я]*|кой|сатып|алд[а-яөүң]*|төлөд[а-яөүң]*|болду|стоил[аои]?|вышло|обош[а-я]*|только|сумма|сумму|сумм[а-я]*|деньги|денег|касс[а-я]*|из|что|чтобы|мен|биз|минус|наличн[а-я]*|картой|налом)$/

function noteIn(said: string, raw: string): string | undefined {
  const kept = words(said).filter((w) => !NOISE.test(w) && !/^\d+$/.test(w))
  if (!kept.length || kept.every((w) => JUST_CATEGORY.test(w))) return undefined
  return capital(asWritten(raw, kept.join(' ')) || kept.join(' ')).slice(0, 100)
}

/**
 * «Заплатил за свет 2300», «оплатили интернет» — платили мы: глагол впереди и сказано, за что. «Ромашка заплатила 5000» — оплата клиники, которой нет
 * в списке: расходом её не записываем.
 */
const wePaid = (text: string, raw: string, known: boolean) =>
  / (?:за|на) (?!заказ|наряд|работ|коронк|№|\d)/.test(text) && (known || /^ (?:(?:я|мы|уже|еще) )*(?:о|за)плат/.test(text)) || known && / (?:аренд|налог|патент|ижара|салык|доставк|курьеру|таксист|водител)/.test(text)
  || /^ (?:(?:я|мы|уже|еще) )*оплатил[аи]? (?!заказ|наряд|работ|№|\d)[а-я]{3,}/.test(text) && !/\s[А-ЯЁӨҮҢ«]/.test(raw)

/** Расход — не позже сегодня и не старше года: так примет сервер. */
const spentDay = (day: string | undefined, today: string) => day && day <= today && day >= addDays(today, -365) ? day : undefined

export const expense: Doing<'expense'> = {
  hear(said, world) {
    const { text, raw } = said
    if (asks(said)) return undefined
    const som = sumIn(text)
    const { day, rest: left } = askedDay(withoutSum(text), world.today)
    const category = categoryIn(left)
    const spent = SPENT.test(text) || (PAID_FOR.test(text) && wePaid(left, raw, Boolean(category)) && !closest(left, world.own.clients, (c) => c.name).length && !closest(left, world.techs, (x) => x.name).length)
    // «Такси 300», «аренда 20 000»: раздел и сумма — больше ничего и не надо
    const brief = som != null && category != null && words(left).length <= 2 && !STOCKED.test(left)
    if (!spent && !brief || (!som && !orders(text) && !BOUGHT.test(text))) return undefined
    if (!som && BOUGHT.test(text) && !noteIn(left, raw)) return undefined
    const note = noteIn(left, raw)
    return { kind: 'expense', som, category: category ?? (note ? 'OTHER' : undefined), note, day: spentDay(day, world.today) }
  },
  more(deal, { text, raw }, world) {
    const said = answerOf(text)
    const som = sumIn(said) ?? (deal.som ? undefined : bareNumber(said))
    const { day, rest: left } = askedDay(withoutSum(said), world.today)
    const category = categoryIn(left) ?? CATEGORIES.find((c) => plain(moneyText(world.lang)(c)).trim() === left.trim())
    // «На что?» — «гипс»: всё, что назвали, и есть ответ; а когда уже готово — только то, что узнали
    const note = !deal.category || category ? noteIn(left, raw) : undefined
    if (som == null && !spentDay(day, world.today) && !category && !note) return undefined
    return { ...deal, som: som ?? deal.som, day: spentDay(day, world.today) ?? deal.day, category: category ?? deal.category ?? (note ? 'OTHER' : undefined), note: note ?? (category ? undefined : deal.note) }
  },
  show(deal, { lang, today }) {
    const t = doText(lang)
    const name = moneyText(lang)
    if (!deal.som) return { deal, say: t('expSum') }
    const som = somText(deal.som)
    if (!deal.category) return { deal, say: t('expWhat', { som }), choices: CATEGORIES.map((category) => ({ label: name(category), deal: { ...deal, category } })) }
    const what = deal.note ? deal.category === 'OTHER' ? deal.note : `${deal.note} (${name(deal.category).toLowerCase()})` : name(deal.category)
    return { deal, say: t('expOk', { som, what, day: dayName(lang, deal.day ?? today, today, t) }), ok: t('yesWrite') }
  },
}

/** «Улыбка заплатила 5000», «получили от Арчи 12 тысяч» — оплата, а не вопрос о долге. */
const PAID = / (?:(?:за|о)плат(?:ил[аио]?|у|а|ы)?|оплачен[аоы]?|внес(?:ла|ли)?|перевел[аи]?|перевод|перечислил[аи]?|(?:за|с)?кинул[аи]?|закр(?:ой|ойте|ыть) долг|оплаченн[а-я]*|получил[аи]?|получен[аоы]?|принесл?[аи]?|дал[аи]?|отдал[аи]?|пришл[аои]|рассчитал[а-я]*|расплатил[а-я]*|погасил[аи]?|закрыл[аи]?|прими|принял[аи]?|төлөд[а-яү]*|төлөм[а-яөүн]*|берди|которду|алдык|алдым) /
const NOT_PAID = / (?:отмен[а-я]*|верн(?:и|ите|уть)|удали[а-я]*|жокко чыгар[а-я]*|не|кто|ким|почему|когда|эмес) /
/** Без суммы: «рассчиталась», «закрыла долг», «оплатила всё». */
const ALL = / (?:рассчитал[а-я]*|расплатил[а-я]*|погасил[аи]?|закр(?:ой|ойте|ыть|ыл|ыла|ыли) долг|долг закрыл[аи]?|весь долг|полностью|целиком|все|баарын|толук|карызын жапты) /
/** Одно «дала» или «получили» без суммы — ещё не оплата. */
const VAGUE = / (?:дал[аи]?|отдал[аи]?|получил[аи]?|получен[аоы]?|принесл?[аи]?|пришл[аои]|берди|алдык|алдым|прими|принял[аи]?|закрыл[аи]?) /
const MONEY = / (?:оплат[а-я]*|плат[а-я]*|деньг[а-я]*|денег|долг[а-я]*|сом[а-я]*|төлөм[а-яөүн]*|акча[а-я]*) /

export const pay: Doing<'pay'> = {
  hear(said, world) {
    const { text } = said
    if (!PAID.test(text) || NOT_PAID.test(text) || asks(said)) return undefined
    const som = sumIn(text)
    const left = withoutSum(text)
    const { own, works, lang } = world
    const number = saidNumbers(left)[0]
    const about = closest(left, own.clients, (c) => c.name)
    if (number != null && !/ (?:начал|готов|отдал[аи]? заказ)/.test(text)) {
      const o = own.orders.filter((x) => x.number === number && (!about.length || about.some((c) => c.id === x.clientId)))
      if (o.length) return MONEY.test(text) || /оплач|плат|төлө/.test(text) ? { kind: 'pay', orderId: o[0]!.id, som } : undefined
    }
    if (!som && !ALL.test(text) && VAGUE.test(text) && !MONEY.test(text)) return undefined
    if (!about.length) {
      // Клиника шлёт наряды из Tish: её оплату лаборатория здесь не ведёт
      const tish = closest(left, works.filter((w) => w.labId != null), (w) => w.clinic)[0]
      if (tish && (som || MONEY.test(text))) return { say: doText(lang)('payTish', { who: tish.clinic }), link: { href: tish.clinicHref, label: tish.clinic } }
      // «Заплатили 5000» — кто-то из клиник: спросим, кто
      if (!(orders(text) && MONEY.test(text)) && !/^ (?:оплата|төлөм) /.test(text) && !(som && /^ (?:нам )?(?:(?:о|за)платили|перевели|перечислили|(?:за|с)кинули|внесли) (?:сом[а-я]* )?(?:за (?:работ[а-я]*|заказ[а-я]*|коронк[а-я]*|мост[а-я]*|винир[а-я]*|протез[а-я]*|вкладк[а-я]*|кап[а-я]*) )?$/.test(left))) return undefined
    }
    return { kind: 'pay', clientId: about.length === 1 ? about[0]!.id : undefined, som, all: !som && ALL.test(text) || undefined }
  },
  more(deal, { text }, { own }) {
    const said = answerOf(text)
    const som = sumIn(said) ?? bareNumber(said)
    const all = !som && (ALL.test(said) || / (?:весь|всю|всё) /.test(said)) || undefined
    const client = closest(withoutSum(said), own.clients, (c) => c.name)
    const number = saidNumbers(withoutSum(said))[0]
    const order = number == null ? undefined : own.orders.find((o) => o.number === number)
    if (!som && !all && client.length !== 1 && !order) return undefined
    return { ...deal, som: som ?? (all ? undefined : deal.som), all: all ?? (som ? undefined : deal.all), clientId: client.length === 1 ? client[0]!.id : deal.clientId, orderId: order?.id ?? (client.length ? undefined : deal.orderId) }
  },
  show(deal, { lang, own }) {
    const t = doText(lang)
    const order = own.orders.find((o) => o.id === deal.orderId)
    const client = own.clients.find((c) => c.id === (order?.clientId ?? deal.clientId))
    if (!client) {
      const who = [...debtorsOf(own.clients)].sort((a, b) => b.dueSom - a.dueSom).slice(0, 5)
      return { deal, say: t('payWho'), choices: who.map((c) => ({ label: c.name, deal: { ...deal, clientId: c.id } })) }
    }
    const href = ownClinicHref(client.id)
    if (order) {
      const left = rest(order)
      if (order.priceSom == null) return { say: t('payOrderNoPrice', { n: order.number }), link: { href: `#/orders/own/${order.id}/edit`, label: t('form') } }
      if (left <= 0) return { say: t('payOrderPaid', { n: order.number }) }
      const som = Math.min(deal.som ?? left, left)
      const more = deal.som != null && deal.som > left
      return { deal: { ...deal, som }, say: more ? t('payOver', { who: client.name, max: somText(left), som: somText(left) }) : t('payOrderOk', { n: order.number, who: client.name, som: somText(som) }), ok: t('yesWrite') }
    }
    const max = unpaid(own, client.id)
    if (max <= 0) return { say: t('payNone', { who: client.name }), link: { href, label: client.name } }
    const som = deal.all ? client.dueSom || max : deal.som
    const form = `${href}?pay=${som ?? client.dueSom}`
    if (!som) {
      return { deal, say: t('paySum', { who: client.name }), form, choices: [...(client.dueSom > 0 ? [{ label: t('payAll', { som: somText(client.dueSom) }), deal: { ...deal, som: client.dueSom } }] : []),
        ...(max !== client.dueSom ? [{ label: t('payAhead', { som: somText(max) }), deal: { ...deal, som: max } }] : [])] }
    }
    if (som > max) return { deal: { ...deal, som: max, all: undefined }, say: t('payOver', { who: client.name, max: somText(max), som: somText(max) }), ok: t('yesWrite'), form: `${href}?pay=${max}` }
    return { deal: { ...deal, som, all: undefined }, say: t('payOk', { who: client.name, som: somText(som), left: payLeft(client, som, t) }), ok: t('yesWrite'), form }
  },
}
/** Что останется после оплаты: сначала закрываются сданные работы, поэтому долг меньше ровно на сумму. */
export const payLeft = (client: OwnClient, som: number, t: ReturnType<typeof doText>) => client.dueSom > som ? t('payLeft', { som: somText(client.dueSom - som) }) : t('payClear')

const PAYOUT = / (?:выплат[а-я]*|заплат[а-я]*|рассчита[а-я]*|зарплат[а-я]*|аванс[а-я]*|преми[а-я]*|бонус[а-я]*|оклад[а-я]*|получк[а-я]*|айлык[а-яөүң]*|сыйлык[а-яөүң]*|акы(?:сын|ны)|төлө[а-яөүң]*) /
const GAVE = / (?:дал[аи]?|дай|дайте|выдал[аи]?|выда[йт][а-я]*|отдал[аи]?|отда[йт][а-я]*|перевел[аи]?|перевести|бердим|бердик|бер) /
const whatOf = (text: string): DealOf<'payout'>['what'] | undefined => / аванс/.test(text) ? 'ADVANCE' : / (?:преми|бонус|сыйлык)/.test(text) ? 'BONUS' : / (?:оклад|айлык)/.test(text) ? 'SALARY' : undefined
export const isStaff = (t: Pick<Tech, 'role'>) => t.role === 'ADMIN' || t.role === 'MANAGER'

export const payout: Doing<'payout'> = {
  hear(said, world) {
    const { text } = said
    const gave = GAVE.test(text)
    if ((!PAYOUT.test(text) && !gave) || NOT_PAID.test(text) || asks(said)) return undefined
    const som = sumIn(text)
    const left = withoutSum(text)
    // «Аванс от Улыбки», «Улыбка заплатила» — это клиника
    if (closest(left, world.own.clients, (c) => c.name).length || / получил[аи]? | получен/.test(text)) return undefined
    const who = closest(left, world.techs, (x) => x.name)
    const what = whatOf(text)
    // «Отдай Азамату 5» — заказ, «отдай Азамату 5000» — деньги
    if (!PAYOUT.test(text) && !(som && who.length && !world.works.some((w) => w.number === som && !/ сом| тысяч| тыс | миң /.test(text)))) return undefined
    if (!who.length && !what && !/ (?:техник[а-я]*|курьер[а-я]*|сотрудник[а-я]*) /.test(text) && !(orders(text) && / (?:выплат|зарплат|получк)/.test(text))) return undefined
    // «Выплати всем» — по одному: у каждого своя сумма и свой аванс
    if (!who.length && / (?:техникам|всем|сотрудникам|баарына) /.test(text) && !orders(text)) return undefined
    return { kind: 'payout', techId: who.length === 1 ? who[0]!.id : undefined, what: what ?? 'ALL', som }
  },
  more(deal, { text }, { techs }) {
    const said = answerOf(text)
    const som = sumIn(said) ?? bareNumber(said)
    const who = closest(withoutSum(said), techs, (x) => x.name)
    const what = whatOf(said) ?? (/ (?:все|всю|полностью|баарын) /.test(said) ? 'ALL' : undefined)
    if (!som && who.length !== 1 && !what) return undefined
    return { ...deal, som: som ?? (what && what !== deal.what ? undefined : deal.som), techId: who.length === 1 ? who[0]!.id : deal.techId, what: what ?? deal.what, held: undefined, month: undefined }
  },
  show(deal, { lang, techs, owner, setup, today, extra }) {
    const t = doText(lang)
    if (!setup) return { say: t('noSetup') }
    const tech = techs.find((x) => x.id === deal.techId)
    if (!tech) return { deal, say: t('outWho'), choices: techs.filter((x) => owner || !isStaff(x)).slice(0, 8).map((x) => ({ label: x.name, deal: { ...deal, techId: x.id } })) }
    const link = { href: techHref(tech.id), label: tech.name }
    const who = tech.name
    if (isStaff(tech) && !owner) return { say: t('outStaff') }
    if (deal.what === 'ADVANCE' || deal.what === 'BONUS') {
      return deal.som ? { deal, say: t('outOk', { who, what: t(deal.what), som: somText(deal.som) }), ok: t('yesWrite') } : { deal, say: t('outSum', { who }) }
    }
    const need = `/web/l/team/${tech.id}`
    const page = extra?.[need] as { salaryMonths: string[]; advanceSom: number } | undefined
    if (!page) return { deal, say: t('looking'), need: [need] }
    if (deal.what === 'SALARY') {
      const month = usualMonth(page.salaryMonths, today)
      if (!month) return { say: t('outPaid', { who }), link }
      const som = deal.som ?? tech.salarySom
      if (!som) return { deal, say: t('outSum', { who }) }
      const held = Math.min(som, page.advanceSom)
      const what = t('outMonth', { what: t('SALARY'), month: monthText(lang, month) })
      return { deal: { ...deal, som, held, month }, say: held ? t('outHeld', { who, due: somText(som), held: somText(held), som: somText(som - held) }) : t('outOk', { who, what, som: somText(som) }), ok: t('yesWrite') }
    }
    // Всё начисленное — одной выплатой; назвали другую сумму — это аванс: из начисленного он вычтется сам
    if (deal.som && deal.som !== tech.dueSom) return { deal: { ...deal, what: 'ADVANCE' }, say: t(tech.dueSom ? 'outPart' : 'outNoDue', { who, due: somText(tech.dueSom), som: somText(deal.som) }), ok: t('yesWrite') }
    if (!tech.dueSom) return { say: t('outNone', { who }), link }
    const held = Math.min(tech.dueSom, page.advanceSom)
    const done = { ...deal, som: tech.dueSom, held }
    if (!held) return { deal: done, say: t('outAll', { who, som: somText(tech.dueSom) }), ok: t('yesPay') }
    return held === tech.dueSom ? { deal: done, say: t('outClose', { who, due: somText(tech.dueSom) }), ok: t('yesClose') }
      : { deal: done, say: t('outHeld', { who, due: somText(tech.dueSom), held: somText(held), som: somText(tech.dueSom - held) }), ok: t('yesPay') }
  },
}
/** Оклад платят в начале следующего месяца: до 15-го — за прошлый, дальше — за текущий. */
export function usualMonth(months: readonly string[], today: string): string | undefined {
  const past = months.filter((m) => m < today.slice(0, 7)).at(-1)
  return Number(today.slice(8)) <= 15 && past ? past : months.at(-1)
}

const PRICE = / (?:цен[ауыое][а-я]*|цен|стоит|стоить|стоимост[а-я]*|расценк[а-я]*|прайс[а-я]*|баасы?[а-яөүң]*) /
const SET = / (?:постав[а-я]*|измен[а-я]*|поменя[а-я]*|сдела[а-я]*|подним[а-я]*|подня[а-я]*|сниз[а-я]*|увелич[а-я]*|уменьш[а-я]*|теперь|будет|впиш[а-я]*|запиш[а-я]*|кой|коюп|кыл|кылып|болсун|болот|өзгөрт[а-яөүң]*|көтөр[а-яөүң]*) /

/** Строки прайса, о которых сказали: «коронка циркониевая» — одна, просто «коронка» — все коронки. */
export function pricesIn(text: string, { own }: Pick<AskWorld, 'own'>): number[] {
  const kind = kindIn(text)
  const near = closest(text, own.prices, (p) => p.name)
  const fit = kind ? near.filter((p) => kind[0].test(plain(p.name))) : near
  return (fit.length ? fit : kind ? own.prices.filter((p) => kind[0].test(plain(p.name))) : []).map((p) => p.id)
}

export const price: Doing<'price'> = {
  hear(said, world) {
    const { text } = said
    const off = / (?:скидк|арзандат|жеңилдик)/.test(text)
    if (!PRICE.test(text) && !off && !/ (?:болсун|кылып кой) $/.test(text) || asks(said) || !off && !SET.test(text) && !/ цен[ау] (?:на )?/.test(text)) return undefined
    const som = sumIn(text)
    const left = withoutSum(text)
    const client = closest(left, world.own.clients, (c) => c.name)[0]
    const t = doText(world.lang)
    const from = pricesIn(left, world)
    if (!(off && client) && (off || !from.length || (!som && !orders(text)))) return undefined
    if (client) return { say: t('prClinic'), link: { href: clinicPricesHref(client.id), label: t('prClinicBtn') } }
    return { kind: 'price', from, id: from.length === 1 ? from[0] : undefined, som }
  },
  more(deal, { text }, world) {
    const said = answerOf(text)
    const som = sumIn(said) ?? bareNumber(said)
    const from = pricesIn(withoutSum(said), world)
    if (!som && !from.length) return undefined
    return { ...deal, som: som ?? deal.som, ...(from.length ? { from, id: from.length === 1 ? from[0] : undefined } : {}) }
  },
  show(deal, { lang, own, setup }) {
    const t = doText(lang)
    if (!setup) return { say: t('noSetup') }
    const row = own.prices.find((p) => p.id === deal.id)
    if (!row) return { deal, say: t('prWhich'), choices: own.prices.filter((p) => deal.from.includes(p.id)).slice(0, 8).map((p) => ({ label: p.name, deal: { ...deal, id: p.id } })) }
    if (!deal.som) return { deal, say: t('prSum', { name: row.name }) }
    const som = somText(deal.som)
    if (row.priceSom === deal.som) return { say: t('prSame', { name: row.name, som }) }
    return { deal, say: t('prOk', { name: row.name, was: row.priceSom == null ? t('prNone') : somText(row.priceSom), som }), ok: t('yesChange') }
  },
}
