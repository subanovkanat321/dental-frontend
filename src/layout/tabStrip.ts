import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Строка вкладок на телефоне, прокручиваемая вбок (медкарта, вкладки пункта «Настроек» — settings/ItemTabs): выбранная
 * вкладка сама выезжает в видимую часть (открыли сразу «Заметки» или «WhatsApp» по ссылке — не прячется за краем), а края
 * гаснут там, где есть ещё вкладки (`more` → data-more-start / data-more-end у обёртки, CSS).
 */
export function useTabStrip(active: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const start = el.scrollLeft > 2
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setMore((m) => (m.start === start && m.end === end ? m : { start, end }))
  }, [])
  useEffect(() => {
    const el = ref.current
    const button = el?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (el && button && el.scrollWidth > el.clientWidth) {
      // Сами считаем scrollLeft: scrollIntoView прокрутил бы и страницу по вертикали (строка — position: relative)
      const left = button.offsetLeft
      const pad = 24
      if (left - pad < el.scrollLeft) el.scrollLeft = Math.max(0, left - pad)
      else if (left + button.offsetWidth + pad > el.scrollLeft + el.clientWidth) el.scrollLeft = left + button.offsetWidth + pad - el.clientWidth
    }
    measure()
  }, [active, measure])
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])
  return { ref, more, measure }
}
