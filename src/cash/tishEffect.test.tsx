import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub , openAnalyticsSection } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'

type Effect = Schemas['TishEffectsEffect']

/** Вымышленная клиника: 3 новых через Tish (12 000), 2 вернули (6 000), долг 3 000 — итог 21 000, без двойного счёта. */
const EFFECT: Effect = {
  totalSom: 21000,
  newPatients: { patients: 3, came: 3, revenueSom: 12000, channels: [{ channel: 'BOT', newPatients: 2, came: 2, revenueSom: 8000 }] },
  returned: { patients: 2, revenueSom: 6000, invited: 5, autoInvited: 1 },
  debts: { patients: 1, collectedSom: 3000 },
  planStages: { stages: 2, patients: 1, som: 4000 },
  noShows: { reminded: 40, remindedNoShow: 2, notReminded: 25, notRemindedNoShow: 4, remindedPercent: 5, notRemindedPercent: 16, reductionPoints: 11 },
  selfBooking: { appointments: 60, selfBooked: 27, percent: 45 },
}

beforeEach(() => {
  fixNow('2026-12-05T12:00:00+06:00')
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

test('«Tish принёс» в аналитике: итог, три категории с правилами, «для сведения», период и выключатель', async () => {
  const periods: string[] = []
  let saved: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/tish-effect', ({ request }) => {
      const period = (new URL(request.url).searchParams.get('period') ?? 'QUARTER') as Schemas['TishEffectControllerView']['period']
      periods.push(period)
      return HttpResponse.json({ period, from: '2026-09-06', to: '2026-12-05', effect: period === 'MONTH' ? { ...EFFECT, totalSom: 9000 } : EFFECT } satisfies Schemas['TishEffectControllerView'])
    }),
    http.put('*/api/clinic/results-sharing', async ({ request }) => {
      saved = await request.json()
      return HttpResponse.json({ shown: true } satisfies Schemas['ResultsSharingControllerSharing'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  await openAnalyticsSection('Реклама и источники')
  const block = await screen.findByRole('region', { name: 'Tish принёс' })
  const big = await within(block).findByLabelText('Итог')
  expect(big).toHaveTextContent(/~21\s000 сом/)
  expect(big).toHaveTextContent('за 3 месяца')
  const parts = within(block).getByRole('list', { name: 'Из чего сложилось' })
  expect(parts).toHaveTextContent(/Новые пациенты через Tish12\s000 сом3 пациента/)
  expect(parts).toHaveTextContent(/Вернули «Позвать снова»6\s000 сом2 пациента · позвали 5, из них Tish сам — 1/)
  expect(parts).toHaveTextContent(/Долги после напоминания3\s000 сом1 пациент/)
  expect(parts).toHaveTextContent('не позже 30 дней после приглашения')
  expect(within(block).getByText('Для сведения — в итог не входит').parentElement).toHaveTextContent('С напоминанием Tish неявок меньше на 11 п. п.')
  expect(within(block).getByText('Как считаем')).toBeInTheDocument()

  await user.click(within(block).getByRole('button', { name: 'За месяц' }))
  await waitFor(() => expect(within(block).getByLabelText('Итог')).toHaveTextContent(/~9\s000 сом/))
  expect(periods).toEqual(expect.arrayContaining(['QUARTER', 'MONTH']))

  const toggle = within(block).getByRole('switch', { name: 'Показывать нашу клинику в результатах Tish' })
  expect(toggle).not.toBeChecked()
  await user.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  expect(saved).toEqual({ shown: true })
})

test('врач не видит «Tish принёс» и не запрашивает его', async () => {
  let asked = false
  const doctor = { ...me, admin: false, doctorId: 1 }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(doctor)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/tish-effect', () => { asked = true; return new HttpResponse(null, { status: 403 }) }),
  )
  const user = userEvent.setup()
  renderApp()
  const tab = await findSub('Аналитика').catch(() => null)
  if (tab) await user.click(tab)
  await new Promise((r) => setTimeout(r, 100))
  expect(screen.queryByRole('region', { name: 'Tish принёс' })).not.toBeInTheDocument()
  expect(asked).toBe(false)
})

test('отчёт за месяц: строка «Tish принёс» со ссылкой на правила; нет эффекта — строки нет', async () => {
  const view = (tish?: Effect): Schemas['MonthReportView'] => ({
    month: '2026-11',
    current: { month: '2026-11', revenueSom: 30000, debtSom: 0, rentReceivedSom: 0, booked: 5, done: 3, cancelled: 1, noShow: 1, noShowPercent: 25, newPatients: 2, returningPatients: 1, avgCheckSom: 10000, doctorsLoadPercent: 42, independent: false, rentUnpaidDoctors: 0, goodsSom: 0 },
    doctors: [], chairs: [], topServices: [], sources: [], conclusions: [], autoSend: false, empty: false, tish,
  })
  let tish: Effect | undefined = EFFECT
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/finance/month-report', () => HttpResponse.json(view(tish))),
  )
  const user = userEvent.setup()
  const first = renderApp()
  await user.click(await findSub('Отчёт за месяц'))
  const line = await screen.findByRole('region', { name: 'Tish принёс' })
  expect(line).toHaveTextContent(/Tish принёс: ~21\s000 сом/)
  expect(line).toHaveTextContent(/новые через Tish — 3 \(12\s000 сом\) · вернули «Позвать снова» — 2 \(6\s000 сом\) · долги после напоминания — 3\s000 сом/)
  expect(within(line).getByRole('link')).toHaveAttribute('href', '#/cash/analytics')
  first.unmount()

  tish = undefined
  window.location.hash = '/cash'
  renderApp()
  await user.click(await findSub('Отчёт за месяц'))
  expect(await screen.findByRole('list', { name: 'Главные числа' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Tish принёс' })).not.toBeInTheDocument()
})
