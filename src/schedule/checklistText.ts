import type { QueryClient } from '@tanstack/react-query'

import type { Schemas } from '../api/client'

type View = Schemas['VisitChecklistsView']

/** Ключ кэша чек-листа приёма. */
export const checklistKey = (id: number) => ['visit-checklist', id] as const

/**
 * Неотмеченные пункты чек-листа приёма — из кэша карточки (сеть не трогаем): подсказка после «Приём состоялся».
 * Чек-листа не грузили (нет прав, клиника убрала все пункты) — пусто.
 */
export function uncheckedOf(client: QueryClient, appointmentId: number): string[] {
  const view = client.getQueryData<View>(checklistKey(appointmentId))
  return (view?.items ?? []).filter((i) => i.listed && !i.checked).map((i) => i.title)
}

/** «Не отмечено в чек-листе: Снимок сделан, Рекомендации выданы» — коротко, до трёх пунктов. */
export function uncheckedText(titles: string[]): string {
  const shown = titles.slice(0, 3).join(', ')
  return `В чек-листе не отмечено: ${shown}${titles.length > 3 ? ` и ещё ${titles.length - 3}` : ''}`
}
