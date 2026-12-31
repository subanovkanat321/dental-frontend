import { useLayoutEffect, useRef, useState } from 'react'

/**
 * Какие кнопки ряда встанут в одну строку вместе с «Ещё» (more — её ширина): первые по порядку, а выбранная (must) — всегда, вместо
 * последней из них. Помещаются все — «Ещё» не нужна.
 */
export function fitRow(widths: readonly number[], room: number, more: number, gap: number, must = -1): number[] {
  const all = widths.map((_, i) => i)
  const total = (row: number[]) => row.reduce((sum, i) => sum + widths[i]! + gap, 0)
  if (total(all) - gap <= room) return all
  for (let n = widths.length - 1; n > 0; n--) {
    const row = all.slice(0, n)
    if (must >= n) row[n - 1] = must
    if (total(row) + more <= room) return row
  }
  return [Math.max(must, 0)]
}

/** Ширина с долями: на целых набегает пиксель, и последняя кнопка уезжает на вторую строку. */
const widthOf = (el: Element) => el.getBoundingClientRect().width

type Measured = { of: string; widths: number[]; more: number; gap: number; room: number }

/**
 * Ряд кнопок в одну строку на любом языке и экране: ширины — настоящие, с экрана. Последний ребёнок ряда — «Ещё». of — что написано на
 * кнопках (сменилось — меряем заново): пока не померили, в ряду все кнопки, посетитель этого не видит (useLayoutEffect).
 * Возвращает номера кнопок или null — показать все.
 */
export function useRowFit(on: boolean, of: string, must: number) {
  const row = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<Measured | null>(null)
  const fresh = measured?.of === of ? measured : null
  useLayoutEffect(() => {
    const el = row.current
    if (!on || fresh || !el) return
    const widths = [...el.children].map(widthOf)
    const more = widths.pop() ?? 0
    setMeasured({ of, widths, more, gap: parseFloat(getComputedStyle(el).columnGap) || 0, room: widthOf(el) })
  }, [on, of, fresh])
  // Окно стало уже или шире — ширины кнопок прежние; догрузился шрифт — меряем заново
  useLayoutEffect(() => {
    const el = row.current
    if (!on || !el || typeof ResizeObserver !== 'function') return
    let live = true
    const watch = new ResizeObserver(() => setMeasured((m) => (m && m.room !== widthOf(el) ? { ...m, room: widthOf(el) } : m)))
    watch.observe(el)
    void document.fonts?.ready.then(() => { if (live) setMeasured(null) })
    return () => { live = false; watch.disconnect() }
  }, [on])
  return { row, shown: on && fresh ? fitRow(fresh.widths, fresh.room, fresh.more, fresh.gap, must) : null }
}
