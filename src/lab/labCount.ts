import { useLabOrders } from './api'

/**
 * Число у раздела «Лаборатория» в меню (2026-12-03): работы, у которых срок у техника прошёл, а они не пришли
 * (сервер: `overdue`). Тот же запрос, что список раздела при «Все врачи» и «Все лаборатории», — кэш общий; врач и
 * ассистент получают только свои заказы (сервер).
 */
export function useLabOverdue(enabled: boolean): number {
  const open = useLabOrders({ fitted: false }, enabled)
  return (open.data ?? []).filter((o) => o.overdue).length
}
