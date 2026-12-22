import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { CashForecastTile } from './CashForecastTile'

const view: Schemas['CashForecastView'] = {
  today: '2026-12-21', avgDaySom: 15_000, avgCheckSom: 4_000, sampleDays: 28, debtsNoDateSom: 9_000, totalSom: 330_000,
  weeks: [
    { from: '2026-12-21', to: '2026-12-27', receivedSom: 30_000, bookedSom: 50_000, bookedVisits: 10, fillSom: 20_000, forecastSom: 100_000, debtsDueSom: 0, current: true },
    { from: '2026-12-28', to: '2027-01-03', receivedSom: 0, bookedSom: 20_000, bookedVisits: 4, fillSom: 100_000, forecastSom: 120_000, debtsDueSom: 12_000, current: false },
  ],
}

test('прогноз кассы: недели, долги по сроку отдельно, формула', async () => {
  server.use(http.get('*/api/appointments/cash-forecast', () => HttpResponse.json(view)))
  render(<QueryClientProvider client={new QueryClient()}><CashForecastTile /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Прогноз кассы на 8 недель' })
  expect(tile).toHaveTextContent(/Всего за 8 недель\s*330\s000 сом/)
  const rows = within(tile).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent(/сейчас.*100\s000 сом/)
  expect(rows[1]).toHaveTextContent(/120\s000 сом.*долги по сроку 12\s000 сом/)
  expect(tile).toHaveTextContent(/Ещё долги без срока оплаты: 9\s000 сом/)
  await userEvent.click(within(tile).getByText('Как считали прогноз'))
  expect(tile).toHaveTextContent(/Расходы клиники в прогноз не входят/)
})

test('не руководитель (403) — плитки нет', async () => {
  render(<QueryClientProvider client={new QueryClient()}><CashForecastTile /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 200))
  expect(screen.queryByRole('region', { name: 'Прогноз кассы на 8 недель' })).toBeNull()
})
