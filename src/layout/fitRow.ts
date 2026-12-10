import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

import { useBack } from '../lib/back'

/**
 * Ряд вкладок на телефоне без прокрутки вбок (2026-12-10, владелец: «давай не прокручивать направо, а кнопку вниз
 * поставим и по нему уже откроем все вкладки»). В строке — только вкладки, которые влезли целиком, открытая — всегда
 * (не влезла по порядку — встаёт вместо последних); в конце — круглая «▾» «Все вкладки». Она раскрывает все вкладки
 * прямо под строкой (страница сдвигается вниз), «▴» — свернуть. Всё влезло — кнопки нет. Нужен и вкладкам раздела из
 * «Ещё» (`SubTabs`, mini), и переключателю внутри пункта «Настроек» (`ItemTabs`).
 */

/** Ширина «▾» (crm.css, `.fit-more`) */
export const MORE_W = 44

/**
 * Какие вкладки показать в строке: null — влезли все (кнопка не нужна), иначе номера по порядку. `widths` — ширины
 * вкладок, `room` — ширина строки, `gap` — промежуток между ними, `active` — номер открытой (−1 — нет).
 */
export function fitTabs(widths: number[], room: number, gap: number, active: number): number[] | null {
  const total = widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, widths.length - 1)
  // Нет раскладки (тесты, скрытый раздел) — как будто всё влезло
  if (room <= 0 || total <= room) return null
  const free = room - MORE_W - gap
  const taken: number[] = []
  let used = 0
  for (let i = 0; i < widths.length; i++) {
    const add = widths[i]! + (taken.length ? gap : 0)
    if (used + add > free) break
    taken.push(i)
    used += add
  }
  if (active < 0 || taken.includes(active)) return taken
  // Открытая не влезла по порядку — убираем последние, пока она не встанет
  const need = (list: number[]) => list.reduce((s, i) => s + widths[i]!, 0) + gap * list.length
  while (taken.length && need(taken) + widths[active]! > free) taken.pop()
  return [...taken, active].sort((a, b) => a - b)
}

/**
 * Раскладка ряда: `room` — элемент, чья ширина доступна ряду; `measure` — скрытая копия всех вкладок (те же стили), её
 * дети меряются. Пересчёт — при смене ширины (ResizeObserver) и `deps` (вкладки, открытая, числа).
 */
export function useFitRow(room: RefObject<HTMLElement | null>, on: boolean, count: number, active: number, deps: unknown) {
  const measure = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<number[] | null>(null)
  const [opened, setOpened] = useState(false)
  useLayoutEffect(() => {
    const box = room.current
    const copy = measure.current
    if (!on || !box || !copy) return
    const put = () => {
      const widths = [...copy.children].map((c) => Math.ceil((c as HTMLElement).offsetWidth))
      const style = getComputedStyle(box)
      const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
      // У копии — те же поля, что у настоящего ряда (дорожка таблеток): их ширина вкладкам не достаётся
      const own = getComputedStyle(copy)
      const inset = (parseFloat(own.paddingLeft) || 0) + (parseFloat(own.paddingRight) || 0)
      const gap = parseFloat(own.columnGap) || 0
      const next = fitTabs(widths.slice(0, count), box.clientWidth - pad - inset, gap, active)
      setShown((was) => (String(was) === String(next) ? was : next))
    }
    put()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(put) : null
    observer?.observe(box)
    return () => observer?.disconnect()
  }, [room, on, count, active, deps])
  const fold = on && shown != null
  // Всё стало влезать (повернули телефон) — раскрывать нечего
  const open = opened && fold
  const setOpen = setOpened
  // Нажатие мимо и Esc — свернуть
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent | MouseEvent) => {
      if (room.current && e.target instanceof Node && !room.current.contains(e.target)) setOpened(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpened(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, room])
  // «Назад» (стрелка Telegram, свайп от края, кнопка телефона) сперва сворачивает список
  useBack(open ? () => setOpened(false) : null)
  /** Видна ли вкладка в строке сейчас */
  const visible = (i: number) => open || !fold || Boolean(shown?.includes(i))
  return { measure, fold, open, setOpen, visible, hidden: fold ? Array.from({ length: count }, (_, i) => i).filter((i) => !shown?.includes(i)) : [] }
}

