/**
 * Ref-колбэк: показать элемент, когда он появился (scrollIntoView «nearest» — если уже виден, страница не дёргается).
 * Карточка зуба открывается под картой: на телефоне она была за краем экрана, и казалось, что нажатие не сработало
 * (владелец 2026-12-03: «особо не нажимается, непонятно, как работает»).
 */
export function revealOnMount(el: HTMLElement | null): void {
  if (!el || typeof el.scrollIntoView !== 'function') return
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }))
}
