import { useEffect, useState } from 'react'

/**
 * Страница-рассказ (/about, /labs): появление блоков `data-reveal` при прокрутке и текущий «слайд» `.about-slide[id]` для точек
 * справа. Без IntersectionObserver (тесты, старый браузер) всё видно сразу.
 */
export function useAboutScroll() {
  const [active, setActive] = useState('start')
  const [pastHero, setPastHero] = useState(false)
  const [atContacts, setAtContacts] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const root = document.documentElement
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduce) root.classList.add('about-anim')
    const reveal = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); reveal.unobserve(e.target) }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 })
    document.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el))
    // Текущий слайд — тот, что пересекает середину окна
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        setActive(e.target.id)
        setPastHero(e.target.id !== 'start')
        setAtContacts(e.target.id === 'contacts')
      }
    }, { rootMargin: '-50% 0px -50% 0px' })
    document.querySelectorAll('.about-slide[id]').forEach((el) => spy.observe(el))
    return () => { reveal.disconnect(); spy.disconnect(); root.classList.remove('about-anim') }
  }, [])
  return { active, pastHero, atContacts }
}
