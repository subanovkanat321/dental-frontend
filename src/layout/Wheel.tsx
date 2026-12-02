import { useEffect, useId, useLayoutEffect, useRef } from 'react'

import { nearestEnabled, type WheelItem } from './wheelItems'

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Барабан, как в будильнике iPhone: столбик значений на CSS scroll-snap (`scroll-snap-type: y mandatory`),
 * выбранное — по центру на серой полосе (её рисует родитель `.ti-wheels`), соседние бледнее и меньше:
 * при прокрутке каждой строке ставим `--d` — расстояние до центра в строках, а opacity/scale считает CSS.
 *
 * Значение меняется, когда барабан остановился (120 мс без событий scroll и палец отпущен). Остановился на
 * закрытом значении (min/max) — сам доезжает до ближайшего открытого. Нажали на строку — она выбрана и
 * приезжает в центр (в jsdom прокрутки нет — выбор кликом работает и там). Колёсико мыши — на одну строку
 * за щелчок. Клавиатура: ↑/↓ — на шаг, Home/End — первое/последнее, Enter — `onEnter`.
 *
 * Доступность: `role="listbox"` с `aria-label`, строки — `role="option"` с `aria-selected`; фокус — на самом
 * списке, текущая строка — `aria-activedescendant`.
 */
export function Wheel({ label, items, value, onChange, onEnter, className }: {
  label: string
  items: WheelItem[]
  value: string | null
  onChange: (value: string) => void
  onEnter?: () => void
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const ids = useId()
  const index = items.findIndex((i) => i.value === value)
  const key = items.map((i) => i.value).join()
  const shownKey = useRef<string | null>(null)
  const timer = useRef(0)
  const held = useRef(false)
  const latest = useRef({ items, value, onChange })
  useLayoutEffect(() => {
    latest.current = { items, value, onChange }
  })

  const rowHeight = () => box.current?.querySelector<HTMLElement>('[role=option]')?.offsetHeight || 44
  /** Строкам — расстояние до центра (0…3): из него CSS считает бледность и размер. */
  const paint = () => {
    const el = box.current
    if (!el) return
    const at = el.scrollTop / rowHeight()
    el.querySelectorAll<HTMLElement>('[role=option]').forEach((row, i) => row.style.setProperty('--d', Math.min(Math.abs(i - at), 3).toFixed(2)))
  }
  const scrollToIndex = (i: number, smooth: boolean) => {
    const el = box.current
    if (!el || i < 0) return
    const top = i * rowHeight()
    if (Math.abs(el.scrollTop - top) >= 1) {
      if (smooth && !reducedMotion() && typeof el.scrollTo === 'function') el.scrollTo({ top, behavior: 'smooth' })
      else el.scrollTop = top
    }
    paint()
  }

  // Значение сменилось (нажали строку, клавиша, родитель поправил) — строка едет в центр; новый список — сразу, без анимации
  useLayoutEffect(() => {
    const fresh = shownKey.current !== key
    shownKey.current = key
    scrollToIndex(index >= 0 ? index : Math.max(nearestEnabled(items, 0), 0), !fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- позиция зависит только от выбранной строки и списка
  }, [index, key])

  /** Барабан остановился: значение под полосой; закрытое — доехать до ближайшего открытого. */
  const settle = () => {
    const el = box.current
    if (!el || held.current) return
    const { items: list, value: current, onChange: change } = latest.current
    const at = Math.min(Math.max(Math.round(el.scrollTop / rowHeight()), 0), list.length - 1)
    const to = nearestEnabled(list, at)
    if (to < 0) return
    if (to !== at || list[to]!.value === current) scrollToIndex(to, true)
    if (list[to]!.value !== current) change(list[to]!.value)
  }
  const later = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(settle, 120)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** На `by` выбираемых строк вверх/вниз от текущей. */
  const step = (by: number) => {
    const { items: list, value: current, onChange: change } = latest.current
    const enabled = list.map((item, i) => (item.disabled ? -1 : i)).filter((i) => i >= 0)
    if (enabled.length === 0) return
    const at = list.findIndex((i) => i.value === current)
    let next: number
    if (by === Infinity) next = enabled[enabled.length - 1]!
    else if (by === -Infinity) next = enabled[0]!
    else if (at < 0) next = enabled[0]!
    else {
      const candidates = by > 0 ? enabled.filter((i) => i > at) : enabled.filter((i) => i < at).reverse()
      next = candidates[Math.min(Math.abs(by), candidates.length) - 1] ?? at
    }
    if (list[next]!.value !== current) change(list[next]!.value)
  }

  // Колёсико мыши: одна строка за щелчок (без этого щелчок пролистывал 2–3 строки); тачпад — накапливаем.
  // Нужен не-пассивный обработчик, чтобы отменить обычную прокрутку
  useEffect(() => {
    const el = box.current
    if (!el) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      acc += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40
      if (Math.abs(acc) < 30) return
      step(acc > 0 ? 1 : -1)
      acc = 0
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div ref={box} role="listbox" aria-label={label} tabIndex={0} className={['ti-wheel', className].filter(Boolean).join(' ')}
      aria-activedescendant={index >= 0 ? `${ids}-${index}` : undefined}
      onScroll={() => {
        requestAnimationFrame(paint)
        later()
      }}
      onTouchStart={() => { held.current = true }}
      onTouchEnd={() => {
        held.current = false
        later()
      }}
      onTouchCancel={() => {
        held.current = false
        later()
      }}
      onKeyDown={(e) => {
        const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -4, PageDown: 4, Home: -Infinity, End: Infinity }[e.key]
        if (by) {
          e.preventDefault()
          step(by)
        } else if (e.key === 'Enter' && onEnter) {
          e.preventDefault()
          onEnter()
        }
      }}>
      <div className="ti-wheel-pad" aria-hidden="true" />
      {items.map((item, i) => (
        <div key={item.value} id={`${ids}-${i}`} role="option" className="ti-opt num" aria-selected={i === index} aria-disabled={item.disabled || undefined}
          onClick={() => !item.disabled && item.value !== value && onChange(item.value)}>{item.value}</div>
      ))}
      <div className="ti-wheel-pad" aria-hidden="true" />
    </div>
  )
}
