import type { Schemas } from '../../api/client'
import type { Own } from './labData'
import type { OwnOrder } from './labOwnTexts'
import { priceRow, unitPrices, type PriceRow, type UnitPrice } from './labPrice'
import { tidyTeeth } from './labTeethCodes'
import { perUnits, type Per } from './labUnits'

/** Больше работ в один заказ сервер не примет (V567). */
export const MAX_WORKS = 20

/**
 * Работа в форме заказа. units и som (цена за единицу) — null, пока не вписали своё: количество берём по зубам, цену — из прайса или
 * прошлую этой клинике. line — какой по счёту работа была до правки; second — взяли вторую из двух цен: для этой клиники и работы.
 */
export type Line = { key: number; line?: number; work: string; teeth: string; shade: string; units: string | null; som: string | null; second?: string }

export const emptyLine = (key: number): Line => ({ key, work: '', teeth: '', shade: '', units: null, som: null })

/** «Повторить заказ»: те же работы и цвет; зубы у другого пациента свои, а цена — нынешняя. */
export const likeLines = (o: OwnOrder): Line[] => o.works.map((w, key) => ({ ...emptyLine(key), work: w.work, shade: w.shade ?? '' }))

/** «Альтрон» разобрал фразу «коронка 36, цвет A2»: то, что назвали, — в форме, остальное допишут. */
export const askedLine = (q: URLSearchParams): Line => ({ ...emptyLine(0), work: q.get('work') ?? '', teeth: q.get('teeth') ?? '', shade: q.get('shade') ?? '' })

/** Правка: всё, как записано. Количество по зубам остаётся живым — дописали зуб, и сумма выросла. */
export const wasLines = (own: Own, o: OwnOrder): Line[] => o.works.map((w, i) => {
  const line = { key: i, line: i, work: w.work, teeth: w.teeth ?? '', shade: w.shade ?? '' }
  const auto = perUnits(priceRow(own, w.work)?.per ?? 'UNIT', w.teeth)
  if (w.units != null) return { ...line, units: w.units === auto ? null : String(w.units), som: String(w.unitSom ?? '') }
  // Записан до расшифровки: сумма делится на зубы — это их цена, не делится — одна работа за эти деньги
  const whole = o.priceSom
  if (whole == null) return { ...line, units: null, som: '' }
  return whole % auto === 0 ? { ...line, units: null, som: String(whole / auto) } : { ...line, units: '1', som: String(whole) }
})

export type Counted = {
  row?: PriceRow; per: Per; units: number
  /** Известные цены единицы; chosen — та, что подставлена */
  prices: UnitPrice[]; chosen?: UnitPrice
  /** Цена единицы и всей работы; null — ещё не назвали */
  each: number | null; som: number | null
}

export const aboutPrice = (clientId: number | null, work: string) => `${clientId}/${work}`

/** Прошлый мост был из трёх единиц, этот из двух: берём цену единицы и число зубов, а не прошлую сумму. */
export function counted(own: Own, clientId: number | null, l: Line): Counted {
  const row = priceRow(own, l.work)
  const per = row?.per ?? 'UNIT'
  const units = Number(l.units) || perUnits(per, l.teeth)
  const prices = unitPrices(own, clientId, l.work)
  const chosen = (l.second === aboutPrice(clientId, l.work) ? prices[1] : undefined) ?? prices[0]
  const each = l.som != null ? (l.som === '' ? null : Number(l.som)) : chosen ? Math.round(chosen.each) : null
  return { row, per, units, prices, chosen, each, som: each == null ? null : each * units }
}

/** Итог заказа — как посчитает сервер: из работ с ценой; ни одной цены — суммы ещё нет. */
export function totalOf(lines: Pick<Counted, 'som'>[]): number | null {
  const priced = lines.filter((l) => l.som != null)
  return priced.length > 0 ? priced.reduce((sum, l) => sum + l.som!, 0) : null
}

export const workDraft = (l: Line, c: Counted): Schemas['LabClientViewsWorkDraft'] => ({
  line: l.line, work: l.work.trim(), teeth: tidyTeeth(l.teeth) || undefined, shade: l.shade.trim() || undefined, units: c.units, unitSom: c.each ?? undefined,
})
