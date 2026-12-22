import { useEffect, useState } from 'react'

/**
 * Число «набегает» от нуля до значения за ~0,7 с, как на современных дашбордах. Без анимации — сразу итог: у тех,
 * кто просил меньше движения (prefers-reduced-motion), и в тестах (иначе в них мелькали бы промежуточные числа).
 */
export function useCountUp(target: number): number {
  const still = import.meta.env.MODE === 'test' || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [shown, setShown] = useState(still ? target : 0)
  useEffect(() => {
    if (still) return
    const from = 0
    const started = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / 700)
      setShown(Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, still])
  return still ? target : shown
}
