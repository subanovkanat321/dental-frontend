import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'

export type PurchaseList = Schemas['PurchaseViewsPurchaseList']
export type DraftGroup = Schemas['PurchaseViewsDraftGroup']
export type DraftItem = Schemas['PurchaseViewsDraftItem']
export type Order = Schemas['PurchaseViewsOrderView']
export type OrderItem = Schemas['PurchaseViewsOrderItemView']
export type Supplier = Schemas['PurchaseViewsSupplierView']
export type SupplierDraft = Schemas['PurchaseViewsSupplierDraft']

/** Все запросы «Заказа» — под одним ключом; поменяли заказ — обновились список, число у подраздела и склад. */
export const PURCHASES = ['purchases'] as const

export function usePurchases() {
  return useQuery({
    queryKey: [...PURCHASES, 'list'],
    queryFn: () => unwrap(api.GET('/api/purchases')),
  })
}

/** Число у подраздела «Склад → Заказ» — позиций к заказу; раз в 5 минут (меняется от списаний на приёмах). */
export function usePurchaseCount(enabled: boolean) {
  return useQuery({
    queryKey: [...PURCHASES, 'count'],
    queryFn: () => unwrap(api.GET('/api/purchases/count')),
    enabled,
    refetchInterval: 5 * 60_000,
  })
}

export function useSuppliers(all = false) {
  return useQuery({
    queryKey: [...PURCHASES, 'suppliers', all],
    queryFn: () => unwrap(api.GET('/api/suppliers', { params: { query: { all } } })),
    staleTime: 60_000,
  })
}

/** После изменений: «Заказ», склад («заказан», «где берём») и история цен. */
export function useRefreshPurchases() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: PURCHASES })
    void client.invalidateQueries({ queryKey: ['supplies'] })
    void client.invalidateQueries({ queryKey: ['supply-history'] })
    void client.invalidateQueries({ queryKey: ['supply-prices'] })
  }
}

/** Где обычно берём, «добавить в заказ» и своё количество (null — как предложено, 0 — не заказываем). */
export function useSupplyOrder() {
  const refresh = useRefreshPurchases()
  return useMutation<Schemas['SupplyView'], ApiError, { supplyId: number; supplierId?: number | null; wanted: boolean; quantity?: number | null }>({
    mutationFn: ({ supplyId, supplierId, wanted, quantity }) => unwrap(api.PUT('/api/supplies/{id}/order', {
      params: { path: { id: supplyId } },
      body: { supplierId: supplierId ?? undefined, wanted, quantity: quantity ?? undefined },
    })),
    onSettled: refresh,
  })
}

/**
 * «Убрать из списка» до следующего пополнения (сервер: та же отметка, что «заказан» — снимется, когда остаток поднимется
 * выше минимума) и «Вернуть» сразу после.
 */
export function useDismiss() {
  const refresh = useRefreshPurchases()
  return useMutation<Schemas['SupplyView'], ApiError, { supplyId: number; back?: boolean }>({
    mutationFn: ({ supplyId, back }) => unwrap(back
      ? api.DELETE('/api/supplies/{id}/order/dismiss', { params: { path: { id: supplyId } } })
      : api.POST('/api/supplies/{id}/order/dismiss', { params: { path: { id: supplyId } } })),
    onSettled: refresh,
  })
}

export function useSendOrder() {
  const refresh = useRefreshPurchases()
  return useMutation<Schemas['PurchaseViewsSent'], ApiError, { supplierId: number; items: { supplyId: number; quantity: number }[]; note?: string }>({
    mutationFn: (body) => unwrap(api.POST('/api/purchases', { body })),
    onSettled: refresh,
  })
}

export function useReceive() {
  const refresh = useRefreshPurchases()
  return useMutation<Order, ApiError, { id: number; items: { itemId: number; received: number; costSom?: number }[] }>({
    mutationFn: ({ id, items }) => unwrap(api.POST('/api/purchases/{id}/receive', { params: { path: { id } }, body: { items } })),
    onSuccess: refresh,
  })
}

/** «Ссылка для поставщика»: новая ссылка на заказ (прежняя перестаёт открываться) и письмо с ней. */
export function useOrderLink() {
  const refresh = useRefreshPurchases()
  return useMutation<Schemas['PurchaseViewsLink'], ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/purchases/{id}/link', { params: { path: { id } } })),
    onSuccess: refresh,
  })
}

/** Отметка поставщика по ссылке словами: «Принял», «В пути», «Доставлено». */
export const SUPPLIER_STATUS: Record<string, string> = { ACCEPTED: 'Принял', SHIPPING: 'В пути', DELIVERED: 'Доставлено' }

/** Бейдж статуса во «Ждём»: поставщик ещё ничего не отметил — «Отправлено»; tone — цвет бейджа (purchase.css). */
export function orderStatus(o: Order): { text: string; tone: 'sent' | 'accepted' | 'shipping' | 'delivered' } {
  switch (o.supplierStatus) {
    case 'ACCEPTED': return { text: 'Принял', tone: 'accepted' }
    case 'SHIPPING': return { text: 'В пути', tone: 'shipping' }
    case 'DELIVERED': return { text: 'Доставлено', tone: 'delivered' }
    default: return { text: 'Отправлено', tone: 'sent' }
  }
}

/** Позиции, которые поставщик отметил «нет в наличии». */
export function outOfStock(o: Order): OrderItem[] {
  return o.items.filter((i) => i.outOfStock)
}

/** «Поставщик: В пути · срок 8 декабря · нет в наличии: 1 · 14:20» — что отметил поставщик; null — ничего. */
export function supplierLine(o: Order): string | null {
  if (!o.supplierStatus && !o.supplierAt) return null
  const out = outOfStock(o).length
  return [
    o.supplierStatus ? `Поставщик: ${SUPPLIER_STATUS[o.supplierStatus] ?? o.supplierStatus}` : 'Поставщик отметил',
    o.supplierEta ? `срок ${dayText(o.supplierEta)}` : null,
    out > 0 ? `нет в наличии: ${out}` : null,
  ].filter(Boolean).join(' · ')
}

export function useCancelOrder() {
  const refresh = useRefreshPurchases()
  return useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/purchases/{id}', { params: { path: { id } } })),
    onSettled: refresh,
  })
}

export function useSaveSupplier() {
  const refresh = useRefreshPurchases()
  return useMutation<Supplier, ApiError, { id?: number; body: SupplierDraft }>({
    mutationFn: ({ id, body }) => unwrap(id == null
      ? api.POST('/api/suppliers', { body })
      : api.PUT('/api/suppliers/{id}', { params: { path: { id } }, body })),
    onSuccess: refresh,
  })
}

export function useArchiveSupplier() {
  const refresh = useRefreshPurchases()
  return useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/suppliers/{id}', { params: { path: { id } } })),
    onSettled: refresh,
  })
}

/** История цен материала — не ассистенту (сервер: 403). */
export function useSupplyPrices(supplyId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['supply-prices', supplyId],
    queryFn: () => unwrap(api.GET('/api/supplies/{id}/prices', { params: { path: { id: supplyId } } })),
    enabled,
  })
}

/** «17 ноября» — дата отправки или поставки, по Бишкеку. */
export function dayText(value: string): string {
  const iso = value.length === 10 ? `${value}T06:00:00Z` : value
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', day: 'numeric', month: 'long' }).format(new Date(iso))
}

/** «Композит A2 — 3 шт, Перчатки M — 2 уп» */
export function itemsText(items: { name: string; unit: string; quantity: number }[]): string {
  return items.map((i) => `${i.name} — ${i.quantity} ${i.unit}`).join(', ')
}

/**
 * Подсказки количества: «на месяц» — что предложил сервер (расход за 30 дней + минимум − остаток, PurchaseText.suggested
 * бэкенда); без расхода — «предложено». «До минимума» — сколько не хватает до порога, если это другое число. Не больше двух.
 */
export function qtyHints(i: { quantity: number; minQuantity: number; usedMonth?: number; suggested: number }): { label: string; n: number }[] {
  const hints = [{ label: (i.usedMonth ?? 0) > 0 ? 'на месяц' : 'предложено', n: i.suggested }]
  const toMin = i.minQuantity - i.quantity
  if (toMin > 0 && toMin !== i.suggested) hints.push({ label: 'до минимума', n: toMin })
  return hints
}
