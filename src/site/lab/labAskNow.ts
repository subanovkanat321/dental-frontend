import { dateOf } from '../../lib/time'
import { linkDayText } from '../linkPage'
import type { AskAnswer, AskWorld } from './labAsk'
import { spanIn } from './labAskReport'
import { askText } from './labAskTexts'
import { making, whenOf, type Tech, type Work } from './labData'
import { ordersHref, techHref } from './labRoute'
import { byNeed, isLow } from './labStockTexts'

/** «Альтрон» лаборатории: что требует внимания прямо сейчас — «всё ли в порядке», «кому написать», «когда Азамат закончит». */
const FINE = / (?:все|всё) ли (?:в порядке|хорошо|нормально|успеваем)| (?:какие|есть(?: ли)?) (?:у нас )?проблем| что (?:самое )?(?:плохого|важного|не так|горящего)| обратить внимание| все (?:хорошо|нормально|в порядке) $| баары жайында| көйгөй| эмнеге көңүл/
const WHOM = / (?:кому|кимге) (?:\S+ ){0,2}(?:позвон|напис|написа|сообщ|чал|жаз|айт)[а-яөүң]* | что (?:нам )?(?:нужно|надо) от клиник/
const AWAY = / кто (?:еще |сегодня )*(?:не (?:пришел|вышел|отметил[а-я]*|на работе)|опоздал) | все ли (?:на месте|пришли|вышли) | ким (?:келген жок|келбеди|жок) /
const CAME = / (?:сколько|какие|канча) (?:\S+ )?(?:заказ|наряд|работ)[а-яөү]* (?:\S+ ){0,3}(?:пришло|поступило|записали|записано|приняли|взяли|добавили|келди|түштү|жазылды) | (?:сколько|какие|канча) (?:\S+ )?(?:пришло|поступило|приняли|записали) (?:\S+ )?(?:заказ|наряд|работ)[а-яөү]* /

/** Одной строкой по каждой беде; нет ни одной — так и говорим. */
function trouble({ lang, works, own, stock = [], today }: AskWorld): AskAnswer {
  const t = askText(lang)
  const active = works.filter(making)
  const late = active.filter((w) => whenOf(w.dueOn, today) === 'late')
  const nobody = active.filter((w) => !w.makers && w.stage !== 'NEW')
  const unread = works.filter((w) => w.unread > 0)
  const low = byNeed(stock).filter(isLow).map((x) => x.name)
  const parts = [
    late.length && t('late', { n: late.length }), nobody.length && t('nobody', { n: nobody.length }), unread.length && t('unread', { n: unread.length }),
    low.length ? t('stockLow', { list: low.slice(0, 3).join(', ') }) : own.stockLow && t('stock', { n: own.stockLow }),
  ].filter(Boolean)
  return { say: parts.length ? parts.join(' ') : t('fine'), works: [...new Set([...late, ...unread, ...nobody])], link: { href: ordersHref({ show: 'making' }), label: t('toOrders') } }
}

/** Готовое, о котором клинике ещё не сказали, и письма без ответа. */
function whom({ lang, works }: AskWorld): AskAnswer {
  const t = askText(lang)
  const untold = works.filter((w) => w.own && !w.own.toldAt && (w.stage === 'DONE' || w.stage === 'FITTING_READY'))
  const unread = works.filter((w) => w.unread > 0)
  const list = (of: Work[]) => [...new Set(of.map((w) => w.clinic))].slice(0, 5).join(', ')
  const parts = [untold.length && t('tellReady', { list: list(untold) }), unread.length && t('tellBack', { list: list(unread) })].filter(Boolean)
  return { say: parts.length ? parts.join(' ') : t('tellNone'), works: [...new Set([...untold, ...unread])], link: { href: ordersHref({ show: 'DONE' }), label: t('toOrders') } }
}

/** «Сколько заказов пришло за неделю»: по дню записи. У нарядов из Tish этого дня нет — предупреждаем. */
function came(text: string, { lang, own, works, today }: AskWorld): AskAnswer | undefined {
  const span = spanIn(text, lang, today)
  if (!span) return undefined
  const t = askText(lang)
  const list = works.filter((w) => { const at = w.own && dateOf(w.own.createdAt); return at && at >= span.from && at <= span.to })
  return { say: `${span.name}: ${t('written', { n: list.length })}${works.some((w) => w.labId != null) ? ` ${t('writtenTish')}` : ''}${own.orders.length >= 100 ? ` ${t('writtenMany')}` : ''}`, works: list, link: { href: '#/orders', label: t('toOrders') } }
}

/** «Куда везти», «что можно отдавать» — готовое и чьё оно. */
export const WHERE = / (?:куда|кому|кимге|кайда) (?:\S+ )?(?:везти|отвезти|ехать|доставить|отдавать|жеткир)[а-яөү]* | что (?:можно |пора |нужно )?(?:отдавать|отдать|забрать|отвезти|везти) | (?:какие|что) .*(?:отвезти|везти) /
export function deliver(ready: Work[], { lang }: Pick<AskWorld, 'lang'>): AskAnswer {
  const t = askText(lang)
  return { say: ready.length ? t('readyWhere', { n: ready.length, list: [...new Set(ready.map((w) => w.clinic))].slice(0, 5).join(', ') }) : t('readyNone'), works: ready, link: { href: ordersHref({ show: 'DONE' }), label: t('toOrders') } }
}

export function now(text: string, world: AskWorld): AskAnswer | undefined {
  if (FINE.test(text)) return trouble(world)
  // «Куда ехать курьеру» — о заказах, а не о том, где курьера записать
  if (/ курьер/.test(text) && WHERE.test(text)) return deliver(world.works.filter((w) => w.stage === 'DONE'), world)
  if (WHOM.test(text)) return whom(world)
  if (AWAY.test(text)) {
    const t = askText(world.lang)
    const away = world.techs.filter((x) => !x.hereSince)
    return { say: away.length ? t('away', { list: away.map((x) => x.name).join(', ') }) : t('awayNone'), link: { href: '#/team', label: t('toTeam') } }
  }
  return CAME.test(text) ? came(text, world) : undefined
}

/** «Когда Азамат закончит», «успевает ли Азамат»: последний срок у него и сколько просрочено. */
export function load(text: string, x: Tech, his: readonly Work[], { lang }: AskWorld): AskAnswer | undefined {
  if (!/ (?:закончит|освободится|успевает|успеет|справляется|бошойт|бүтүрөт|үлгүрө?т?[а-яөүң]*) /.test(text)) return undefined
  const t = askText(lang)
  const last = his.map((w) => w.dueOn ?? '').sort().at(-1)
  const link = { href: techHref(x.id), label: x.name }
  if (!x.open) return { say: t('tech', { who: x.name, n: 0 }), link }
  return { say: t('tech', { who: x.name, n: x.open }) + (x.overdue ? t('techLate', { n: x.overdue }) : ` ${t('techInTime')}`) + (last ? ` ${t('techUntil', { day: linkDayText(lang, last) })}` : ''), works: [...his], link }
}
