import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { MonthForecastTile } from './MonthForecastTile'

/** Плитки руководителя: выручка месяца, прогноз и прошлый месяц; формула прогноза — по нажатию. */
const forecast: Schemas['MonthForecastView'] = {
  month: '2026-12', today: '2026-12-09', soFarSom: 120_000, bookedSom: 80_000, bookedVisits: 12, fillSom: 210_000, fillDays: 14,
  avgDaySom: 15_000, avgCheckSom: 4_000, sampleDays: 28, workDaysLeft: 18, forecastSom: 410_000, lastMonthSom: 400_000,
  lastMonthToDateSom: 100_000,
}

test('плитки: уже получено, прогноз, прошлый месяц; формула под плитками', async () => {
  server.use(http.get('*/api/appointments/month-forecast', () => HttpResponse.json(forecast)))
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Выручка месяца и прогноз' })
  const tiles = within(within(tile).getByRole('list', { name: 'Выручка месяца: числа' })).getAllByRole('listitem')
  expect(tiles[0]).toHaveTextContent(/Уже получено120\s000 сом▲ 20% · ноябрь по 9-е: 100\s000 сом/)
  expect(tiles[1]).toHaveTextContent(/Прогноз на конец месяца410\s000 сом▲ 3% к прошлому месяцу/)
  expect(tiles[2]).toHaveTextContent(/Прошлый месяц \(ноябрь\)400\s000 сом/)
  // Прогноз выше прошлого месяца — звать некого
  expect(within(tile).queryByRole('link', { name: /Позвать пациентов/ })).toBeNull()
  await userEvent.click(within(tile).getByText('Как считали прогноз'))
  expect(within(tile).getByLabelText('Формула прогноза')).toHaveTextContent(
    /120\s000 сом уже получено \+ 80\s000 сом записано вперёд \(12 приёмов по сумме услуг\) \+ 210\s000 сом — средняя выручка дня 15\s000 сом в 14 дней, где записано меньше = 410\s000 сом/)
})

test('прогноз ниже прошлого месяца — ссылка «Позвать пациентов снова»', async () => {
  server.use(http.get('*/api/appointments/month-forecast', () => HttpResponse.json({ ...forecast, lastMonthSom: 600_000 })))
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Выручка месяца и прогноз' })
  expect(within(tile).getByText(/дней с пустыми окнами: 14/)).toBeInTheDocument()
  expect(within(tile).getByRole('link', { name: 'Позвать пациентов снова ›' })).toHaveAttribute('href', '#/patients/comeback')
})

test('не руководитель (403) — плиток нет', async () => {
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Выручка месяца и прогноз' })).not.toBeInTheDocument()
})
