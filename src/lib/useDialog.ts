import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Поведение модального окна: Esc закрывает, страница под окном не прокручивается, Tab ходит только внутри окна
 * (ловушка фокуса), а при закрытии фокус возвращается на кнопку, которой окно открыли. `first` — что получит фокус при открытии.
 */
export function useDialog(onClose: () => void, root: RefObject<HTMLElement | null>, first?: RefObject<HTMLElement | null>) {
  const closeFn = useRef(onClose)
  useEffect(() => { closeFn.current = onClose })
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    first?.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeFn.current()
        return
      }
      if (e.key !== 'Tab' || !root.current) return
      const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (!items.length) return
      const head = items[0]
      const tail = items.at(-1)
      if (!head || !tail) return
      const active = document.activeElement
      if (!root.current.contains(active)) {
        e.preventDefault()
        head.focus()
      } else if (e.shiftKey && active === head) {
        e.preventDefault()
        tail.focus()
      } else if (!e.shiftKey && active === tail) {
        e.preventDefault()
        head.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      opener?.focus?.()
    }
  }, [root, first])
}
