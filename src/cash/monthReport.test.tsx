import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { readDeepLink } from '../lib/deepLink'
import { me, renderApp, findSub } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'

type Me = Schemas['BookingViewsMe']
type View = Schemas['MonthReportView']

/** Вымышленная клиника: ноябрь к октябрю — как посчитал бы MonthReport на сервере. */
const NOVEMBER: View = {
  month: '2026-11',
  current: {
    month: '2026-11', revenueSom: 30000, debtSom: 2000, costsSom: 7000, profitSom: 23000, rentReceivedSom: 0, booked: 5, done: 3, cancelled: 1,
    noShow: 1, noShowPercent: 25, newPatients: 2, returningPatients: 1, avgCheckSom: 10000, doctorsLoadPercent: 42, chairsLoadPercent: 38,
    independent: false, rentUnpaidDoctors: 0, goodsSom: 4500,
  },
  previous: {
    month: '2026-10', revenueSom: 15000, debtSom: 0, rentReceivedSom: 0, booked: 3, done: 2, cancelled: 1, noShow: 0, noShowPercent: 0,
    newPatients: 2, returningPatients: 0, avgCheckSom: 7500, doctorsLoadPercent: 30, independent: false, rentUnpaidDoctors: 0, goodsSom: 0,
  },
  doctors: [
    { doctorId: 1, name: 'Айгерим Садыкова', revenueSom: 24000, previousRevenueSom: 10000, loadPercent: 55 },
    { doctorId: 2, name: 'Дастан Т.', revenueSom: 6000, previousRevenueSom: 5000, loadPercent: 30 },
  ],
  chairs: [{ chairId: 1, name: 'Синее', loadPercent: 38 }],
  topServices: [{ name: 'Пломба', revenueSom: 24000, visits: 2 }, { name: 'Чистка', revenueSom: 6000, visits: 1 }],
  sources: [{ emoji: '📷', title: 'Инстаграм', patients: 1 }, { patients: 1 }],
  conclusions: ['Неявок стало больше: 25% против 0% — напоминайте пациентам накануне.', 'Выручка выросла на 100%: 30 000 сом против 15 000 сом.'],
  autoSend: true,
  empty: false,
  goal: { revenueSom: 40000, newPatients: 2 },
}

const requested: string[] = []

function backend(who: Me) {
  requested.length = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/finance/month-report', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month') ?? ''
      requested.push(month)
      return HttpResponse.json(month === '2026-11' ? NOVEMBER : { ...NOVEMBER, month, empty: true, previous: undefined, conclusions: [], goal: undefined })
    }),
  )
}

beforeEach(() => {
  fixNow('2026-12-05T12:00:00+06:00')
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель: прошлый месяц — плитки, выводы и разделы с ▲/▼', async () => {
  backend(me)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Отчёт за месяц'))

  const tiles = await screen.findByRole('list', { name: 'Главные числа' })
  expect(requested).toContain('2026-11')
  expect(tiles).toHaveTextContent(/Выручка30\s000 сом▲ 100% к октябрю/)
  expect(tiles).toHaveTextContent(/Прибыль23\s000 сом/)
  expect(tiles).toHaveTextContent('Неявки25%было 0%')
  expect(tiles).toHaveTextContent('Новых пациентов2как было к октябрюповторных 1')
  expect(screen.getByRole('region', { name: 'Выводы' })).toHaveTextContent('Неявок стало больше: 25% против 0%')
  // Цели месяца (V394): что ставил руководитель и что вышло
  expect(screen.getByRole('region', { name: 'Цели месяца' })).toHaveTextContent(/выручка 75% — 30\s000 сом из 40\s000 сом.*новых пациентов 2 из 2 ✅/)

  const money = screen.getByRole('table', { name: 'Деньги' })
  expect(within(money).getByRole('row', { name: /^Прибыль/ })).toHaveTextContent(/23\s000 сом—/)
  expect(within(money).getByRole('row', { name: /Расходы и материалы/ })).toHaveTextContent(/7\s000 сом/)
  // Товары (V380) — своей строкой, не в выручке
  expect(within(money).getByRole('row', { name: /Товары \(продажи пациентам\)/ })).toHaveTextContent(/4\s500 сом/)
  // Неявок больше — это плохо: красным, хотя число выросло
  const noShow = within(screen.getByRole('table', { name: 'Приёмы и пациенты' })).getByRole('row', { name: /Доля неявок/ })
  expect(noShow.querySelector('.tone-bad')).not.toBeNull()
  expect(screen.getByRole('table', { name: 'Выручка по врачам' })).toHaveTextContent(/Айгерим Садыкова24\s000 сом10\s000 сом▲ 140%/)
  expect(screen.getByRole('list', { name: 'Топ-5 услуг по выручке' })).toHaveTextContent('Пломба')
  expect(screen.getByRole('list', { name: 'Новые пациенты по источникам' })).toHaveTextContent('Не указано')
  expect(screen.getByRole('list', { name: 'Загрузка врачей и кресел, % рабочего времени' })).toHaveTextContent('Кресло «Синее»')

  // Другой месяц без приёмов — пусто, без разделов
  await user.click(screen.getByRole('button', { name: 'Предыдущий месяц' }))
  expect(await screen.findByText('За октябрь 2026 приёмов и оплат нет')).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Главные числа' })).not.toBeInTheDocument()
})

test('«Отправить себе в Telegram» и выключатель сводки 1-го числа', async () => {
  backend(me)
  let sent: unknown = null
  let saved: unknown = null
  server.use(
    http.post('*/api/finance/month-report/send', async ({ request }) => {
      sent = await request.json()
      return new HttpResponse(null, { status: 204 })
    }),
    http.put('*/api/finance/month-report/settings', async ({ request }) => {
      saved = await request.json()
      return HttpResponse.json({ autoSend: false })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Отчёт за месяц'))
  await user.click(await screen.findByRole('button', { name: 'Отправить себе в Telegram' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Сводка за ноябрь 2026 отправлена вам в Telegram')
  expect(sent).toEqual({ month: '2026-11' })

  await user.click(screen.getByRole('checkbox', { name: 'Присылать сводку 1-го числа' }))
  await waitFor(() => expect(saved).toEqual({ autoSend: false }))
})

test('врач без права на деньги клиники «Отчёта за месяц» не видит', async () => {
  backend({ ...me, admin: false, doctorId: 2 })
  renderApp()
  await findSub('Аналитика')
  expect(screen.queryByRole('link', { name: /Отчёт за месяц/ })).not.toBeInTheDocument()
})

test('кнопка бота открывает отчёт за свой месяц', () => {
  expect(readDeepLink('?screen=month-report&month=2026-10')).toEqual({ page: 'cash', tab: 'month', month: '2026-10' })
  expect(readDeepLink('?screen=month-report&month=<script>')).toEqual({ page: 'cash', tab: 'month', month: undefined })
})

test('«Закрыть месяц» и «Открыть месяц снова»', async () => {
  backend(me)
  const calls: string[] = []
  let closed = false
  server.use(
    http.get('*/api/finance/month-close', () => HttpResponse.json({ month: '2026-11', closed })),
    http.post('*/api/finance/month-close', () => { calls.push('close'); closed = true; return HttpResponse.json({ month: '2026-11', closed: true, closedBy: 'Айгерим' }) }),
    http.delete('*/api/finance/month-close', () => { calls.push('open'); closed = false; return HttpResponse.json({ month: '2026-11', closed: false }) }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Отчёт за месяц'))
  await user.click(await screen.findByRole('button', { name: '🔒 Закрыть месяц' }))
  expect(await screen.findByText(/Месяц закрыт/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Открыть месяц снова' }))
  expect(await screen.findByRole('button', { name: '🔒 Закрыть месяц' })).toBeInTheDocument()
  expect(calls).toEqual(['close', 'open'])
})
