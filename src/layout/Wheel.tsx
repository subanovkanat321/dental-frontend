import { useEffect, useId, useLayoutEffect, useRef } from 'react'

import { nearestEnabled, type WheelItem } from './wheelItems'

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Барабан по кругу: сколько строк держим про запас в каждую сторону от средней копии списка — хватает на сильный взмах. */
const LOOP_ROWS = 80

/**
 * Барабан, как в будильнике iPhone: столбик значений на CSS scroll-snap (`scroll-snap-type: y mandatory`),
 * выбранное — по центру на серой полосе (её рисует родитель `.ti-wheels`), соседние бледнее и меньше:
 * при прокрутке строкам у центра ставим `--d` — расстояние до него в строках, а opacity/scale считает CSS.
 *
 * Значение меняется, когда барабан остановился (120 мс без событий scroll и палец отпущен). Остановился на
 * закрытом значении (min/max) — сам доезжает до ближайшего открытого. Нажали на строку — она выбрана и
 * приезжает в центр (в jsdom прокрутки нет — выбор кликом работает и там). Колёсико мыши — на одну строку
 * за щелчок. Клавиатура: ↑/↓ — на шаг, Home/End — первое/последнее, Enter — `onEnter`.
 *
 * `loop` — барабан по кругу, как день и месяц в iPhone (дата рождения, layout/BirthWheels): за «31» снова «1», за
 * «декабрём» — «январь», выше первой строки не пусто. Список повторён несколько раз подряд; настоящие строки — средняя
 * копия, остальные — её отражения для прокрутки (читалке экрана не видны). Остановился на отражении — незаметно
 * возвращаемся на ту же строку средней копии, и в обе стороны снова есть запас.
 *
 * Доступность: `role="listbox"` с `aria-label`, строки — `role="option"` с `aria-selected`; фокус — на самом
 * списке, текущая строка — `aria-activedescendant`.
 */
export function Wheel({ label, items, value, onChange, onEnter, className, loop = false }: {
  label: string
  items: WheelItem[]
  value: string | null
  onChange: (value: string) => void
  onEnter?: () => void
  className?: string
  loop?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const ids = useId()
  const index = items.findIndex((i) => i.value === value)
  const key = items.map((i) => i.value).join()
  /** Копий списка подряд (нечётное число: средняя — настоящая); не по кругу — одна */
  const copies = loop && items.length > 1 ? 2 * Math.ceil(LOOP_ROWS / items.length) + 1 : 1
  const mid = (copies - 1) / 2
  const shownKey = useRef<string | null>(null)
  const timer = useRef(0)
  const held = useRef(false)
  const latest = useRef({ items, value, onChange, copies })
  useLayoutEffect(() => {
    latest.current = { items, value, onChange, copies }
  })

  const rowHeight = () => box.current?.querySelector<HTMLElement>('.ti-opt')?.offsetHeight || 44
  /** Строки, которым расстояние до центра поставили в прошлый раз */
  const near = useRef<HTMLElement[]>([])
  /**
   * Строкам у центра — расстояние до него (0…3): из него CSS считает бледность и размер. Видно пять строк, поэтому
   * красим только соседние: в длинном барабане (год, день и месяц по кругу) строк сотни, а красить надо на каждом кадре
   * прокрутки. Остальные — «далеко» (значение по умолчанию в CSS); кто ушёл из окна — снова «далеко».
   */
  const paint = () => {
    const el = box.current
    if (!el) return
    const at = el.scrollTop / rowHeight()
    // Дети списка: отступ, строки, отступ
    const count = el.children.length - 2
    const rows: HTMLElement[] = []
    for (let i = Math.max(Math.floor(at) - 4, 0); i <= Math.min(Math.ceil(at) + 4, count - 1); i++) {
      const row = el.children[i + 1] as HTMLElement
      row.style.setProperty('--d', Math.min(Math.abs(i - at), 3).toFixed(2))
      rows.push(row)
    }
    for (const row of near.current) if (!rows.includes(row)) row.style.removeProperty('--d')
    near.current = rows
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
    const i = index >= 0 ? index : Math.max(nearestEnabled(items, 0), 0)
    // По кругу едем к ближайшему повтору строки («31» → «1» — на одну строку вниз, а не на тридцать вверх)
    const el = box.current
    const around = fresh || !el ? mid : Math.min(Math.max(Math.round((el.scrollTop / rowHeight() - i) / items.length), 0), copies - 1)
    scrollToIndex(around * items.length + i, !fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- позиция зависит только от выбранной строки и списка
  }, [index, key])

  /** Барабан остановился: значение под полосой; закрытое — доехать до ближайшего открытого. */
  const settle = () => {
    const el = box.current
    if (!el || held.current) return
    const { items: list, value: current, onChange: change, copies: times } = latest.current
    const n = list.length
    const rows = times === 1 ? list : Array.from({ length: n * times }, (_, r) => list[r % n]!)
    const at = Math.min(Math.max(Math.round(el.scrollTop / rowHeight()), 0), rows.length - 1)
    const to = nearestEnabled(rows, at)
    if (to < 0) return
    if (to !== at || rows[to]!.value === current) scrollToIndex(to, true)
    // По кругу: встали на отражение — та же строка средней копии, без анимации: на вид ничего не меняется
    const home = ((times - 1) / 2) * n + (to % n)
    if (to === at && home !== to) {
      el.scrollTop = home * rowHeight()
      paint()
    }
    if (rows[to]!.value !== current) change(rows[to]!.value)
  }
  const later = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(settle, 120)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** На `by` выбираемых строк вверх/вниз от текущей. По кругу за последней — снова первая. */
  const step = (by: number) => {
    const { items: list, value: current, onChange: change, copies: times } = latest.current
    const enabled = list.map((item, i) => (item.disabled ? -1 : i)).filter((i) => i >= 0)
    if (enabled.length === 0) return
    const at = list.findIndex((i) => i.value === current)
    let next: number
    if (by === Infinity) next = enabled[enabled.length - 1]!
    else if (by === -Infinity) next = enabled[0]!
    else if (at < 0) next = enabled[0]!
    else {
      const after = enabled.filter((i) => i > at)
      const before = enabled.filter((i) => i < at)
      // Вниз: следующие по порядку, по кругу — потом с начала. Вверх — то же в обратную сторону
      const down = times > 1 ? [...after, ...before] : after
      const up = (times > 1 ? [...after, ...before] : before).reverse()
      const candidates = by > 0 ? down : up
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
      {Array.from({ length: copies }, (_, copy) => items.map((item, i) => {
        const real = copy === mid
        return (
          <div key={`${copy}:${item.value}`} id={real ? `${ids}-${i}` : undefined} role={real ? 'option' : 'presentation'} aria-hidden={real ? undefined : true}
            className="ti-opt num" aria-selected={real ? i === index : undefined} data-picked={i === index || undefined} aria-disabled={item.disabled || undefined}
            onClick={() => !item.disabled && item.value !== value && onChange(item.value)}>{item.label ?? item.value}</div>
        )
      }))}
      <div className="ti-wheel-pad" aria-hidden="true" />
    </div>
  )
}
