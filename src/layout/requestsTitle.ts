import { useEffect } from 'react'

/** Убрать наше «(3) » в начале заголовка вкладки. */
const PREFIX = /^\(\d+\)\s/

/**
 * Число заявок в заголовке вкладки браузера — «(2) Tish CRM» (2026-12-03): видно, когда вкладка в фоне. Меняем только
 * свой префикс — сам заголовок ставит App (Sections) или страница; ушли из CRM (Shell размонтирован) — префикс снимаем.
 */
export function useRequestsTitle(count: number): void {
  useEffect(() => {
    const base = document.title.replace(PREFIX, '')
    document.title = count > 0 ? `(${count}) ${base}` : base
  }, [count])
  useEffect(() => () => { document.title = document.title.replace(PREFIX, '') }, [])
}
