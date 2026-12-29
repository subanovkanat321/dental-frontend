import { perUnits, type Per } from './labUnits'
import type { Own } from './labData'
import type { OwnOrder } from './labOwnTexts'

export type PriceRow = Own['prices'][number]
/** Цена единицы работы — зуба, челюсти или работы целиком: price — из прайса, client — прошлая, этой же клинике, own — назначенная ей (V582). */
export type UnitPrice = { from: 'price' | 'client' | 'own'; each: number }

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const priceRow = (own: Own, work: string): PriceRow | undefined => own.prices.find((p) => same(p.name, work))

/** Разделы прайса в его порядке; без раздела — последними. */
export const sectionsOf = (rows: readonly { section?: string }[]): string[] => [...new Set(rows.map((r) => r.section ?? ''))].sort((a, b) => Number(a === '') - Number(b === ''))

/** Почём единица этой работы была в заказе. Записан до расшифровки (V567) — делим сумму на единицы. */
function paidEach(o: OwnOrder, work: string, per: Per): number | null {
  const w = o.works.find((x) => same(x.work, work))
  if (!w) return null
  if (w.units != null) return w.unitSom ?? null
  return o.priceSom == null ? null : o.priceSom / perUnits(per, w.teeth)
}

/**
 * Сколько стоит единица этой работы этой клинике — первой та цена, которую подставить. Назначенная клинике цена важнее прошлой. Прайс и прошлая цена клиники расходятся —
 * верна названная позже: посчитали ей иначе уже после прайса — это её цена; прайс обновили после того заказа — новая цена для всех.
 */
export function unitPrices(own: Own, clientId: number | null, work: string): UnitPrice[] {
  const row = priceRow(own, work)
  const agreed = row && own.clients.find((c) => c.id === clientId)?.prices.find((p) => p.priceId === row.id)
  if (agreed) return [{ from: 'own', each: agreed.som }, ...(row.priceSom != null && row.priceSom !== agreed.som ? [{ from: 'price' as const, each: row.priceSom }] : [])]
  const each = (o: OwnOrder) => paidEach(o, work, row?.per ?? 'UNIT')
  const last = own.orders.reduce<OwnOrder | null>((a, o) => o.clientId === clientId && (!a || o.id > a.id) && each(o) != null ? o : a, null)
  const price: UnitPrice | null = row?.priceSom != null ? { from: 'price', each: row.priceSom } : null
  const client: UnitPrice | null = last ? { from: 'client', each: each(last)! } : null
  if (!price || !client) return [price ?? client].filter((p) => p !== null)
  if (Math.round(client.each) === price.each) return [price]
  return Date.parse(last!.createdAt) > Date.parse(row!.since) ? [client, price] : [price, client]
}
