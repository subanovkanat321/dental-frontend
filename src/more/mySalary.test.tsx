import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeAll, expect, test } from 'vitest'

import type { Schemas } from '../api/client'
import { ME_ITEMS } from '../settings/items'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'

type Own = Schemas['SalaryCalculatorOwnSalary']
type Me = Schemas['BookingViewsMe']

beforeAll(warmSections, 60_000)

const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, fullName: 'Жанара Т.' }
const own = (extra: Partial<Own> = {}): Own => ({
  telegramId: 7, month: '2026-11', position: 'регистратура', noTerms: false, baseSom: 22000, byTimesheet: true, workedDays: 10, normDays: 22,
  baseAccruedSom: 10000, percent: 1, percentOf: 'оплат всей клиники', percentSom: 650, earnedSom: 10650, paidSom: 5000, leftSom: 5650,
  payments: [{ paidOn: '2026-11-10', amountSom: 5000 }], ...extra,
})

test('«Моя зарплата» — в «Я» у регистратуры и ассистента; у врача и руководителя её нет', () => {
  const has = (who: Me) => ME_ITEMS.some((i) => i.key === 'salary' && i.show(who))
  expect(has(reception)).toBe(true)
  expect(has({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })).toBe(true)
  expect(has(me)).toBe(false)
  expect(has({ ...me, admin: false, doctorId: 1 })).toBe(false)
})

test('начислено, из чего, выплаты и остаток; табель по дням — свой, без правок', async () => {
  let asked: string | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(reception)),
    http.get('*/api/salaries/mine', () => HttpResponse.json(own())),
    http.get('*/api/salaries/timesheet', ({ request }) => {
      asked = new URL(request.url).searchParams.get('telegramId')
      return HttpResponse.json({
        month: '2026-11', telegramId: 7, baseSom: 22000, byTimesheet: true, accruedSom: 10000, normDays: 22, normManual: false, plannedDays: 22,
        workedDays: 10, days: [{ date: '2026-11-01', planned: true, mark: 'WORKED', manual: false }],
      } satisfies Schemas['TimesheetControllerView'])
    }),
  )
  window.location.hash = '/me/salary'
  renderApp()
  const page = await screen.findByRole('region', { name: 'Моя зарплата' })
  expect(await within(page).findByText('Начислено на сегодня')).toBeInTheDocument()
  expect(page).toHaveTextContent(/10\s650 сом/)
  expect(page).toHaveTextContent(/Осталось5\s650 сом/)
  const parts = within(page).getByRole('list', { name: 'Из чего сложилось' })
  expect(parts).toHaveTextContent(/отработано 10 из 22 дней, оклад 22\s000 сом/)
  expect(parts).toHaveTextContent(/1% от оплат всей клиники650 сом/)
  expect(within(page).getByRole('list', { name: 'Выплаты' })).toHaveTextContent(/10.*5\s000 сом/)
  await userEvent.click(within(page).getByRole('button', { name: 'Мой табель по дням' }))
  expect(await within(page).findByRole('grid', { name: 'Дни месяца' })).toBeInTheDocument()
  expect(asked).toBe('7')
  expect(within(page).queryByRole('group', { name: 'Что ставить' })).not.toBeInTheDocument()
})

test('условия не заданы — словами, а не нулями', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(reception)),
    http.get('*/api/salaries/mine', () => HttpResponse.json(own({
      noTerms: true, baseSom: 0, byTimesheet: false, workedDays: undefined, normDays: undefined, baseAccruedSom: 0, percent: 0, percentOf: undefined,
      percentSom: 0, earnedSom: 0, paidSom: 0, leftSom: 0, payments: [],
    }))),
  )
  window.location.hash = '/me/salary'
  renderApp()
  expect(await screen.findByText('Условия пока не заданы')).toBeInTheDocument()
})
