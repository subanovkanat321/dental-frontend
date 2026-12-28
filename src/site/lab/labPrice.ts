import { perUnits } from './labUnits'
import type { Own } from './labData'
import type { OwnOrder } from './labOwnTexts'

export type PriceRow = Own['prices'][number]
/** Цена единицы работы — зуба, челюсти или работы целиком: price — из прайса, client — прошлая, этой же клинике. */
export type UnitPrice = { from: 'price' | 'client'; each: number }

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const priceRow = (own: Own, work: string): PriceRow | undefined => own.prices.find((p) => same(p.name, work))

/**
 * Сколько стоит единица этой работы этой клинике — первой та цена, которую подставить. Прайс и прошлая цена клиники расходятся —
 * верна названная позже: посчитали ей иначе уже после прайса — это её цена; прайс обновили после того заказа — новая цена для всех.
 */
export function unitPrices(own: Own, clientId: number | null, work: string): UnitPrice[] {
  const row = priceRow(own, work)
  const last = own.orders.reduce<OwnOrder | null>((a, o) => o.priceSom != null && o.clientId === clientId && same(o.work, work) && (!a || o.id > a.id) ? o : a, null)
  const price: UnitPrice | null = row?.priceSom != null ? { from: 'price', each: row.priceSom } : null
  const client: UnitPrice | null = last ? { from: 'client', each: last.priceSom! / perUnits(row?.per ?? 'UNIT', last.teeth) } : null
  if (!price || !client) return [price ?? client].filter((p) => p !== null)
  if (Math.round(client.each) === price.each) return [price]
  return Date.parse(last!.createdAt) > Date.parse(row!.since) ? [client, price] : [price, client]
}
