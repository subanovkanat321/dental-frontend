import { useEffect, useState, type RefObject } from 'react'

/**
 * Прокрутили страницу дальше {@code threshold} пикселей — шапка главной получает линию и мягкую тень (идеи с
 * zenova-med.com, 2026-12-02): видно, что она «над» содержимым. Слушатель пассивный, состояние меняется только на пороге.
 */
export function useScrolled(threshold: number): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > threshold)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [threshold])
  return scrolled
}

/**
 * Разделы с классом {@code reveal} ниже первого экрана проявляются при прокрутке: 250ms, прозрачность и сдвиг на 8px
 * (DESIGN.md → Motion: medium, ease-out). Без IntersectionObserver или с «Уменьшить движение» в системе — ничего не
 * прячем: всё видно сразу. Прятать начинаем только после запуска скрипта, поэтому без JS страница тоже целиком видна.
 */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const targets = [...el.querySelectorAll<HTMLElement>('.reveal')]
    if (!targets.length) return
    el.classList.add('reveal-on')
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('shown')
          observer.unobserve(e.target)
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 })
    targets.forEach((t) => observer.observe(t))
    return () => {
      observer.disconnect()
      el.classList.remove('reveal-on')
      targets.forEach((t) => t.classList.remove('shown'))
    }
  }, [root])
}
