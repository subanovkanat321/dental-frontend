import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/** «Я → Мои цифры» (2026-12-14): итоги, цели месяца от Tish (врач их не меняет), месяц к месяцу, таблица руководителю. Данные вымышленные. */

type Me = Schemas['BookingViewsMe']

const STATS: Schemas['DoctorStatsView'] = {
  doctorId: 1, doctorName: 'Айгерим Садыкова', visits: 154, patients: 75, month: '2026-12',
  thisMonth: { visits: 95, newPatients: 6, revenueSom: 120000 }, lastMonth: { visits: 110, newPatients: 8, revenueSom: 150000 },
  rating: 4.8, reviews: 31, fiveStars: 22, returningPercent: 64, busiestWeekday: 2,
  topServices: [{ name: 'Пломба', count: 40 }, { name: 'Чистка', count: 25 }],
  goals: [
    { kind: 'VISITS', target: 140, done: 95, basis: 'AVERAGE', average: 115, percent: 68, perDay: 2 },
    { kind: 'NEW_PATIENTS', target: 10, done: 6, basis: 'STARTER', percent: 60, perDay: 1 },
  ],
  workDaysLeft: 12, rank: { metric: 'VISITS', place: 1, of: 3 },
}

function as(who: Me, stats = STATS) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/doctor-stats', () => HttpResponse.json(stats)),
    http.get('*/api/doctor-stats/clinic', () => HttpResponse.json({ month: '2026-12', rows: [
      { doctorId: 1, name: 'Айгерим Садыкова', visits: 95, visitsGoal: 140, newPatients: 6, newPatientsGoal: 10, revenueSom: 120000, rating: 4.8, reviews: 31, patients: 75, patientsGoal: 79, visitsPercent: 67, newPatientsPercent: 60, patientsPercent: 94, goalPercent: 64 },
      { doctorId: 2, name: 'Дастан Т.', visits: 40, visitsGoal: 50, newPatients: 2, newPatientsGoal: 5, reviews: 0, patients: 20, patientsGoal: 23, visitsPercent: 80, newPatientsPercent: 40, patientsPercent: 86, goalPercent: 60 },
    ] } satisfies Schemas['DoctorStatsTable'])),
  )
}

afterEach(() => window.history.replaceState(null, '', '/'))

async function open() {
  window.location.hash = '/me/stats'
  renderApp()
  return screen.findByRole('region', { name: 'Мои цифры' })
}

test('врач: итоги, место, цели от Tish с прогрессом и объяснением, без кнопок «изменить цель»', async () => {
  as({ ...me, admin: false })
  const page = await open()
  expect(await within(page).findByText('🏆 1-е место в клинике по приёмам в этом месяце')).toBeInTheDocument()
  expect(within(page).getByRole('list', { name: 'Достижения' })).toHaveTextContent('100 приёмов')
  const bar = within(page).getByRole('progressbar', { name: 'Приёмов в этом месяце: 95 из 140' })
  expect(bar).toHaveAttribute('aria-valuenow', '68')
  expect(page).toHaveTextContent('95 из 140')
  expect(page).toHaveTextContent('Осталось 45 · по 2 в день')
  expect(page).toHaveTextContent('на 20% больше вашего среднего (115 в месяц)')
  expect(page).toHaveTextContent('стартовая цель: истории пока мало')
  expect(page).toHaveTextContent('вторник')
  expect(page).toHaveTextContent('Пломба')
  expect(within(page).queryByRole('button', { name: /цел/i })).not.toBeInTheDocument()
  expect(within(page).queryByRole('textbox')).not.toBeInTheDocument()
  // Таблица врачей — только руководителю
  expect(within(page).queryByRole('heading', { name: 'Врачи клиники в этом месяце' })).not.toBeInTheDocument()
})

test('руководитель видит таблицу всех врачей', async () => {
  as(me)
  const page = await open()
  expect(await within(page).findByRole('heading', { name: 'Врачи клиники в этом месяце' })).toBeInTheDocument()
  expect(await within(page).findByText('Дастан Т.')).toBeInTheDocument()
})

test('без места в клинике — ни слова о рейтинге', async () => {
  as({ ...me, admin: false }, { ...STATS, rank: undefined })
  const page = await open()
  await within(page).findByRole('list', { name: 'Достижения' })
  expect(page).not.toHaveTextContent(/место|тройке/)
})
