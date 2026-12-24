import type { Schemas } from '../api/client'
import { squeeze } from './squeeze'
import { countFlow, layoutFlow } from './visitFlowMath'

const row = (status: string, more: Partial<Schemas['AppointmentServiceReportRow']> = {}) => ({ id: 1, status, ...more })

test('путь записи: долг важнее оплаты, 0 сом — бесплатно, нет суммы — оплату не внесли', () => {
  expect(countFlow([
    row('DONE', { paidSom: 3000 }), row('DONE', { paidSom: 1000, debtSom: 500 }), row('DONE', { paidSom: 0 }), row('DONE'),
    row('CANCELLED'), row('NO_SHOW'), row('SCHEDULED'),
  ])).toEqual({ done: 4, cancelled: 1, noShow: 1, waiting: 1, paid: 1, debt: 1, free: 1, unpaid: 1 })
})

test('путь записи: ленты складываются в столбик, подписи не налезают даже у единиц', () => {
  const { nodes, bands, height, text } = layoutFlow({ done: 96, cancelled: 2, noShow: 1, waiting: 1, paid: 93, debt: 1, free: 1, unpaid: 1 })
  for (const column of [1, 2]) {
    const list = nodes.filter((n) => n.column === column)
    list.slice(1).forEach((n, k) => expect(n.textTop).toBeGreaterThanOrEqual(list[k]!.textTop + list[k]!.textHeight))
    expect(list.at(-1)!.textTop + list.at(-1)!.textHeight).toBeLessThanOrEqual(height)
    expect(list.every((n) => n.textHeight >= 36)).toBe(true)
  }
  expect(bands).toHaveLength(8)
  expect(text).toBe('записей 100: пришли 96, отменили 2, не пришли 1, без отметки 1; из пришедших: оплачено 93, с долгом 1, бесплатно 1, нет оплаты 1')
})

test('мини-график: длинный период складывается в группы без потери суммы', () => {
  const year = Array.from({ length: 366 }, () => 1)
  const short = squeeze(year)
  expect(short.length).toBeLessThanOrEqual(31)
  expect(short.reduce((a, b) => a + b, 0)).toBe(366)
  expect(squeeze([1, 2, 3])).toEqual([1, 2, 3])
})
