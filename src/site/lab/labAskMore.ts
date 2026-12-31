import { formatPhone } from '../../lib/phone'
import { addDays, dateOf, somText } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import type { AskAnswer, AskWorld } from './labAsk'
import { askText } from './labAskTexts'
import { making, type Tech, type Work } from './labData'
import { helpText } from './labHelpTexts'
import { rest as unpaid, type OwnClient } from './labOwnTexts'
import { reportText } from './labReportTexts'
import { ownClinicHref, techHref, type LabPageName } from './labRoute'
import { stockText } from './labStockTexts'
import { communityText } from './labCommunityTexts'
import { howTo, howToTech } from './labHowTo'
import { toolText } from './labToolTexts'

/**
 * «Альтрон» лаборатории — всё, что не про сам список заказов: приветствие, «как добавить техника», «открой прайс», сколько
 * заплатить технику, телефон клиники, подробности заказа. Текст сюда приходит уже ровным (plain): маленькие буквы, пробелы по краям.
 */

/** «Привет», «спасибо», «что ты умеешь» — разговор, а не «не понял». */
export function chat(text: string, lang: LinkLang): AskAnswer | undefined {
  const t = askText(lang)
  if (/ (что|чего) (ты )?(умеешь|можешь|знаешь) | ^ помоги | помоги $| о чем (тебя )?(можно )?спрос| эмне кыла аласың| жардам бер/.test(text)) return { say: t('can'), unknown: true }
  if (text.trim().split(' ').length > 4 || /\d/.test(text)) return undefined
  if (/^ (привет[а-я]*|здравствуй[а-я]*|добр(ое|ый|ой) (утро|день|вечер|ночи)|салам[а-я]*|саламатсызбы[а-я]*|ассалам[а-я]*|кутман [а-яөү]*) /.test(text)) return { say: t('hello'), unknown: true }
  if (/^ (большое )?(спасибо|благодарю|рахмат|чоң рахмат|молодец|супер|отлично|хорошо|понятно|ясно|ладно|ок|окей|макул) /.test(text)) return { say: t('welcome') }
  return undefined
}

/** Раздел — словами, которыми его называют. Порядок важен: «расходы на материалы» — это деньги, а не склад. */
const SECTIONS: readonly [RegExp, LabPageName, (lang: LinkLang) => string][] = [
  [/^(отчет|статистик|аналитик)/, 'reports', (l) => reportText(l)('title')], [/^(расход|касс|деньг|прибыл|оплат|финанс|акча|чыгым)/, 'money', (l) => appText(l)('money')],
  [/^(прайс|цен[аыу]|цену|расценк|баа)/, 'prices', (l) => appText(l)('prices')], [/^(склад|материал|остатк|кампа)/, 'stock', (l) => stockText(l)('title')],
  [/^(техник|сотрудник|курьер|зарплат|ставк|кызматкер)/, 'team', (l) => appText(l)('team')], [/^(клиник|клиент)/, 'clinics', (l) => appText(l)('clinics')],
  [/^(сайт|страниц)/, 'page', (l) => appText(l)('myPage')], [/^(настройк|уведомлени|язык|жөндөө)/, 'settings', (l) => appText(l)('settings')], [/^сообществ/, 'community', (l) => communityText(l)('title')],
  [/^(инструкци|помощь|справк|обучени)/, 'help', (l) => helpText(l)('title')], [/^(заказ|наряд)/, 'orders', (l) => appText(l)('orders')], [/^табло/, 'wall', (l) => appText(l)('wall')],
  [/^(инструмент|калькулятор|печ[ьи]$|куралдар|эсептегич|меш$)/, 'tools', (l) => toolText(l)('title')],
]
/** Как раздел называется на экране. */
const pageName = (lang: LinkLang) => (page: LabPageName) => SECTIONS.find((s) => s[1] === page)?.[2](lang) ?? appText(lang)(page === 'earned' ? 'earned' : 'mine')
const OPEN = /^(открой|открыть|покажи|перейди|зайди|ач|ачып|көрсөт)$/
const FILL = /^(мне|раздел|страницу|мою|мои|мой|моя|весь|все|наш|наши|в|на|за|этот|месяц|пожалуйста|альтрон|бер)$/

/** «Как добавить техника» — что нажать и кнопка в раздел. */
export const help = (text: string, { lang, money }: Pick<AskWorld, 'lang' | 'money'>) => howTo(text, lang, money, pageName(lang))

export const helpTech = (text: string, lang: LinkLang) => howToTech(text, lang, pageName(lang))

/** «Открой прайс» — сразу туда; «как поменять цену», «где записать расход» — в каком это разделе. */
export function section(text: string, { lang, money }: Pick<AskWorld, 'lang' | 'money'>): AskAnswer | undefined {
  const said = text.trim().split(' ')
  const where = SECTIONS.find(([re]) => said.some((w) => re.test(w)))
  if (!where) return undefined
  const [re, page, title] = where
  const label = title(lang)
  const href = `#/${page}`
  if (!money && /^(money|prices|reports)$/.test(page)) return OPEN.test(said[0]!) ? { say: askText(lang)('noMoney') } : undefined
  // По-кыргызски глагол — в конце: «кампаны ач»
  const asked = OPEN.test(said[0]!) ? said.slice(1) : /^(ач|көрсөт)$/.test(said.at(-1)!) ? said.slice(0, -1) : undefined
  if (asked?.every((w) => re.test(w) || FILL.test(w))) return { say: label, go: href }
  const how = /^(как|где|куда|кантип|кайдан|кайда)$/.test(said[0]!) && said.some((w) => /^[а-я]{3,}(ть|ться|ти)$/.test(w) || /^[а-яөүң]{3,}(ам|ем|ым|им|ом|өм|үм)$/.test(w))
  // «Запиши расход 3000 на гипс», «добавь технику аванс»: вписать это за человека не умеем — ведём туда, где это пишут
  const write = /^(запиши|запишите|добавь|добавьте|внеси|внесите|создай|жаз)$/.test(said[0]!) && /^(money|team|clinics|prices)$/.test(page) && !said.some((w) => /^(заказ|наряд|коронк|мост|винир|вкладк|протез|капп?[аыу]|зуб)/.test(w))
  return how || write ? { say: askText(lang)('inSection', { page: label }), link: { href, label } } : undefined
}

const TECHS = / (техник|сотрудник|работник)[а-я]* /

/** «Сколько мы должны техникам», «сколько заплатить Азамату»: это про его работу, а не про долг клиники. */
export function techMoney(text: string, tech: Tech | undefined, { lang, techs, money }: AskWorld): AskAnswer | undefined {
  if (!tech && !TECHS.test(text) || !/ (долж[а-я]*|(за|вы|о)?пла(т|ч)[а-я]*|заработ[а-я]*|получ[а-я]*|начисл[а-я]*|аванс[а-я]*|зарплат[а-я]*|айлык[а-я]*|акы[а-я]*|төлө[а-яөү]*) /.test(text)) return undefined
  const t = askText(lang)
  if (!money) return { say: t('noMoney') }
  if (tech) return { say: t('techDue', { who: tech.name, som: somText(tech.dueSom) }) + (tech.noRate ? ` ${t('noRate', { n: tech.noRate })}` : ''), link: { href: techHref(tech.id), label: tech.name } }
  const due = techs.filter((x) => x.dueSom > 0).sort((a, b) => b.dueSom - a.dueSom)
  return { say: due.length ? t('techsDue', { som: somText(due.reduce((n, x) => n + x.dueSom, 0)), list: due.slice(0, 5).map((x) => `${x.name} — ${somText(x.dueSom)}`).join(', ') }) : t('techsDueNone'), link: { href: '#/team', label: t('toTeam') } }
}

/** «У кого больше всего работы», «кто не успевает», «кто на смене», «сколько у нас техников». */
export function team(text: string, { lang, techs }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const link = { href: '#/team', label: t('toTeam') }
  const makers = techs.filter((x) => x.role === 'TECHNICIAN')
  if (/ сколько (у нас )?(всего )?техник/.test(text)) return { say: makers.length ? t('techCount', { n: makers.length, list: makers.map((x) => x.name).join(', ') }) : t('techNone'), link }
  if (/ на смене | вышел на | вышли | сменада /.test(text)) return { say: t('inSection', { page: appText(lang)('team') }), link }
  const busy = / у кого (больше|меньше|сколько) .*(работ|заказ|задани)| (кто|самый) (больше всех |самый )?загружен/.test(text)
  const behind = / кто (из техников )?(не успева|опаздыва|просроч|задержива|отста)/.test(text)
  if (!busy && !behind) return undefined
  if (!makers.length) return { say: t('techNone'), link }
  const by = makers.filter((x) => !behind || x.overdue > 0).sort((a, b) => behind ? b.overdue - a.overdue : / меньше /.test(text) ? a.open - b.open : b.open - a.open).slice(0, 5)
  return { say: !by.length ? t('lateNone') : t(behind ? 'behind' : 'loads', { list: by.map((x) => `${x.name} — ${behind ? x.overdue : x.open}`).join(', ') }), link }
}

/** «Кто лучший клиент», «какая клиника даёт больше всего заказов», «сколько у нас клиник». */
export function clinics(text: string, { lang, works }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const link = { href: '#/clinics', label: appText(lang)('clinics') }
  const top = / (лучш[а-я]*|больше всего|больше всех|чаще всех|главн[а-я]*|эң көп) /.test(text) && / (клиник|клиент|заказ|врач)/.test(text)
  if (!top && !/ сколько (у нас )?(всего )?(клиник|клиент)/.test(text)) return undefined
  const count = new Map<string, { name: string; n: number }>()
  for (const w of works) count.set(w.clinicKey, { name: w.clinic, n: (count.get(w.clinicKey)?.n ?? 0) + 1 })
  const by = [...count.values()].sort((a, b) => b.n - a.n)
  if (!by.length) return { say: t('clinicsNone'), link }
  return { say: t(top ? 'clinicsTop' : 'clinicsCount', { n: by.length, list: by.slice(0, 3).map((c) => `${c.name} — ${c.n}`).join(', ') }), link }
}

/** «Кто давно не заказывал», «кто пропал» — кому пора написать; «когда Улыбка заказывала последний раз». Про долги — не сюда. */
export function silent(text: string, client: OwnClient | undefined, { lang, own, today }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const last = (c: OwnClient) => own.orders.filter((o) => o.clientId === c.id).map((o) => dateOf(o.createdAt)).sort().at(-1)
  if (client) {
    const day = / последн[а-я]* (раз|заказ)| когда .*заказыва| акыркы (жолу|заказ)/.test(text) ? last(client) : undefined
    return day ? { say: t('lastOrder', { who: client.name, day: linkDayText(lang, day) }), link: { href: ownClinicHref(client.id), label: client.name } } : undefined
  }
  if (!/ давно (уже )?(не|нет)| перестал[аи]? | пропал[аи]? | (не|нет) заказ(ыва|ов)[а-я]* | көптөн бери /.test(text) || / плат| опла| долг| долж| карыз/.test(text) || !/ (кто|какие|кому|клиник|клиент|врач|ким|кайсы)/.test(text)) return undefined
  const border = addDays(today, -30)
  const quiet = own.clients.filter((c) => c.open === 0 && (last(c) ?? '') < border).sort((a, b) => (last(b) ?? '').localeCompare(last(a) ?? ''))
  const name = (c: OwnClient) => { const day = last(c); return day ? t('since', { who: c.name, day: linkDayText(lang, day) }) : c.name }
  return { say: quiet.length ? t('longAgo', { list: quiet.slice(0, 5).map(name).join(', ') }) : t('longAgoNone'), link: { href: '#/clinics', label: appText(lang)('clinics') } }
}

/** «Телефон Улыбки», «позвони в Улыбку», «напиши Улыбке»: номер — здесь, звонок и WhatsApp — в карточке клиники. */
export function contact(text: string, about: { key: string; name: string } | undefined, { lang, own, works }: AskWorld): AskAnswer | undefined {
  if (!about || !/ (телефон[а-я]*|номер|контакт[а-я]*|позвони[а-я]*|набери|напиши|напишите|сообщи|адрес[а-я]*|чал|жазып жибер) /.test(text)) return undefined
  const t = askText(lang)
  const client = own.clients.find((c) => ownClinicHref(c.id) === works.find((w) => w.clinicKey === about.key)?.clinicHref || c.name === about.name)
  const href = client ? ownClinicHref(client.id) : works.find((w) => w.clinicKey === about.key)!.clinicHref
  return { say: client?.phone ? t('phone', { who: about.name, phone: formatPhone(client.phone) }) : t('inCard', { who: about.name }), link: { href, label: about.name } }
}

/** Просят изменить заказ, а не отметить его состояние: срок, техника, отмену — человек ставит в самом заказе. */
const CHANGE = / (перенес[а-я]*|перенос[а-я]*|сдвин[а-я]*|продли[а-я]*|поручи[а-я]*|назнач[а-я]*|отдай[а-я]*|передай[а-я]*|отмени[а-я]*|удали[а-я]*|измени[а-я]*|поменя[а-я]*|исправ[а-я]*|жылдыр[а-я]*) /

/** О чём спросили у одного заказа: кто делает, что в нём, сколько стоит. Нет — обычный ответ «где он». */
export function orderDetail(text: string, w: Work, { lang, money }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const link = { href: w.href, label: t('toForm2') }
  const head = { n: w.number, clinic: w.clinic }
  if (CHANGE.test(text)) return { say: t('orderChange', head), works: [w], link: { href: w.own && making(w) ? `${w.href}/edit` : w.href, label: t('toForm2') } }
  if (/ (кто|кому|у кого) /.test(text)) return { say: `${t('orderHead', head)} ${w.makers ? t('making1', { who: w.makers }) : t('making0')}`, works: [w], link }
  if (/ (стоит|цен[а-я]*|сумм[а-я]*|оплачен[а-я]*|оплатил[а-я]*|заплатил[а-я]*|долг[а-я]*|баасы|төлөн[а-яү]*) /.test(text)) {
    if (!money) return { say: t('noMoney') }
    const price = w.priceSom == null ? t('noPrice') : somText(w.priceSom)
    return { say: `${t('orderHead', head)} ${price[0]!.toUpperCase()}${price.slice(1)}.${w.own && w.priceSom ? ` ${unpaid(w.own) > 0 ? t('orderOwe', { som: somText(unpaid(w.own)) }) : t('orderPaid')}` : ''}`, works: [w], link }
  }
  if (/ (цвет[а-я]*|оттен[а-я]*|зуб[а-я]*|что (в|за)|какая работа|какие работы|түсү|тиш[а-я]*) /.test(text)) return { say: `${t('orderHead', head)} ${w.work}.`, works: [w], link }
  return undefined
}

/**
 * «Что в печи», «кто на фрезеровке» — работы, у которых сейчас такой этап; «заказ на 36 зуб», «цвет А2», «К-0012» — по тому, что
 * написано в заказе. Ничего из этого не сказали — undefined.
 */
export function lookFor(text: string, open: readonly Work[]): Work[] | undefined {
  const words = text.trim().split(' ').filter((w) => w.length > 3 && !/^(что|где|какие|сейчас|работ|заказ|наряд)/.test(w))
  const at = (name: string) => words.some((w) => plainStarts(name, w))
  const byStep = open.filter((w) => w.steps?.now.some((n) => at(n.name)))
  if (byStep.length && / (что|где|какие|кто|сколько|эмне|кайсы) /.test(text)) return byStep
  const tooth = / ([1-4][1-8]) (?:-?[а-я]{1,2} )?зуб| зуб[а-я]* ([1-4][1-8]) /.exec(text)
  const shade = / цвет[а-я]* ([а-дa-d])(\d(?:[.,]5)?) /.exec(text)
  const mark = / ([кпkp])-?(\d{1,6}) /.exec(text)
  if (!tooth && !shade && !mark) return undefined
  const LETTERS: Record<string, string> = { а: 'a', в: 'b', б: 'b', с: 'c', д: 'd' }
  const has = (w: Work, re: RegExp) => re.test(` ${w.work.toLowerCase()} `)
  return open.filter((w) => (!tooth || has(w, new RegExp(`[^\\d]${tooth[1] ?? tooth[2]}[^\\d]`)))
    && (!shade || has(w, new RegExp(`[^a-z]${LETTERS[shade[1]!] ?? shade[1]}${shade[2]!.replace(',', '.').replace('.', '[.,]')}[^\\d.,]`)))
    && (!mark || has(w, new RegExp(`[кпkp]-0*${Number(mark[2])}[^\\d]`))))
}
/** «Обжиг» и «на обжиге», «фрезеровка» и «фрезеровке»: слово из вопроса начинается так же, как слово из названия этапа. */
function plainStarts(name: string, said: string): boolean {
  return name.toLowerCase().replaceAll('ё', 'е').split(/[^а-яa-zөүң]+/).some((w) => w.length > 3 && said.startsWith(w.slice(0, Math.max(4, w.length - 2))))
}
