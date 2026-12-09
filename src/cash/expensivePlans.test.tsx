import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { ExpensivePlansTile } from './ExpensivePlansTile'

type Board = Schemas['PlanStatesExpensiveBoard']

/** «Дорогие планы» в «Аналитике»: порог, статус, тишина и «молчит». Пациенты вымышленные. */
const board = (minSom: number): Board => ({
  minSom, quietDays: 30, total: minSom > 300_000 ? 0 : 2, totalSom: minSom > 300_000 ? 0 : 520_000, quiet: minSom > 300_000 ? 0 : 1,
  plans: minSom > 300_000 ? [] : [
    { patientId: 1, fullName: 'Айгуль Т.', status: 'AGREED', totalSom: 310_000, leftSom: 310_000, done: 0, total: 6,
      lastVisit: '2026-10-20T04:00:00Z', lastContact: '2026-10-20T04:00:00Z', silentDays: 50, booked: false, quiet: true, doctor: 'Айгерим' },
    { patientId: 2, fullName: 'Бакыт М.', status: 'IN_PROGRESS', totalSom: 210_000, leftSom: 90_000, done: 3, total: 5,
      lastVisit: '2026-12-01T04:00:00Z', lastContact: '2026-12-01T04:00:00Z', silentDays: 8, booked: true, quiet: false },
  ],
})

function renderTile(seen: number[]) {
  server.use(http.get('*/api/plans/expensive', ({ request }) => {
    const min = Number(new URL(request.url).searchParams.get('minSom'))
    seen.push(min)
    return HttpResponse.json(board(min > 300_000 ? 1_000_000 : min))
  }))
  render(<QueryClientProvider client={new QueryClient()}><ExpensivePlansTile /></QueryClientProvider>)
}

test('список дорогих планов: сумма, статус, «молчит N дней», записан; порог — кнопками', async () => {
  const seen: number[] = []
  renderTile(seen)
  const tile = await screen.findByRole('region', { name: 'Дорогие планы' })
  expect(seen[0]).toBe(150_000)
  expect(tile).toHaveTextContent(/2 плана · на 520\s000 сом/)
  const rows = within(within(tile).getByRole('list', { name: 'Пациенты с дорогим планом' })).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Айгуль Т.молчит 50 дней')
  expect(rows[0]).toHaveTextContent(/310\s000 сом/)
  expect(rows[0]).toHaveTextContent('Согласован')
  expect(rows[0]).toHaveTextContent('Айгерим')
  expect(rows[1]).toHaveTextContent('В работе')
  expect(rows[1]).toHaveTextContent(/осталось 90\s000 сом/)
  expect(rows[1]).toHaveTextContent('записан')
  expect(rows[1]).not.toHaveTextContent('молчит')
  await userEvent.click(within(tile).getByRole('button', { name: /от 100\s000/ }))
  expect(seen).toContain(100_000)
})

test('нет дорогих планов — плитки нет', async () => {
  server.use(http.get('*/api/plans/expensive', () => HttpResponse.json(board(1_000_000))))
  render(<QueryClientProvider client={new QueryClient()}><ExpensivePlansTile /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Дорогие планы' })).not.toBeInTheDocument()
})
