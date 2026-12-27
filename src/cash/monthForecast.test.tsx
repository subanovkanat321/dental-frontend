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
  lastMonthToDateSom: 100_000, newPatientsSoFar: 0,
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

test('цели нет — «Поставить цель» с подсказкой от прошлого месяца; сохранили — капсула и «отстаём» с суммой в день', async () => {
  let goal: Schemas['MonthGoalsGoal'] = {}
  const sent: unknown[] = []
  server.use(
    http.get('*/api/appointments/month-forecast', () => HttpResponse.json({ ...forecast, goalSom: goal.revenueSom, newPatientsGoal: goal.newPatients,
      newPatientsSoFar: 4 })),
    http.put('*/api/appointments/month-goal', async ({ request }) => {
      expect(new URL(request.url).searchParams.get('month')).toBe('2026-12')
      goal = (await request.json()) as Schemas['MonthGoalsGoal']
      sent.push(goal)
      return HttpResponse.json(goal)
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  await userEvent.click(await screen.findByRole('button', { name: '🎯 Поставить цель месяца' }))
  // Подсказка: 400 000 + 10% = 440 000
  expect(screen.getByLabelText('Цель по выручке, сом')).toHaveValue('440000')
  await userEvent.clear(screen.getByLabelText('Цель по выручке, сом'))
  await userEvent.type(screen.getByLabelText('Цель по выручке, сом'), '500000')
  await userEvent.type(screen.getByLabelText('Цель по новым пациентам'), '10')
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(sent).toEqual([{ revenueSom: 500000, newPatients: 10 }])
  const box = await screen.findByLabelText('Цель месяца')
  // 120 000 из 500 000 = 24%; прогноз 410 000 — не хватает 90 000; (500 000 − 120 000 − 80 000) / 18 дней = 16 667
  expect(box).toHaveTextContent(/Цель месяца24%от цели 500\s000 сом/)
  const bar = within(box).getByRole('progressbar', { name: 'Получено от цели' })
  expect(bar).toHaveAttribute('aria-valuenow', '24')
  expect(within(box).getByRole('status')).toHaveTextContent('Отстаём от цели')
  // Засечки на капсуле — куда приведёт прогноз; те же засечки — перед строкой с прогнозом
  expect(bar.parentElement).toHaveAttribute('title', 'Прогноз на конец месяца: 82% цели')
  expect(within(box).getByLabelText('Цель месяца: числа')).toHaveTextContent(
    /^Прогноз на конец месяца82%По прогнозу не хватит90\s000 сомНужно в рабочий день≈ 16\s667 сомНовых пациентов4 из 10$/)
  expect(within(box).getByRole('button', { name: 'Изменить цель' })).toBeInTheDocument()
})

test('прогноз дотягивает до цели — «Идём к цели»', async () => {
  server.use(http.get('*/api/appointments/month-forecast', () => HttpResponse.json({ ...forecast, forecastSom: 412_000, goalSom: 400_000 })))
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  const box = await screen.findByLabelText('Цель месяца')
  expect(within(box).getByRole('status')).toHaveTextContent('Идём к цели')
  expect(within(box).getByLabelText('Цель месяца: числа')).toHaveTextContent(/^Прогноз на конец месяца103%$/)
  // Хватает с запасом — отмечать на шкале нечего
  expect(box.querySelector('.capsule-mark')).toBeNull()
})

test('цель получена — «Цель выполнена» без прогноза; цель только по новым пациентам — крупно «4 из 10»', async () => {
  let view: Schemas['MonthForecastView'] = { ...forecast, soFarSom: 420_000, goalSom: 400_000 }
  server.use(http.get('*/api/appointments/month-forecast', () => HttpResponse.json(view)))
  const { unmount } = render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  const box = await screen.findByLabelText('Цель месяца')
  expect(box).toHaveTextContent(/105%от цели 400\s000 сом/)
  expect(within(box).getByRole('status')).toHaveTextContent('Цель выполнена')
  expect(within(box).queryByLabelText('Цель месяца: числа')).toBeNull()
  unmount()

  view = { ...forecast, newPatientsGoal: 10, newPatientsSoFar: 4 }
  render(<QueryClientProvider client={new QueryClient()}><MonthForecastTile /></QueryClientProvider>)
  const fresh = await screen.findByLabelText('Цель месяца')
  expect(fresh).toHaveTextContent('Цель месяца4 из 10новых пациентов')
  expect(within(fresh).getByRole('progressbar', { name: 'Новых пациентов: 4 из 10' })).toHaveAttribute('aria-valuenow', '40')
  expect(within(fresh).getByRole('status')).toHaveTextContent('Осталось 6')
})
