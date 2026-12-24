import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { addDays, todayIn } from '../lib/time'
import { DayCalendar, DayStrip } from './DayCalendar'
import { dayName, monthOf, monthTitle, moveMonth, yearFrom, yearMonths } from './dayCalendarDates'

test('год — 53 недели с понедельника, подпись месяца — над неделей с 1-м числом', () => {
  expect(yearFrom('2026-12-24')).toBe('2025-12-22')
  const months = yearMonths('2025-12-22', '2026-12-24')
  expect(months).toHaveLength(12)
  expect(months[0]).toEqual({ key: '2026-01', title: 'янв', column: 2 })
  expect(moveMonth('2026-01', -1)).toBe('2025-12')
})

test('месяц и год: что было в день — словами, стрелки ведут по дням, будущее не нажимается', async () => {
  const today = todayIn()
  const user = userEvent.setup()
  render(<DayCalendar label="Приёмы по дням" days={new Map([[today, { strength: 1, count: 5, text: 'пришли 5, не пришли 1', mark: true }]])}
    emptyText="приёмов не было" legend={['нет', 'есть']} summary={(from, to) => `${from}…${to}`} />)
  await user.click(screen.getByRole('button', { name: 'Год' }))
  const grid = screen.getByRole('group', { name: 'Приёмы по дням' })
  expect(screen.getByText(`${yearFrom(today)}…${today}`)).toBeInTheDocument()
  const cell = within(grid).getByRole('button', { name: `${dayName(today)}: пришли 5, не пришли 1` })
  expect(cell).toHaveAttribute('aria-pressed', 'true')
  cell.focus()
  await user.keyboard('{ArrowLeft}')
  expect(within(grid).getByRole('button', { name: `${dayName(addDays(today, -7))}: приёмов не было` })).toHaveFocus()

  await user.click(screen.getByRole('button', { name: 'Месяц' }))
  expect(screen.getByText(monthTitle(monthOf(today)))).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Следующий месяц' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Предыдущий месяц' }))
  expect(screen.getByText(monthTitle(moveMonth(monthOf(today), -1)))).toBeInTheDocument()
})

test('полоска двух недель — словами для экранного диктора', () => {
  const today = todayIn()
  render(<DayStrip label="Заходили" days={new Set([today, addDays(today, -3), addDays(today, -40)])} />)
  expect(screen.getByRole('img', { name: 'Заходили: 2 из 14 последних дней' })).toBeInTheDocument()
})
