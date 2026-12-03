import { useSyncExternalStore } from 'react'

/**
 * Вид зубной формулы: «Ряды» (клетки по четвертям, как в бумажной карте) или «Дуга» (зубы сверху вдоль челюсти).
 * Запоминается на устройстве (localStorage — это настройка экрана, не данные пациента) и общий для медкарты,
 * плана лечения и зубов приёма: переключили в одном месте — так и везде. По умолчанию «Дуга» (владелец 2026-12-03:
 * «это и обычным людям понятно, и в плане понятно, какой зуб лечить»); выбранные раньше «Ряды» сохраняются.
 */
export type TeethView = 'rows' | 'arch'

const KEY = 'tish.teethView'
const listeners = new Set<() => void>()

function read(): TeethView {
  try {
    return localStorage.getItem(KEY) === 'rows' ? 'rows' : 'arch'
  } catch {
    return 'arch'
  }
}

let current: TeethView | null = null

function get(): TeethView {
  if (current == null) current = read()
  return current
}

export function setTeethView(v: TeethView): void {
  current = v
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* приватный режим — помним до перезагрузки */
  }
  for (const l of listeners) l()
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useTeethView(): [TeethView, (v: TeethView) => void] {
  const v = useSyncExternalStore(subscribe, get, () => 'arch' as TeethView)
  return [v, setTeethView]
}

/** Для тестов: снова «Ряды» — следующий тест начинает с вида по умолчанию. */
/** Тесты: сбросить выбор; `view` — с каким видом начать (старые тесты формулы написаны под «Ряды»). */
export function resetTeethViewForTest(view: TeethView | null = null): void {
  current = view
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* нет хранилища */
  }
}
