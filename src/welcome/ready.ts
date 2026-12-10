import { useEffect, useSyncExternalStore } from 'react'

/**
 * «Приложение открылось»: открытый раздел (его кусок кода) уже на экране. Заставка (Welcome) ждёт этого и того, что
 * первые запросы раздела ответили, — и сразу уходит, без искусственной паузы.
 */
let ready = false
const listeners = new Set<() => void>()

export function markAppReady(): void {
  if (ready) return
  ready = true
  listeners.forEach((l) => l())
}

export function useAppReady(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => ready)
}

/** Ставится рядом с открытым разделом внутри его Suspense: смонтировался — раздел загружен. */
export function AppReady() {
  useEffect(markAppReady, [])
  return null
}

/** Для тестов: снова «не открылось». */
export function resetAppReady(): void {
  ready = false
}
