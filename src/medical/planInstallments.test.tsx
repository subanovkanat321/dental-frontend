import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { addMonths, splitPlan } from './installments'
import { PlanInstallments } from './PlanInstallments'

type Schedule = Schemas['PlanInstallmentsSchedule']

/** «💳 График платежей» в плане лечения (V349 бэкенда): разделить сумму плана, сохранить, «оплачено» руками. */
function backend(initial: Schedule) {
  let schedule = initial
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patients/2/plan/installments', () => HttpResponse.json(schedule)),
    http.put('*/api/patients/2/plan/installments', async ({ request }) => {
      const body = (await request.json()) as Schemas['PlanInstallmentsFields']
      sent.push(body)
      schedule = { ...schedule, countedFrom: '2026-12-09', totalSom: 300000, installments: (body.installments ?? []).map((l, i) => ({
        id: i + 1, number: i + 1, dueOn: l.dueOn ?? '', amountSom: l.amountSom ?? 0, status: 'DUE', paidSom: 0, manual: false,
      })) }
      return HttpResponse.json(schedule)
    }),
    http.put('*/api/patients/2/plan/installments/:id/paid', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['PlanInstallmentsPaid']
      sent.push({ id: Number(params.id), ...body })
      schedule = { ...schedule, installments: schedule.installments.map((i) => (i.id === Number(params.id)
        ? { ...i, status: body.paid ? 'PAID' : 'DUE', manual: body.paid, paidSom: body.paid ? i.amountSom : 0 } : i)) }
      return HttpResponse.json(schedule)
    }),
  )
  return sent
}

function renderIt(planSom = 300000) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><PlanInstallments patientId={2} planSom={planSom} /></QueryClientProvider>)
}

test('разделить план: поровну по 100 сом, остаток — в первом; месяцы без 31-го', () => {
  expect(splitPlan(100000, 3, '2026-01-31').map((r) => [r.dueOn, r.amount])).toEqual([
    ['2026-01-31', '33400'], ['2026-02-28', '33300'], ['2026-03-31', '33300'],
  ])
  expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
})

test('нет графика — «💳 График платежей» → 3 платежа по 100 000 → сохранить; «Отметить оплаченным» и снять', async () => {
  const sent = backend({ installments: [], totalSom: 0, planSom: 300000, receivedSom: 0 })
  renderIt()
  await userEvent.click(await screen.findByRole('button', { name: '💳 График платежей' }))
  const form = screen.getByRole('form', { name: 'График платежей' })
  expect(within(form).getByRole('status')).toHaveTextContent('сходится')
  // Сумма не сходится — сохранить нельзя
  await userEvent.clear(within(form).getByRole('textbox', { name: 'Платёж 3: сумма' }))
  await userEvent.type(within(form).getByRole('textbox', { name: 'Платёж 3: сумма' }), '90000')
  expect(within(form).getByRole('status')).toHaveTextContent(/не хватает 10[\s ]000 сом/)
  expect(within(form).getByRole('button', { name: 'Сохранить график' })).toBeDisabled()
  await userEvent.click(within(form).getByRole('button', { name: 'Разделить поровну, раз в месяц' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить график' }))
  expect((sent[0] as Schemas['PlanInstallmentsFields']).installments?.map((l) => l.amountSom)).toEqual([100000, 100000, 100000])

  const section = await screen.findByRole('region', { name: 'График платежей' })
  expect(within(section).getAllByRole('listitem')).toHaveLength(3)
  await userEvent.click(within(section).getAllByRole('button', { name: 'Отметить оплаченным' })[0]!)
  expect(await within(section).findByText(/отмечено руками/)).toBeInTheDocument()
  expect(section).toHaveTextContent(/оплачено 100[\s ]000 сом из 300[\s ]000 сом/)
  await userEvent.click(within(section).getByRole('button', { name: 'Снять отметку' }))
  expect(sent).toContainEqual({ id: 1, paid: false })
})

test('план поменяли — суммы разошлись: «поправьте график», просроченный платёж', async () => {
  backend({ installments: [{ id: 1, number: 1, dueOn: '2027-01-01', amountSom: 250000, status: 'OVERDUE', paidSom: 0, manual: false }],
    totalSom: 250000, planSom: 300000, receivedSom: 0, countedFrom: '2026-12-01' })
  renderIt()
  expect(await screen.findByRole('status')).toHaveTextContent(/План сейчас — 300[\s ]000 сом, а график — 250[\s ]000 сом/)
  expect(screen.getByText('⏱ просрочен')).toBeInTheDocument()
})
