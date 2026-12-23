import { api, unwrap, type Schemas } from '../../api/client'

export type Stocktake = Schemas['StocktakeView']
export type Line = Schemas['StocktakeViewLine']
export type Totals = Schemas['StocktakeViewTotals']
export type Sheet = Schemas['StocktakeViewSheet']
export type Saved = Schemas['StocktakeViewSaved']

/** Все запросы «Инвентаризации» — под одним ключом: список и листы. */
export const STOCKTAKES = ['stocktakes'] as const
export const LIST_KEY = [...STOCKTAKES, 'list'] as const
export const sheetKey = (id: number) => [...STOCKTAKES, 'sheet', id] as const

/** Лист пересчёта (черновик) или проведённая ведомость. */
export const fetchSheet = (id: number): Promise<Sheet> => unwrap(api.GET('/api/stocktakes/{id}', { params: { path: { id } } }))

/** Как документ стал проведённым на глазах у человека: сам провёл — или провели с другого устройства, пока он считал. */
export type PostedNotice = 'posted' | 'elsewhere' | null

/** Больше на полке не бывает — как у пересчёта и движения на сервере (Stocktakes.MAX_ACTUAL). */
export const MAX_ACTUAL = 100_000

/** Посчитано с расхождением; удалённая со склада позиция — не в счёт (поправки по ней нет). */
export const hasDiff = (l: Line) => l.actual != null && !l.gone && l.actual !== l.expected

/** Ответ на сохранение черновика → лист: изменённые строки (с суммами) и новые итоги. */
export function withSaved(sheet: Sheet, saved: Saved): Sheet {
  const fresh = new Map(saved.lines.map((l) => [l.id, l]))
  return { stocktake: { ...sheet.stocktake, totals: saved.totals }, lines: sheet.lines.map((l) => fresh.get(l.id) ?? l) }
}
