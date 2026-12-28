import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * Живость сайта клиники без библиотек: «появился на экране» (IntersectionObserver), счётчики, которые доезжают до числа,
 * и подсветка текущего раздела в навигации. Пользователь просит меньше движения (prefers-reduced-motion) или браузер без
 * IntersectionObserver (старый, тесты) — сразу итог: всё видно, числа на месте.
 */
export function reducedMotion(): boolean {
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const canObserve = () => typeof IntersectionObserver !== 'undefined'

/** Элемент хоть раз показался на экране (один раз: дальше не следим). Наблюдать нечем — сразу «показался». */
export function useSeen<T extends Element>(rootMargin = '0px 0px -12% 0px'): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(() => !canObserve())
  useEffect(() => {
    const el = ref.current
    if (seen || !el || !canObserve()) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true)
        io.disconnect()
      }
    }, { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [seen, rootMargin])
  return [ref, seen]
}

/**
 * Плавное появление разделов при прокрутке: всем .cs-reveal внутри root — класс .in, когда показались. Меньше движения
 * или нет наблюдателя — сразу .in (CSS без .in прячет только при включённом движении: html.cs-motion).
 */
export function useReveal(root: RefObject<HTMLElement | null>, ready: boolean) {
  useEffect(() => {
    const el = root.current
    if (!el || !ready) return
    const items = Array.from(el.querySelectorAll<HTMLElement>('.cs-reveal'))
    if (reducedMotion() || !canObserve()) {
      items.forEach((i) => i.classList.add('in'))
      return
    }
    document.documentElement.classList.add('cs-motion')
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('in')
          io.unobserve(e.target)
        }
      }
    }, { rootMargin: '0px 0px -8% 0px' })
    items.forEach((i) => io.observe(i))
    return () => {
      io.disconnect()
      document.documentElement.classList.remove('cs-motion')
    }
  }, [root, ready])
}

/** Число «доезжает» от 0 до target за duration, когда start; меньше движения или нечем следить за экраном — сразу target. */
export function useCountUp(target: number, start: boolean, duration = 1100): number {
  const instant = reducedMotion() || !canObserve() || typeof requestAnimationFrame !== 'function'
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (!start || instant) return
    let frame = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration)
      // ease-out: быстро в начале, мягко у итога
      setValue(target * (1 - Math.pow(1 - k, 3)))
      if (k < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, start, duration, instant])
  return instant ? target : value
}

/** Какой раздел сейчас на экране (по id) — подсветка в липкой навигации. */
export function useActiveSection(ids: string[], ready: boolean): string | null {
  const [active, setActive] = useState<string | null>(null)
  const key = ids.join(',')
  useEffect(() => {
    if (!ready || !canObserve()) return
    const visible = new Map<string, number>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0)
      // Верхний из видимых разделов — в порядке страницы
      const first = key.split(',').find((id) => (visible.get(id) ?? 0) > 0)
      if (first) setActive(first)
    }, { rootMargin: '-80px 0px -55% 0px', threshold: [0, 0.01] })
    key.split(',').forEach((id) => {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [key, ready])
  return active
}

/**
 * Наклон первого кадра: при загрузке экран «лежит» (rotateX), с прокруткой выпрямляется — как крышка ноутбука.
 * Пишет в CSS-переменную --p (0…1) у элемента; меньше движения — сразу ровно.
 */
export function useTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') { el.style.setProperty('--p', '1'); return }
    let frame = 0
    const update = () => {
      frame = 0
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight || 1
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.9)))
      el.style.setProperty('--p', p.toFixed(3))
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return ref
}

/**
 * Виден ли элемент на экране (IntersectionObserver; нет его — «не виден»): прятать «Записаться» внизу у первого экрана и блока записи.
 * atOnce — считать видимым, пока наблюдатель не ответил: то, что от этого прячется, не мелькнёт при загрузке.
 */
export function useVisible(ref: RefObject<HTMLElement | null>, ready: boolean, atOnce = false): boolean {
  const [visible, setVisible] = useState(() => atOnce && canObserve())
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), { rootMargin: '0px 0px -10% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, ready])
  return visible
}

/** Плавно к разделу без записи в историю: «Назад» в браузере уводит со страницы, а не по якорям. */
export function scrollToSection(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

/** Живая сцена страницы-рассказа (/about, /labs). Сколько шагов уже показано: идёт по таймеру, когда сцена на экране; в конце — пауза и сначала. */
export function useSceneSteps(total: number, play: boolean, stepMs: number, pauseMs: number): number {
  const still = reducedMotion()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!play || still) return
    const t = setTimeout(() => setStep((s) => (s >= total ? 0 : s + 1)), step >= total ? pauseMs : step === 0 ? 500 : stepMs)
    return () => clearTimeout(t)
  }, [play, still, step, total, stepMs, pauseMs])
  return still || !play ? total : step
}
