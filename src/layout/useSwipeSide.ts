import { useEffect, useRef, type RefObject } from 'react'

/** Короче — случайное движение, а не жест */
const FAR = 44
/** У левого края — свайп «назад» (lib/edgeSwipe.ts) */
const EDGE = 28

/**
 * Календарь листают пальцем, как в телефоне: смахнули влево — следующий месяц, вправо — предыдущий. Вниз и вверх — не
 * наш жест: вниз закрывает лист (useSwipeDown). Нажатие на день после смахивания браузер не присылает.
 *
 * @param onSide null — листать нельзя (выбор года, компьютер)
 */
export function useSwipeSide(ref: RefObject<HTMLElement | null>, onSide: ((by: 1 | -1) => void) | null) {
  const latest = useRef(onSide)
  useEffect(() => { latest.current = onSide })
  const enabled = onSide != null
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    let from: { id: number; x: number; y: number } | null = null
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      from = e.touches.length === 1 && t && t.clientX > EDGE ? { id: t.identifier, x: t.clientX, y: t.clientY } : null
    }
    const onEnd = (e: TouchEvent) => {
      const was = from
      from = null
      const t = was && Array.from(e.changedTouches).find((x) => x.identifier === was.id)
      if (!was || !t) return
      const dx = t.clientX - was.x
      if (Math.abs(dx) >= FAR && Math.abs(dx) > 1.5 * Math.abs(t.clientY - was.y)) latest.current?.(dx < 0 ? 1 : -1)
    }
    const onCancel = () => { from = null }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
    }
  }, [ref, enabled])
}
