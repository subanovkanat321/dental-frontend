import { useCallback, useEffect, useRef, useState } from 'react'

import { useBack } from '../lib/back'

const CURRENT = '[aria-selected="true"], [aria-current="page"]'

/**
 * Строка вкладок на телефоне, прокручиваемая вбок (подразделы раздела — section.tsx, медкарта, вкладки пункта «Настроек» — settings/ItemTabs): выбранная
 * вкладка сама выезжает в видимую часть (открыли сразу «Заметки» или «WhatsApp» по ссылке — не прячется за краем), а края
 * гаснут там, где есть ещё вкладки (`more` → data-more-start / data-more-end у обёртки, CSS).
 * Не влезли — в конце строки «▾» (FitMore, владелец 2026-12-10: «не нужно направо уходить, незаметно так»): `open` —
 * все вкладки строками под ней (data-open у обёртки `.tab-strip`, CSS); выбрали вкладку, нажали мимо, Esc или «назад» — строка
 * снова одна. `hidden` — номера вкладок, которых сейчас не видно: их новое показывает число на «▾».
 */
export function useTabStrip(active: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  const [hidden, setHidden] = useState<number[]>([])
  // Раскрыт для этой вкладки: выбрали другую (в том числе из раскрытого списка) — список сам сворачивается
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = openFor === active
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const start = el.scrollLeft > 2
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setMore((m) => (m.start === start && m.end === end ? m : { start, end }))
    // Видна меньше чем наполовину — считаем скрытой
    const box = el.getBoundingClientRect()
    const out = !start && !end ? [] : [...el.children].flatMap((c, i) => {
      const r = c.getBoundingClientRect()
      const mid = (r.left + r.right) / 2
      return mid < box.left || mid > box.right ? [i] : []
    })
    setHidden((was) => (String(was) === String(out) ? was : out))
  }, [])
  /** «▾» нужна, когда вкладки не влезли в строку (или список уже раскрыт) */
  const overflow = open || more.start || more.end
  useEffect(() => {
    const el = ref.current
    const button = el?.querySelector<HTMLElement>(CURRENT)
    if (el && button && el.scrollWidth > el.clientWidth) {
      // Сами считаем scrollLeft: scrollIntoView прокрутил бы и страницу по вертикали (строка — position: relative)
      const left = button.offsetLeft
      const pad = 24
      if (left - pad < el.scrollLeft) el.scrollLeft = Math.max(0, left - pad)
      else if (left + button.offsetWidth + pad > el.scrollLeft + el.clientWidth) el.scrollLeft = left + button.offsetWidth + pad - el.clientWidth
    }
    measure()
    // overflow: появилась «▾» — строка стала уже, выбранная последней вкладка снова за краем
  }, [active, overflow, measure])
  useEffect(() => {
    window.addEventListener('resize', measure)
    // Ширина меняется и без окна: появилось число нового, подгрузился шрифт
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    const el = ref.current
    if (el) for (const box of [el, ...el.children]) observer?.observe(box)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [measure])
  // Нажатие мимо и Esc — свернуть; «назад» (стрелка Telegram, свайп от края, кнопка телефона) сперва сворачивает список
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const box = ref.current?.parentElement
      if (box && e.target instanceof Node && !box.contains(e.target)) setOpenFor(null)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenFor(null) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  useBack(open ? () => setOpenFor(null) : null)
  // Свернули — строка снова прокручивается: перемерить края и показать выбранную
  useEffect(() => {
    if (open) return
    const el = ref.current
    const button = el?.querySelector<HTMLElement>(CURRENT)
    if (el && button && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, button.offsetLeft - 24)
    measure()
  }, [open, measure])
  // Нажали вкладку в раскрытом списке — список сворачивается, и когда это уже открытая вкладка (раньше оставался раскрытым
  // поверх содержимого, закрыть — только «▴»; UX-проход 2026-12-11)
  return { ref, more, hidden, measure, open, toggle: () => setOpenFor((o) => (o === active ? null : active)), close: () => setOpenFor(null), overflow }
}
