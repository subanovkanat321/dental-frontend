import { useRef, type MouseEvent, type PointerEvent } from 'react'

/** Сколько держать палец, мс: короче — срабатывает при обычном нажатии, дольше — кажется, что не работает. */
export const LONG_PRESS_MS = 450
/** Палец сдвинулся дальше — это прокрутка, не долгое нажатие. */
const SLOP_PX = 10

/**
 * Долгое нажатие на зуб формулы (2026-12-09): на телефоне — подержать палец, на компьютере — правая кнопка мыши.
 * Сработало — следующий click этого нажатия глотаем, чтобы зуб не снялся сразу. С 2026-12-10 выбор и так «несколько»
 * (нажатие добавляет зуб), долгое нажатие оставлено по привычке — делает то же самое.
 *
 * @returns для зуба — обработчики на кнопку; onLong — что сделать при долгом нажатии
 */
export function useLongPress() {
  const timer = useRef<number | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
    start.current = null
  }
  return (onLong: () => void) => ({
    onPointerDown: (e: PointerEvent) => {
      // Мышь — правой кнопкой (contextmenu ниже); долгий щелчок левой мышью — обычный щелчок
      if (e.pointerType === 'mouse') return
      stop()
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        timer.current = null
        fired.current = true
        onLong()
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLOP_PX) stop()
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    // Телефон показывает своё меню на долгое нажатие, мышь — на правую кнопку: вместо меню — выбор
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      if (fired.current) return
      // Палец ещё на зубе (телефон опередил наш таймер) — за этим нажатием придёт click, его глотаем; у мыши click не придёт
      const touch = start.current != null
      stop()
      fired.current = touch
      onLong()
    },
    onClickCapture: (e: MouseEvent) => {
      if (!fired.current) return
      fired.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  })
}
