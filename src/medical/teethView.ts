import { useSyncExternalStore } from 'react'

/**
 * Вид зубной формулы: «Ряды» (клетки по четвертям, как в бумажной карте) или «Дуга» (зубы сверху вдоль челюсти).
 * Запоминается на устройстве (localStorage — это настройка экрана, не данные пациента) и общий для медкарты,
 * плана лечения и зубов приёма: переключили в одном месте — так и везде. По умолчанию «Дуга» (владелец 2026-12-03:
 * «это и обычным людям понятно, и в плане понятно, какой зуб лечить»); выбранные раньше «Ряды» сохраняются.
 *
 * У пациента (план лечения, «Мои зубы») — свой выбор под своим ключом ({@link usePatientTeethView}): врач и пациент
 * на одном телефоне не мешают друг другу, а файл лёгкий — чанк пациента CRM-код не тянет.
 */
export type TeethView = 'rows' | 'arch'

type Store = {
  use: () => [TeethView, (v: TeethView) => void]
  set: (v: TeethView) => void
  reset: (v: TeethView | null) => void
}

function viewStore(key: string): Store {
  const listeners = new Set<() => void>()
  let current: TeethView | null = null
  const read = (): TeethView => {
    try {
      return localStorage.getItem(key) === 'rows' ? 'rows' : 'arch'
    } catch {
      return 'arch'
    }
  }
  const get = (): TeethView => {
    if (current == null) current = read()
    return current
  }
  const set = (v: TeethView) => {
    current = v
    try {
      localStorage.setItem(key, v)
    } catch {
      /* приватный режим — помним до перезагрузки */
    }
    for (const l of listeners) l()
  }
  const subscribe = (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }
  return {
    use: () => [useSyncExternalStore(subscribe, get, () => 'arch' as TeethView), set],
    set,
    reset: (v) => {
      current = v
      try {
        localStorage.removeItem(key)
      } catch {
        /* нет хранилища */
      }
    },
  }
}

const crm = viewStore('tish.teethView')
const patient = viewStore('tish.patientTeethView')

export const setTeethView = crm.set

export function useTeethView(): [TeethView, (v: TeethView) => void] {
  return crm.use()
}

/** Вид зубов у пациента: план лечения и «Мои зубы» (по умолчанию тоже «Дуга»). */
export function usePatientTeethView(): [TeethView, (v: TeethView) => void] {
  return patient.use()
}

/** Тесты: сбросить выбор (врача и пациента); `view` — с какого вида начать (старые тесты формулы написаны под «Ряды»). */
export function resetTeethViewForTest(view: TeethView | null = null): void {
  crm.reset(view)
  patient.reset(view)
}
