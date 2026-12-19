/**
 * 3D не должно рисоваться, когда его не видно: вкладка в фоне или холст прокручен за экран. Иначе видеокарта
 * гоняет 60 кадров в секунду впустую (телефон греется, ноутбук шумит). onChange(true) — рисовать, false — стоп.
 * Возвращает функцию «отписаться».
 */
export function watchVisible(el: Element, onChange: (running: boolean) => void): () => void {
  let inView = true
  let last: boolean | null = null
  const update = () => {
    const running = inView && !document.hidden
    if (running !== last) {
      last = running
      onChange(running)
    }
  }
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        inView = entries[entries.length - 1]?.isIntersecting ?? true
        update()
      })
    : null
  observer?.observe(el)
  document.addEventListener('visibilitychange', update)
  return () => {
    observer?.disconnect()
    document.removeEventListener('visibilitychange', update)
  }
}
