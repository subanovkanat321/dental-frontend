import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const debt = (id: number, patient: string, extra: Partial<Schemas['PaymentQueryDebt']> = {}) => ({
  appointmentId: id, patientId: id, patient, doctorId: 1, doctor: 'Айгерим Садыкова', startAt: `${todayIn()}T04:00:00Z`, chargeSom: 0, paidSom: 0,
  debtSom: 0, unpaidAtDesk: false, ...extra,
}) satisfies Schemas['PaymentQueryDebt']

const admin: Schemas['BookingViewsMe'] = { ...me, hasReception: true }

function backend(who: Schemas['BookingViewsMe'], o: { forecast?: Partial<Schemas['MonthForecastView']> } = {}) {
  const today = todayIn()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/revenue', ({ request }) => {
      const q = new URL(request.url).searchParams
      const day = q.get('from') === today && q.get('to') === today
      return HttpResponse.json({ totalSom: 0, paidCount: 0, unpaidCount: 0, freeCount: 0, prepaidCount: 0, debtCount: 0, debtSom: 0, partialCount: 0,
        partialDebtSom: 0, discountCount: 0, discountSom: 0, byMethod: {}, days: [],
        cash: { totalSom: day ? 18500 : 250000, paymentsCount: 3, byMethod: {}, days: [], depositsSom: 0, openingDebtsSom: 0, advancesSom: 0, giftsSom: 0, refundsSom: 0 } } satisfies Schemas['RevenueView'])
    }),
    http.get('*/api/appointments/debts', () => HttpResponse.json([
      debt(7, 'Вымышленный Бакыт', { debtSom: 10000 }), debt(8, 'Вымышленная Асель', { debtSom: 5000 }), debt(9, 'Вымышленная Асель', { patientId: 8, debtSom: 0 }),
    ])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([debt(11, 'Вымышленный Нурлан', { chargeSom: 3000 }), debt(12, 'Вымышленная Жибек', { chargeSom: 2000 })])),
    ...(o.forecast ? [http.get('*/api/appointments/month-forecast', () => HttpResponse.json({
      month: today.slice(0, 7), today, soFarSom: 300000, bookedSom: 0, bookedVisits: 0, fillSom: 0, fillDays: 0, avgDaySom: 0, avgCheckSom: 0, sampleDays: 0,
      workDaysLeft: 10, forecastSom: 500000, lastMonthSom: 400000, lastMonthToDateSom: 200000, newPatientsSoFar: 4, ...o.forecast,
    } satisfies Schemas['MonthForecastView']))] : []),
  )
}

beforeEach(() => {
  window.location.hash = '/cash/money'
  localStorage.clear()
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель: сегодня в кассе, цель полосой, долги; карточки «К оплате» и «Должники → Напомнить»', async () => {
  backend(admin, { forecast: { goalSom: 600000 } })
  renderApp()
  const summary = await screen.findByRole('group', { name: 'Касса сегодня' })
  await waitFor(() => expect(summary).toHaveTextContent(/сегодня в кассе\s*18\s500 сом/))
  await waitFor(() => expect(summary).toHaveTextContent(/долги пациентов\s*15\s000 сом/))
  await waitFor(() => expect(within(summary).getByRole('progressbar', { name: 'Цель месяца' })).toHaveAttribute('aria-valuenow', '50'))
  const cards = await screen.findByRole('list', { name: 'Что сделать сегодня' })
  await waitFor(() => expect(within(cards).getByRole('button', { name: /^2 — ждут оплаты у стойки\. Принять/ })).toBeInTheDocument())
  // Должников — пациентов, не строк долга
  await userEvent.click(within(cards).getByRole('button', { name: /^2 — должников ждут напоминания\. Напомнить/ }))
  await waitFor(() => expect(window.location.hash).toBe('#/cash/debtors'))
})

test('баннер настройки — один; «✕» скрывает его на устройстве, следом — следующий', async () => {
  // QR банка не добавлен (server.ts), цели нет; бонусы включены
  backend(admin, { forecast: {} })
  renderApp()
  const qr = await screen.findByRole('complementary', { name: 'Совет: QR на оплату с суммой' })
  expect(within(qr).getByRole('link', { name: /Добавить QR/ })).toHaveAttribute('href', '#/clinic/about/payment')
  // Цель месяца — тоже не поставлена, но баннер один
  expect(screen.queryByRole('complementary', { name: 'Совет: Цель месяца' })).not.toBeInTheDocument()
  await userEvent.click(within(qr).getByRole('button', { name: 'Скрыть совет' }))
  expect(screen.queryByRole('complementary', { name: /QR на оплату/ })).not.toBeInTheDocument()
  expect(localStorage.getItem('tish.today-banner.bank-qr')).toBe('1')
  const goal = screen.getByRole('complementary', { name: 'Совет: Цель месяца' })
  expect(within(goal).getByRole('link', { name: /Поставить цель/ })).toHaveAttribute('href', '#/cash/analytics')
})

test('регистратура (без денег) и ассистент — без сводки и карточек кассы', async () => {
  backend({ ...me, admin: false, reception: true, doctorId: undefined, hasReception: true })
  const { unmount } = renderApp()
  expect(await screen.findByRole('heading', { name: /К оплате на кассе/ })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Касса сегодня' })).not.toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Что сделать сегодня' })).not.toBeInTheDocument()
  unmount()
  backend({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  expect(screen.queryByRole('group', { name: 'Касса сегодня' })).not.toBeInTheDocument()
})
