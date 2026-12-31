import { somText } from '../../lib/time'
import { appText } from './labAppTexts'
import type { AskAnswer, AskWorld } from './labAsk'
import { askText } from './labAskTexts'
import { heard, KINDS, named, plain, words } from './labAskWords'
import type { Own } from './labData'
import type { OwnClient } from './labOwnTexts'
import { clinicPricesHref, ownClinicHref } from './labRoute'

/**
 * «Альтрон» лаборатории о прайсе: сколько стоит (клинике — её цена), сколько выйдет за несколько, за сколько дней делаем и делаем ли
 * вообще. Отвечает только по своему «Прайсу».
 */
type Price = Own['prices'][number]

export const COSTS = / баалар[а-я]* | стоит | стоят | сколько (?:будет|выйдет|выходит) | посчита[а-я]* | цен[а-я]* | почем | расценк[а-я]* | берем за | сколько за | баасы | канча турат /
const HOW_LONG = / (?:за сколько дней|за какое время|сколько дней|сколько времени|как(?:ой|ие) срок[а-я]*|срок[а-я]* изготовления|как быстро|как долго|канча күндө|канча күн|канча убакыт[а-я]*) /
const DO_WE = / (?:делаем|делаете|изготавлива(?:ем|ете)|выполняем|жасайбыз|жасайбызбы|жасайсызбы) | есть ли у нас /

/** Цена для клиники: своя, если о ней договорились, иначе из прайса. */
const priceFor = (client: OwnClient | undefined, p: Price) => client?.prices.find((x) => x.priceId === p.id)?.som ?? p.priceSom

/** Строки прайса, о которых речь: «коронка циркониевая» — одна, «коронка» — все коронки, «винир и коронка» — по паре на каждую. */
function pick(rest: string, prices: readonly Price[]) {
  const kinds = KINDS.filter(([re]) => re.test(rest))
  const best = named(rest, prices, (p) => p.name)
  const rows = prices.filter((p) => kinds.length ? kinds.some(([re]) => re.test(plain(p.name))) : p === best)
  const exact = rows.filter((p) => words(p.name).filter((w) => w.length > 3 && !kinds.some(([re]) => re.test(` ${w} `))).some((w) => heard(words(rest), w)))
  const shown = kinds.length > 1 ? kinds.flatMap(([re]) => rows.filter((p) => re.test(plain(p.name))).slice(0, 2)) : (exact.length ? exact : rows).slice(0, 4)
  return { shown, asked: kinds.length > 0 || best != null, what: kinds[0]?.[1] }
}

/** «Скинь прайс Улыбке»: письмо пишет человек — кнопкой со страницы клиники. */
export function sendPrices(text: string, { lang, own }: AskWorld): AskAnswer | undefined {
  if (!/ (?:скинь|скиньте|отправь|отправьте|пошли|пришли|вышли|жөнөт) .*(?:прайс|цены)| прайс[а-я]* .*(?:скинь|отправ|жөнөт)/.test(text)) return undefined
  const t = askText(lang)
  const to = named(text, own.clients, (c) => c.name)
  return { say: to ? t('sendPrice', { who: to.name }) : t('sendPriceAny'), link: to ? { href: ownClinicHref(to.id), label: to.name } : { href: '#/clinics', label: appText(lang)('clinics') } }
}

/** rest — вопрос без слов о дне. about — назвали клинику: срок и «делаем ли» тогда об её заказах, а не о прайсе. */
export function prices(text: string, rest: string, { client, about }: { client?: OwnClient; about: boolean }, { lang, own, money }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const link = money ? { href: '#/prices', label: t('toPrices') } : undefined
  const { shown, asked, what } = pick(rest, own.prices)
  const text1 = (p: Price) => { const som = priceFor(client, p); return money ? `${p.name} — ${som == null ? t('noPrice') : somText(som)}` : p.name }

  // «За сколько дней делаем коронку» — срок из прайса; без названия работы это вопрос не о прайсе
  if (HOW_LONG.test(text) && asked && !about && !/\d/.test(rest)) {
    const rows = shown.filter((p) => p.days)
    return { say: rows.length ? rows.map((p) => t('daysRow', { work: p.name, n: p.days! })).join('; ') : t('daysNone'), link }
  }
  // «Делаем ли мы виниры», «какие работы мы делаем»
  if (DO_WE.test(text) && !about && !/ (?:сейчас|сегодня|завтра|в работе|бүгүн|азыр|эртең) /.test(text) && (asked || / (?:что|какие|эмне|кандай) .*(?:работ|жумуш|делаем|делаете|жасай)/.test(text))) {
    if (asked) return { say: shown.length ? t('weDo', { list: shown.map(text1).join('; ') }) : t('weDoNot', { what: what! }), link }
    return { say: own.prices.length ? t('weDoAll', { n: own.prices.length, list: own.prices.slice(0, 6).map((p) => p.name).join(', ') }) : t('priceEmpty'), link }
  }

  if (!COSTS.test(text) && !(what && / сколько $/.test(rest))) return undefined
  if (!money) return { say: t('noMoney') }
  // «Какие у нас цены», «цены для Улыбки» — без названия работы: несколько строк и весь прайс кнопкой
  const listed = own.prices.filter((p) => p.priceSom != null).slice(0, 4)
  if (!asked && (client || / (?:какие|наши|все|весь|у нас|биздин) (?:\S+ )?(?:цены|расценки|прайс|баалар[а-я]*) | баалар[а-я]* (?:кандай|канча) |^ (?:цены|баалар) $/.test(text)))
    return { say: !listed.length ? t('priceEmpty') : t(client || own.prices.length <= listed.length ? 'priceOf' : 'priceAll', { who: client?.name ?? t('toPrices'), list: listed.map(text1).join('; ') }), link: client ? { href: clinicPricesHref(client.id), label: client.name } : link }
  if (!shown.length) return { say: t('priceNone'), link }
  const who = client ? `${client.name}: ` : ''
  // «Сколько будет три циркониевые коронки»
  const many = Number(/ (\d{1,2})(?= (?!зуб))/.exec(rest)?.[1] ?? 0)
  const each = shown.length === 1 ? priceFor(client, shown[0]!) : undefined
  if (each != null && many > 1 && many <= 32) return { say: who + t('timesPrice', { n: many, work: shown[0]!.name, som: somText(each * many) }), link }
  return { say: `${who}${shown.map(text1).join('; ')}.`, link }
}
