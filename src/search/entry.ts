import { useEffect } from 'react'

/**
 * Вход в поиск по приложению — то, что в основном коде (меню): кнопка и клавиши. Сам поиск (индекс, словарь, окно) —
 * отдельным кусочком (AppSearch.tsx), грузится при первом открытии.
 */

/** ⌘K на Mac, Ctrl K на остальных — подпись у кнопки. */
export function shortcutLabel(): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
  return mac ? '⌘K' : 'Ctrl K'
}

/**
 * ⌘K / Ctrl+K — открыть (и закрыть) поиск откуда угодно, даже из поля ввода; «/» — когда фокус не в поле и не открыто
 * другое окно (как в GitHub и Linear). Не на телефоне — там кнопка.
 */
export function useSearchHotkeys(enabled: boolean, toggle: () => void, open: () => void): void {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'л' || e.code === 'KeyK')) {
        e.preventDefault()
        toggle()
        return
      }
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const t = e.target
      if (t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"]'))) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      e.preventDefault()
      open()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled, toggle, open])
}
