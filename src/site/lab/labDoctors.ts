import type { Own } from './labData'

/** Врачи клиники: сначала те, кого знает Tish, дальше — вписанные в прежних заказах. */
export function doctorsOf(own: Own, clientId: number | null): string[] {
  const client = own.clients.find((c) => c.id === clientId)
  if (!client) return []
  return [...new Set([...client.doctors, ...own.orders.filter((o) => o.clientId === clientId).flatMap((o) => o.doctor ?? [])])]
}
