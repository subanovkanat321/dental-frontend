import { useEffect, useRef } from 'react'

/**
 * Действие из поиска по приложению («Новая запись», «Добавить пациента», «Все результаты» по пациенту): поиск
 * переходит в раздел и просит его открыть форму. Раздел мог быть ещё не открыт (тогда заберёт просьбу при первой
 * отрисовке) или уже жив (App держит открытые разделы) — тогда услышит событие.
 *
 * Только в памяти вкладки: в адрес, историю и localStorage ничего не пишем (запрос пациента — его имя или номер).
 * Просьба живёт несколько секунд: не забрали — забыта, чтобы не открыть форму потом, неожиданно.
 */
export type Intent = 'new-appointment' | 'new-patient' | 'new-staff' | 'new-task' | 'patient-query'

const EVENT = 'tish:search-intent'
const TTL = 5000

let pending: { name: Intent; payload?: string; at: number } | null = null

/** Попросить раздел сделать действие (после перехода в него). */
export function fireIntent(name: Intent, payload?: string): void {
  pending = { name, payload, at: Date.now() }
  window.dispatchEvent(new Event(EVENT))
}

function take(name: Intent): { payload?: string } | null {
  if (!pending || pending.name !== name) return null
  const found = pending
  pending = null
  return Date.now() - found.at <= TTL ? { payload: found.payload } : null
}

/** Раздел выполняет просьбу поиска: при отрисовке (просьба ждала) и по событию (раздел уже открыт). */
export function useSearchIntent(name: Intent, run: (payload?: string) => void): void {
  const handler = useRef(run)
  useEffect(() => {
    handler.current = run
  })
  useEffect(() => {
    const check = () => {
      const found = take(name)
      if (found) handler.current(found.payload)
    }
    check()
    window.addEventListener(EVENT, check)
    return () => window.removeEventListener(EVENT, check)
  }, [name])
}

/** Тесты: забыть просьбу. */
export function resetIntent(): void {
  pending = null
}
