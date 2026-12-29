import { useLabOrders } from './api'
import { useIncoming } from './useIncoming'

/**
 * Число у раздела «Лаборатория» в меню (2026-12-03): работы, у которых срок у техника прошёл, а они не пришли
 * (сервер: `overdue`). Тот же запрос, что список раздела при «Все врачи» и «Все лаборатории», — кэш общий; врач и
 * ассистент получают только свои заказы (сервер). И лаборатории, которые ждут ответа «наша» или «не наша» (V573).
 */
export function useLabOverdue(enabled: boolean): number {
  const open = useLabOrders({ fitted: false }, enabled)
  const asks = new Set((useIncoming(enabled).data ?? []).filter((i) => !i.joined).map((i) => i.labName)).size
  return (open.data ?? []).filter((o) => o.overdue).length + asks
}
