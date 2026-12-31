import type { AskAnswer, AskWorld } from './labAsk'
import { agreed, asks, orders, refused, unpolite, type Deal, type DealOf, type Doing, type Said } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { expense, pay, payout, price } from './labAskMoney'
import { due, message, order, rework, stage, task } from './labAskOrders'
import { client, person, stock, support } from './labAskOthers'
import { digits, nth, plain } from './labAskWords'

/**
 * Разговор о деле: «запиши расход» → «Сколько?» → «3000» → «На что?» → «гипс» → «Записать?» → «да». Каждый раз спрашиваем одно —
 * чего не хватает; ничего не меняем, пока человек не согласился. Начатое дело живёт в последнем ответе (AskAnswer.deal).
 */
type AnyDoing = { [K in Deal['kind']]?: Doing<K> }
const DOING: AnyDoing = { support, message, client, person, stock, expense, payout, pay, price, rework, due, task, stage, order }
/** Кто первый узнал себя, тот и отвечает: «отдай Азамату 5000» — деньги, «отдай Азамату 5» — заказ; новый заказ — последним. */
const TURN: readonly Deal['kind'][] = ['support', 'message', 'client', 'person', 'price', 'stock', 'expense', 'payout', 'pay', 'rework', 'due', 'task', 'stage', 'order']
/** Деньги записывает тот, кто их видит. */
const MONEY: ReadonlySet<Deal['kind']> = new Set(['expense', 'pay', 'payout', 'price'])

export const saidOf = (question: string, lang: AskWorld['lang']): Said => ({ text: unpolite(digits(plain(question), lang)), raw: question.trim() })

const doing = <K extends Deal['kind']>(deal: DealOf<K>) => DOING[deal.kind as K] as Doing<K> | undefined
export function show(deal: Deal, world: AskWorld): AskAnswer {
  if (MONEY.has(deal.kind) && !world.money) return { say: doText(world.lang)('noMoney') }
  return doing(deal)?.show(deal, world) ?? { say: '' }
}

/** Просят сделать дело? Вопрос («сколько», «кто», «как») — не просьба. */
export function request(said: Said, world: AskWorld): AskAnswer | undefined {
  for (const kind of TURN) {
    const heard = DOING[kind]!.hear(said, world)
    if (heard) return 'kind' in heard ? show(heard, world) : heard
  }
  return undefined
}

/** Что ответить, когда дело начато: «да», «нет», недостающее — или человек спросил о другом. */
export function carryOn(said: Said, last: AskAnswer | undefined, world: AskWorld): AskAnswer | undefined {
  const { text } = said
  const t = doText(world.lang)
  // «Заказ № 5 в работе. [Готово]» — «да» нажимает кнопку за человека
  if (last?.step && agreed(text)) return { ...last, run: true }
  const deal = last?.deal
  if (!deal) return undefined
  if (agreed(text)) return last.ok ? { ...last, run: true } : { ...last, say: last.say }
  if (refused(text)) return { say: t('dropped') }
  // «Второй», «последнюю» — из предложенного; «пятый» — № 5, если он там есть
  const n = last.choices && nth(plain(said.raw))
  const chosen = n && (last.choices!.find((c) => c.label.startsWith(`№ ${n} `)) ?? last.choices!.at(n > 0 ? n - 1 : n))
  if (chosen) return show(chosen.deal, world)
  if (asks(said)) return undefined
  // Новая просьба целиком — прежнее дело забываем: «запиши расход» посреди заказа
  const other = orders(text) ? request(said, world) : undefined
  if (other?.deal && other.deal.kind !== deal.kind) return other
  const more = doing(deal)?.more(deal as never, said, world)
  if (more) return show(more, world)
  return other ?? undefined
}

/** Не поняли ответ на вопрос: повторяем его, а не «спросите иначе». */
export const again = (last: AskAnswer, world: Pick<AskWorld, 'lang'>): AskAnswer => ({ ...last, say: `${doText(world.lang)('notGot')} ${last.say}` })
