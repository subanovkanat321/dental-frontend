import type { Schemas } from '../api/client'

type Row = Schemas['AppointmentServiceReportRow']

export type FlowCounts = {
  done: number; cancelled: number; noShow: number; waiting: number
  paid: number; debt: number; free: number; unpaid: number
}

/** Приёмы периода → сколько пришли и что с оплатой. Долг важнее «оплачено»: часть внесли, но деньги ещё ждём. */
export function countFlow(rows: Row[]): FlowCounts {
  const c: FlowCounts = { done: 0, cancelled: 0, noShow: 0, waiting: 0, paid: 0, debt: 0, free: 0, unpaid: 0 }
  for (const r of rows) {
    if (r.status === 'CANCELLED') c.cancelled++
    else if (r.status === 'NO_SHOW') c.noShow++
    else if (r.status !== 'DONE') c.waiting++
    else {
      c.done++
      if ((r.debtSom ?? 0) > 0) c.debt++
      else if (r.paidSom == null) c.unpaid++
      else if (r.paidSom > 0) c.paid++
      else c.free++
    }
  }
  return c
}

/** Высота столбика «Записи» и минимум под подпись в две строки. */
const FULL = 190
const LABEL = 36
const GAP = 8

type Node = { key: string; name: string; value: number; color: string; column: 0 | 1 | 2; top: number; height: number; textTop: number; textHeight: number }
type Band = { key: string; path: string; color: string; title: string }

export function layoutFlow(c: FlowCounts): { height: number; nodes: Node[]; bands: Band[]; text: string } {
  const total = c.done + c.cancelled + c.noShow + c.waiting
  const k = total ? FULL / total : 0
  const column = (at: 1 | 2, items: [string, string, number, string][]): Node[] => {
    let y = 0
    return items.filter(([, , v]) => v > 0).map(([key, name, value, color]) => {
      const height = Math.max(3, value * k)
      const slot = Math.max(height, LABEL)
      const node: Node = { key, name, value, color, column: at, top: y + (slot - height) / 2, height, textTop: y, textHeight: slot }
      y += slot + GAP
      return node
    })
  }
  const second = column(1, [
    ['done', 'Пришли', c.done, 'var(--chart-1)'],
    ['cancelled', 'Отменили', c.cancelled, 'var(--chart-other)'],
    ['noShow', 'Не пришли', c.noShow, 'var(--chart-bad)'],
    ['waiting', 'Без отметки', c.waiting, 'var(--line-strong)'],
  ])
  const third = column(2, [
    ['paid', 'Оплачено', c.paid, 'var(--chart-1)'],
    ['debt', 'С долгом', c.debt, 'var(--wait-ink)'],
    ['free', 'Бесплатно', c.free, 'var(--chart-other)'],
    ['unpaid', 'Нет оплаты', c.unpaid, 'var(--line-strong)'],
  ])
  const bottom = (list: Node[]) => Math.max(0, ...list.map((n) => n.textTop + n.textHeight))
  const height = Math.max(FULL, bottom(second), bottom(third))
  const start: Node = { key: 'all', name: 'Записи', value: total, color: 'var(--hint)', column: 0,
    top: (height - FULL) / 2, height: FULL, textTop: (height - FULL) / 2, textHeight: FULL }

  /** Ленты из узла: выходят друг под другом, приходят на всю высоту цели. */
  const bandsOf = (from: Node, to: Node[], x0: number, x1: number): Band[] => {
    let y = from.top
    return to.map((n) => {
      const h = n.value * k
      const [a, b, t, u, m] = [y, y + h, n.top, n.top + n.height, (x0 + x1) / 2]
      y += h
      return { key: `${from.key}-${n.key}`, color: n.color, title: `${from.name} → ${n.name}: ${n.value}`,
        path: `M${x0},${a} C${m},${a} ${m},${t} ${x1},${t} L${x1},${u} C${m},${u} ${m},${b} ${x0},${b} Z` }
    })
  }
  const done = second.find((n) => n.key === 'done')
  return {
    height,
    nodes: [start, ...second, ...third],
    bands: [...bandsOf(start, second, 1, 42), ...(done ? bandsOf(done, third, 43, 99) : [])],
    text: `записей ${total}: ${second.map((n) => `${n.name.toLowerCase()} ${n.value}`).join(', ')}`
      + (third.length ? `; из пришедших: ${third.map((n) => `${n.name.toLowerCase()} ${n.value}`).join(', ')}` : ''),
  }
}
