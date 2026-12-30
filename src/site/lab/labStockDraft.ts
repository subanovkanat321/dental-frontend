export type StockKind = 'IN' | 'OUT' | 'COUNT'

/** Альтрону сказали «пришло 10 винтов» — позиция открыта, число вписано, сохраняет человек. */
export interface StockDraft { item: number; kind: StockKind; qty: string }

export const digits = (s: string, max = 5) => s.replace(/\D/g, '').slice(0, max)

/** Из адреса `#/stock?item=1&kind=IN&qty=10`; без вида движения — обычный склад. */
export function stockDraftOf(query: URLSearchParams): StockDraft | undefined {
  const kind = (['IN', 'OUT', 'COUNT'] as const).find((k) => k === query.get('kind'))
  return kind && { item: Number(query.get('item')), kind, qty: digits(query.get('qty') ?? '') }
}
