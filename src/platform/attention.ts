import { useQuery, type QueryClient } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import type { Counts } from '../layout/nav'

type Me = Schemas['BookingViewsMe']

type Ticket = Schemas['SupportTicketsTicket']

/**
 * Обращение ждёт ответа команды Tish — то же правило, что красное число у «Обратной связи» (сервер:
 * PlatformAttention): открыто и не у бота (из чата «💬 Помощь» — только переданное человеку) или запрос на удаление
 * клиники, пока его не закрыли.
 */
export function waitsForUs(t: Ticket): boolean {
  return (t.status === 'OPEN' && (!t.viaBot || t.escalated)) || (t.kind === 'DELETION' && t.status !== 'CLOSED')
}

/** Ключ числа «Платформы»: ответили на обращение, одобрили заявку, подтвердили оплату — перечитать (refreshPlatformAttention). */
export const PLATFORM_ATTENTION = ['platform-attention'] as const

/**
 * Красные числа «Платформы» (2026-12-03, владелец: «обращения легко забываются, и в платформе тоже»): что ждёт команду
 * Tish прямо сейчас — сервер /api/platform/attention. Только команде платформы с полным доступом (по короткому паролю
 * раздел закрыт — и числа не спрашиваем). Раз в минуту, как остальные числа меню.
 * - «Обратная связь» — обращения клиник ждут ответа поддержки и запросы на удаление клиники, пока их не закрыли;
 * - «Клиники» — новые заявки с /join (менеджерам тоже) и оплаты на проверке.
 */
export function usePlatformAttention(me: Me): Counts {
  const data = useQuery({
    queryKey: PLATFORM_ATTENTION,
    queryFn: () => unwrap(api.GET('/api/platform/attention')),
    enabled: Boolean(me.platform),
    refetchInterval: 60_000,
  }).data
  if (!me.platform || !data) return {}
  return { 'platform/feedback': data.tickets, 'platform/clinics': data.applications + data.payments }
}

/** Сколько обращений ждут ответа — число у режима «Обращения» в «Обратной связи». */
export function usePlatformTickets(me: Me): number {
  return usePlatformAttention(me)['platform/feedback'] ?? 0
}

export function refreshPlatformAttention(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: PLATFORM_ATTENTION })
}
