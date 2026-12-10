/**
 * Вид позиции склада (V396): материал — расходник на приёмах (списание, нормы услуг, себестоимость), товар — продаётся
 * пациентам в оплате («＋ Товар»). Склад один, вид — вкладка «Материалы / Товары». Старые ответы без поля — материал.
 */
export type SupplyKind = 'MATERIAL' | 'GOODS'

export function kindOf(s: { kind?: string | null }): SupplyKind {
  return s.kind === 'GOODS' ? 'GOODS' : 'MATERIAL'
}

export const isGoods = (s: { kind?: string | null }) => kindOf(s) === 'GOODS'
export const isMaterial = (s: { kind?: string | null }) => kindOf(s) === 'MATERIAL'

/** Наценка товара на закупку: «+150 сом · +60 %»; нет цены продажи или закупки — null. */
export function markup(salePriceSom?: number | null, unitCostSom?: number | null): { som: number; percent: number | null } | null {
  if (salePriceSom == null || unitCostSom == null) return null
  const som = salePriceSom - unitCostSom
  return { som, percent: unitCostSom > 0 ? Math.round((som / unitCostSom) * 100) : null }
}
