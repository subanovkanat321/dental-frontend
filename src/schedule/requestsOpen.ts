import { useSyncExternalStore } from 'react'

/**
 * Раскрыт ли список заявок под плашкой «🆕 N заявок на запись» (schedule/RequestsBanner). Вне компонента: тост «Новая
 * заявка» (layout/NewRequestToast) открывает его из любого раздела — плашка увидит это, когда «Расписание» покажется
 * (скрытый раздел держит состояние, но его эффекты сняты — событие он пропустил бы). Только флаг, без данных.
 */
let open = false
const listeners = new Set<() => void>()

export function setRequestsOpen(next: boolean): void {
  if (open === next) return
  open = next
  for (const l of listeners) l()
}

export function useRequestsOpen(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => open)
}

/** Для тестов: каждый тест начинает со свёрнутого списка. */
export function resetRequestsOpenForTest(): void {
  open = false
}
