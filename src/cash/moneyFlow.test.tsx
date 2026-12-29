import { fireEvent, render, screen, within } from '@testing-library/react'

import type { Schemas } from '../api/client'
import { MoneyFlow } from './MoneyFlow'

/** «Начислено — получено — осталось»: числа сходятся с «Выручкой» и долгами периода. */

const revenue = (over: Partial<Schemas['RevenueView']> = {}) => ({
  from: '2026-11-01', to: '2026-11-30', totalSom: 9000, debtSom: 2500, partialDebtSom: 1500, paidCount: 3, unpaidCount: 0,
  days: [{ date: '2026-11-02', totalSom: 4000 }, { date: '2026-11-05', totalSom: 5000, debtSom: 1500 }, { date: '2026-11-09', totalSom: 0, debtSom: 2500 }],
  ...over,
}) as Schemas['RevenueView']
const value = (name: string) => screen.getByText(name, { selector: 'dt' }).nextElementSibling

test('итог периода; навели на день — итог на этот день; увели — снова весь период', () => {
  render(<MoneyFlow revenue={revenue()} today="2026-11-10" />)
  expect(value('Начислено')).toHaveTextContent(/13\s000 сом/)
  expect(value('Получено')).toHaveTextContent(/9\s000 сом/)
  expect(value('Осталось')).toHaveTextContent(/4\s000 сом/)
  const plot = screen.getByRole('img', { name: /начислено 13\s000 сом, получено 9\s000 сом/ })
  plot.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) })
  // Десять дней до «сегодня»: 5 ноября — пятая десятая ширины
  fireEvent.pointerMove(plot, { clientX: 45 })
  expect(value('Начислено')).toHaveTextContent(/10\s500 сом/)
  expect(value('Осталось')).toHaveTextContent(/1\s500 сом/)
  expect(screen.getByText(/С начала периода по .*5 ноября/)).toBeInTheDocument()
  fireEvent.pointerLeave(plot)
  expect(value('Начислено')).toHaveTextContent(/13\s000 сом/)
})

test('один день или пусто — только числа, без графика', () => {
  const view = render(<MoneyFlow revenue={revenue({ from: '2026-11-10', to: '2026-11-10' })} today="2026-11-10" />)
  expect(screen.queryByRole('img')).toBeNull()
  view.unmount()
  render(<MoneyFlow revenue={revenue({ totalSom: 0, debtSom: 0, partialDebtSom: 0, days: [] })} today="2026-11-10" />)
  expect(within(screen.getByRole('region', { name: 'Начислено и получено' })).queryByRole('img')).toBeNull()
  expect(value('Осталось')).toHaveTextContent('0 сом')
})
