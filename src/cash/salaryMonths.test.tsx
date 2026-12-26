import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { prevMonth, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { monthOf, monthTitle, nextTerms, periodText } from './termsPeriod'

type Row = Schemas['SalaryControllerSalaryRow']

// Экран открывается на прошлом месяце; «этот» — последний, на который можно задать условия
const NOW = todayIn().slice(0, 7)
const LAST = prevMonth(NOW)

const row = (over: Partial<Row>): Row => ({
  doctorId: 2, doctor: 'Дастан Т.', percent: 30, baseSom: 0, revenueSom: 100000, dueSom: 30000, paidSom: 0, former: false, earnedSom: 30000,
  rentFixedSom: 0, rentSom: 0, owesSom: 0, rentReceivedSom: 0, byTimesheet: false, baseAccruedSom: 0, labPercent: 0, expensesSom: 0, labSom: 0,
  labNoExpenseSom: 0, rentWaiting: false, percentAfterCosts: false, materialsSom: 0, percentBaseSom: 0, ...over,
})

/** Открывает «Зарплату» с одной строкой; сервер отвечает тем, что передали (`thisMonth` — за этот месяц), и запоминает месяц сохранения. */
async function open(first: Row, afterSave: Partial<Row> = {}, thisMonth: Row = first) {
  let current = first
  const saved: { month: string | null; percent?: number }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', ({ request }) => HttpResponse.json([new URL(request.url).searchParams.get('month') === NOW ? thisMonth : current])),
    http.put('*/api/salaries/2', async ({ request }) => {
      const body = await request.json() as { percent: number }
      saved.push({ month: new URL(request.url).searchParams.get('month'), percent: body.percent })
      current = { ...current, ...afterSave }
      return HttpResponse.json(current)
    }),
  )
  window.location.hash = '/cash/salary'
  renderApp()
  return { user: userEvent.setup(), saved, card: await screen.findByRole('region', { name: 'Зарплата: Дастан Т.' }) }
}

afterEach(() => { window.location.hash = '' })

test('слова о месяцах: с какого, по какой, за один, без границ', () => {
  expect(periodText({ termsFrom: '2026-12' })).toBe('с декабря 2026')
  expect(periodText({ termsUntil: '2026-11' })).toBe('по ноябрь 2026')
  expect(periodText({ termsFrom: '2026-11', termsUntil: '2026-11' })).toBe('за ноябрь 2026')
  expect(periodText({ termsFrom: '2026-03', termsUntil: '2026-08' })).toBe('с марта по август 2026')
  expect(periodText({ termsFrom: '2026-12', termsUntil: '2027-05' })).toBe('с декабря 2026 по май 2027')
  expect(periodText({})).toBe('')
  expect(nextTerms('2026-12')).toBe('с января 2027')
})

test('новый процент с этого месяца: прошлый, открытый на экране, остаётся при прежних условиях', async () => {
  const { user, saved, card } = await open(row({}), { termsUntil: LAST })
  expect(card).toHaveTextContent('Условия: 30% от выручки')

  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const since = within(card).getByRole('group', { name: 'С какого месяца действуют условия' })
  // По умолчанию — месяц на экране: за него ещё не платили
  expect(within(since).getByRole('button', { name: monthOf(LAST) })).toHaveAttribute('aria-pressed', 'true')
  expect(card).toHaveTextContent(`До ${monthOf(LAST)} условия не изменятся.`)
  await user.click(within(since).getByRole('button', { name: monthOf(NOW) }))
  await user.click(within(card).getByRole('button', { name: '35%' }))
  expect(within(card).getByLabelText('Пример расчёта')).toHaveTextContent(`Пример на выручке за ${monthTitle(LAST)}: 35%`)
  await user.click(within(card).getByRole('button', { name: 'Сохранить' }))

  expect(await within(card).findByText(`Условия сохранены — действуют с ${monthOf(NOW)}`)).toBeInTheDocument()
  expect(await within(card).findByText(`Условия по ${monthTitle(LAST)}: 30% от выручки`)).toBeInTheDocument()
  expect(saved).toEqual([{ month: NOW, percent: 35 }])
})

test('за открытый месяц уже выплатили — новые условия по умолчанию с этого месяца', async () => {
  const { user, saved, card } = await open(row({ paidSom: 30000 }))
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const since = within(card).getByRole('group', { name: 'С какого месяца действуют условия' })
  expect(within(since).getByRole('button', { name: monthOf(NOW) })).toHaveAttribute('aria-pressed', 'true')
  // Всё-таки за тот месяц: предупреждаем, что выплата уже была
  await user.click(within(since).getByRole('button', { name: monthOf(LAST) }))
  expect(card).toHaveTextContent(/За \S+ \d{4} уже выплачено 30\s000 сом — сумма за него изменится/)
  await user.click(within(card).getByRole('button', { name: '40%' }))
  await user.click(within(card).getByRole('button', { name: 'Сохранить' }))
  expect(await within(card).findByText('Условия сохранены — «К выплате» пересчитано')).toBeInTheDocument()
  expect(saved).toEqual([{ month: LAST, percent: 40 }])
})

test('дальше уже стоят другие условия — меняется только открытый месяц, выбирать нечего', async () => {
  const { user, saved, card } = await open(row({ termsFrom: LAST, termsUntil: LAST, paidSom: 30000 }))
  expect(card).toHaveTextContent(`Условия за ${monthTitle(LAST)}: 30% от выручки`)
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  expect(within(card).queryByRole('group', { name: 'С какого месяца действуют условия' })).not.toBeInTheDocument()
  expect(card).toHaveTextContent(`Изменятся условия за ${monthTitle(LAST)}: с ${monthOf(NOW)} уже стоят другие.`)
  await user.click(within(card).getByRole('button', { name: '25%' }))
  await user.click(within(card).getByRole('button', { name: 'Сохранить' }))
  await within(card).findByText('Условия сохранены — «К выплате» пересчитано')
  expect(saved).toEqual([{ month: LAST, percent: 25 }])
})

test('этот месяц — без выбора; условия начались позже — за прошлый «не заданы», а не 0 без объяснения', async () => {
  const { user, card } = await open(row({ percent: 0, dueSom: 0, earnedSom: 0, termsUntil: LAST }), {}, row({ termsFrom: NOW }))
  expect(card).toHaveTextContent(`Условия действуют с ${monthOf(NOW)}, за этот месяц не заданы — «К выплате» считается как 0.`)
  // Условия уже задавали — «Как работает зарплата» само не раскрывается
  expect(screen.getByText('Как работает зарплата').closest('details')).not.toHaveAttribute('open')

  await user.click(screen.getByRole('button', { name: 'Этот месяц' }))
  await user.click(await screen.findByRole('button', { name: '⚙️ Изменить условия' }))
  const current = screen.getByRole('region', { name: 'Зарплата: Дастан Т.' })
  expect(current).toHaveTextContent(`Условия с ${monthOf(NOW)}: 30% от выручки`)
  expect(within(current).queryByRole('group', { name: 'С какого месяца действуют условия' })).not.toBeInTheDocument()
  expect(current).toHaveTextContent(`Действуют с ${monthOf(NOW)}. Прошлые месяцы не изменятся.`)
})
