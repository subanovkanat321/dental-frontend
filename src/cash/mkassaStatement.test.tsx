import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Касса дня → Сверить с выпиской MKassa» (V443): файл → сервер сверяет → «Совпало» отмечено сразу, «Под вопросом» —
 * выбрать приём, «Нет в Tish» — только для сведения; «Отметить оплат: N» шлёт номера операций. Данные вымышленные.
 */

type Preview = Schemas['MkassaStatementPreview']

const day: Schemas['CashDaysView'] = {
  day: todayIn(), openingSom: 0, openingSource: 'MANUAL', inByMethod: {}, inSom: 0, cashInSom: 0, expenses: [], expensesSom: 0,
  movements: [], depositsSom: 0, withdrawalsSom: 0, closingSom: 0, closed: false, refunds: [], cashRefundsSom: 0, goods: [], goodsSom: 0, cashGoodsSom: 0,
}

const preview: Preview = {
  columns: ['Дата', 'Сумма', 'Статус', 'Номер'], mappingComplete: true,
  mapping: { date: 'Дата', amount: 'Сумма', status: 'Статус', operation: 'Номер' },
  rows: [
    { line: 2, operationId: 'op:A1', at: '2026-12-10T04:05:00Z', amountSom: 5000, method: 'TRANSFER', result: 'MATCH', appointmentId: 10,
      candidates: [{ appointmentId: 10, startAt: '2026-12-10T04:00:00Z', doctorName: 'Иванов И.', dueSom: 5000 }] },
    { line: 3, operationId: 'op:A2', at: '2026-12-10T05:00:00Z', amountSom: 3000, method: 'CARD', result: 'QUESTION',
      candidates: [{ appointmentId: 11, startAt: '2026-12-10T05:00:00Z', doctorName: 'Иванов И.', dueSom: 3000 },
        { appointmentId: 12, startAt: '2026-12-10T05:10:00Z', doctorName: 'Петрова А.', dueSom: 3000 }] },
    { line: 4, operationId: 'op:A3', at: '2026-12-10T06:00:00Z', amountSom: 700, method: 'TRANSFER', result: 'NOT_IN_TISH' },
    { line: 5, operationId: 'op:A4', amountSom: 900, result: 'SKIPPED', reason: 'Отменена' },
  ],
}

beforeEach(() => { window.location.hash = '/cash' })
afterEach(() => { window.location.hash = '' })

test('выписка MKassa: совпавшая — сразу, под вопросом — выбрать приём; «Отметить оплат: 2»', async () => {
  const applied: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/cash-day', () => HttpResponse.json(day)),
    http.get('*/api/clinic/bank', () => HttpResponse.json({ connected: false, working: false, keyPresent: true, mkassa: true, providers: [] } satisfies Schemas['AcquiringServiceBankView'])),
    http.post('*/api/cash/mkassa-statement/preview', () => HttpResponse.json(preview)),
    http.post('*/api/cash/mkassa-statement/apply', async ({ request }) => {
      applied.push(await request.json())
      return HttpResponse.json({ booked: 2, skipped: [] } satisfies Schemas['MkassaStatementApplied'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Касса дня'))
  await user.click(await screen.findByRole('button', { name: 'Сверить с выпиской MKassa' }))
  const box = screen.getByRole('region', { name: 'Выписка MKassa' })
  const file = new File(['Дата;Сумма\n'], 'mkassa.csv', { type: 'text/csv' })
  await user.upload(box.querySelector('input[type=file]') as HTMLInputElement, file)

  const match = await within(box).findByRole('group', { name: 'Совпало' })
  expect(within(match).getByRole('checkbox')).toBeChecked()
  expect(within(box).getByRole('group', { name: 'Нет в Tish' })).toHaveTextContent(/700 сом/)
  expect(within(box).getByRole('group', { name: 'Пропущено' })).toHaveTextContent('Отменена')
  expect(within(box).getByRole('button', { name: 'Отметить оплат: 1' })).toBeEnabled()

  const question = within(box).getByRole('group', { name: 'Под вопросом' })
  await user.selectOptions(within(question).getByRole('combobox'), '12')
  await user.click(within(box).getByRole('button', { name: 'Отметить оплат: 2' }))
  expect(await within(box).findByRole('status')).toHaveTextContent('Отмечено оплат: 2')
  expect(applied[0]).toEqual({ items: [
    { operationId: 'op:A1', operationAt: '2026-12-10T04:05:00Z', amountSom: 5000, appointmentId: 10, method: 'TRANSFER' },
    { operationId: 'op:A2', operationAt: '2026-12-10T05:00:00Z', amountSom: 3000, appointmentId: 12, method: 'CARD' },
  ] })
})

test('без «У нас MKassa» кнопки сверки нет', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/cash-day', () => HttpResponse.json(day)),
  )
  renderApp()
  await userEvent.click(await findSub('Касса дня'))
  expect(await screen.findByRole('region', { name: 'Касса дня' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Сверить с выпиской MKassa' })).not.toBeInTheDocument()
})
