import { useSyncExternalStore } from 'react'

/**
 * «Карточка приёма: всё сразу / по шагам» (BACKLOG «Удобство как у DentApp», п. 1; решение владельца 2026-12-09) — выбор
 * сотрудника на этом устройстве, как тема и «Чем красить запись»: localStorage, только слово — не данные пациента.
 * По умолчанию «всё сразу»: у тех, кто не переключал, карточка прежняя. Меняется в «Я → Оформление».
 */
export type VisitLayout = 'all' | 'steps'

export const VISIT_LAYOUTS: readonly (readonly [VisitLayout, string])[] = [['all', 'Всё сразу'], ['steps', 'По шагам']]

export const VISIT_LAYOUT_KEY = 'crm.visit.layout'

const listeners = new Set<() => void>()

/** Выбор, когда хранилища нет (приватный режим): до перезагрузки */
let memory: VisitLayout = 'all'

function snapshot(): VisitLayout {
  try {
    return localStorage.getItem(VISIT_LAYOUT_KEY) === 'steps' ? 'steps' : 'all'
  } catch {
    return memory
  }
}

export function setVisitLayout(next: VisitLayout): void {
  memory = next
  try {
    if (next === 'all') localStorage.removeItem(VISIT_LAYOUT_KEY)
    else localStorage.setItem(VISIT_LAYOUT_KEY, next)
  } catch {
    // приватный режим — остаётся memory
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => { if (e.key === VISIT_LAYOUT_KEY || e.key == null) listener() }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function useVisitLayout(): [VisitLayout, (next: VisitLayout) => void] {
  return [useSyncExternalStore(subscribe, snapshot, () => 'all' as VisitLayout), setVisitLayout]
}
