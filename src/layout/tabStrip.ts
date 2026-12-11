import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Строка вкладок на телефоне, прокручиваемая вбок (медкарта, вкладки пункта «Настроек» — settings/ItemTabs): выбранная
 * вкладка сама выезжает в видимую часть (открыли сразу «Заметки» или «WhatsApp» по ссылке — не прячется за краем), а края
 * гаснут там, где есть ещё вкладки (`more` → data-more-start / data-more-end у обёртки, CSS).
 * Не влезли — в конце строки «▾» (FitMore, владелец 2026-12-10: «не нужно направо уходить, незаметно так»): `open` —
 * все вкладки строками под ней (data-open у обёртки `.tab-strip`, CSS); выбрали вкладку — строка снова одна.
 */
export function useTabStrip(active: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  // Раскрыт для этой вкладки: выбрали другую (в том числе из раскрытого списка) — список сам сворачивается
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = openFor === active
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
  // Свернули — строка снова прокручивается: перемерить края и показать выбранную
  useEffect(() => {
    if (open) return
    const el = ref.current
    const button = el?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (el && button && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, button.offsetLeft - 24)
    measure()
  }, [open, measure])
  /** «▾» нужна, когда вкладки не влезли в строку (или список уже раскрыт) */
  const overflow = open || more.start || more.end
  // Нажали вкладку в раскрытом списке — список сворачивается, и когда это уже открытая вкладка (раньше оставался раскрытым
  // поверх содержимого, закрыть — только «▴»; UX-проход 2026-12-11)
  return { ref, more, measure, open, toggle: () => setOpenFor((o) => (o === active ? null : active)), close: () => setOpenFor(null), overflow }
}
