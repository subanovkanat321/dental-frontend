import { useSyncExternalStore } from 'react'

/**
 * Вид зубной формулы: «Ряды» (клетки по четвертям, как в бумажной карте) или «Дуга» (зубы сверху вдоль челюсти).
 * Запоминается на устройстве (localStorage — это настройка экрана, не данные пациента) и общий для медкарты,
 * плана лечения и зубов приёма: переключили в одном месте — так и везде. У врача по умолчанию «Ряды» (владелец 2026-12-06:
 * в рядах видны корни и каналы с РДЗ; до этого с 2026-12-03 была «Дуга») — выбранная раньше вручную «Дуга» сохраняется.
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

function viewStore(key: string, fallback: TeethView): Store {
  const listeners = new Set<() => void>()
  let current: TeethView | null = null
  const read = (): TeethView => {
    try {
      const saved = localStorage.getItem(key)
      return saved === 'rows' || saved === 'arch' ? saved : fallback
    } catch {
      return fallback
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
    use: () => [useSyncExternalStore(subscribe, get, () => fallback), set],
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

const crm = viewStore('tish.teethView', 'rows')
// У пациента — по-прежнему «Дуга»: «обычным людям понятно» (владелец 2026-12-03)
const patient = viewStore('tish.patientTeethView', 'arch')

export const setTeethView = crm.set

export function useTeethView(): [TeethView, (v: TeethView) => void] {
  return crm.use()
}

/** Вид зубов у пациента: план лечения и «Мои зубы» (по умолчанию — «Дуга», у врача — «Ряды»). */
export function usePatientTeethView(): [TeethView, (v: TeethView) => void] {
  return patient.use()
}

/** Тесты: сбросить выбор (врача и пациента); `view` — с какого вида начать (старые тесты формулы написаны под «Ряды»). */
export function resetTeethViewForTest(view: TeethView | null = null): void {
  crm.reset(view)
  patient.reset(view)
}
