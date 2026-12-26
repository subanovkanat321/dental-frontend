import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { prevMonth, todayIn } from '../lib/time'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'

type Row = Schemas['SalaryControllerSalaryRow']
type Entry = Schemas['SalaryControllerServicePercent']

beforeEach(() => {
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

const row: Row = { doctorId: 2, doctor: 'Дастан Т.', percent: 40, baseSom: 0, revenueSom: 55000, dueSom: 22000, paidSom: 0, former: false, earnedSom: 22000, rentFixedSom: 0, rentSom: 0, owesSom: 0, rentReceivedSom: 0, byTimesheet: false, baseAccruedSom: 0, labPercent: 0, expensesSom: 0, labSom: 0, labNoExpenseSom: 0, rentWaiting: false, percentAfterCosts: false, materialsSom: 0, percentBaseSom: 55000, sections: [] }

const service = (id: number, name: string): Schemas['ServiceTypeView'] => ({ id, name, durationMinutes: 30, active: true, priceSom: 1000, group: 'THERAPY' })

test('особый процент по услуге: добавить и убрать, сохраняется сразу', async () => {
  // Вымышленный врач и услуги; пересчёт заработка делает сервер — тест отвечает тем, что он бы вернул
  let entries: Entry[] = []
  const sent: unknown[] = []
  // Особый процент — часть условий: действует с того же месяца, что выбран в форме (по умолчанию — открытый, прошлый)
  const months: (string | null)[] = []
  const monthOf = (request: Request) => new URL(request.url).searchParams.get('month')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', () => HttpResponse.json([row])),
    http.get('*/api/service-types', () => HttpResponse.json([service(11, 'Пломба световая'), service(12, 'Коронка металлокерамика')])),
    http.get('*/api/salaries/2/services', () => HttpResponse.json(entries)),
    http.put('*/api/salaries/2/services/:id', async ({ request, params }) => {
      months.push(monthOf(request))
      sent.push({ id: Number(params.id), ...(await request.json() as object) })
      entries = [{ serviceTypeId: Number(params.id), name: 'Пломба световая', percent: 35 }]
      return HttpResponse.json(entries)
    }),
    http.delete('*/api/salaries/2/services/:id', ({ request }) => {
      months.push(monthOf(request))
      entries = []
      return HttpResponse.json(entries)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Дастан Т.' })
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const field = await within(card).findByRole('group', { name: 'Особые проценты по услугам' })

  // Пока услуг нет «Добавить» выключена; выбрали услугу и процент — строка сохранена сразу, без «Сохранить»
  expect(within(field).getByRole('button', { name: 'Добавить' })).toBeDisabled()
  await choose(await within(field).findByLabelText('Услуга прайса'), 'Пломба световая')
  await user.type(within(field).getByLabelText('Процент на услугу'), '35')
  await user.click(within(field).getByRole('button', { name: 'Добавить' }))
  expect(await within(field).findByText('Пломба световая')).toBeInTheDocument()
  expect(within(field).getByText('35%')).toBeInTheDocument()
  expect(sent).toEqual([{ id: 11, percent: 35 }])

  // Добавленная услуга из выбора ушла: остаётся только «Коронка»
  await user.click(within(field).getByLabelText('Услуга прайса'))
  const options = within(await screen.findByRole('listbox')).getAllByRole('option').map((o) => o.textContent)
  expect(options.some((t) => t?.includes('Коронка металлокерамика'))).toBe(true)
  expect(options.some((t) => t?.includes('Пломба световая'))).toBe(false)
  await user.keyboard('{Escape}')

  await user.click(within(field).getByRole('button', { name: 'Убрать особый процент: Пломба световая' }))
  await within(field).findByLabelText('Услуга прайса')
  expect(within(field).queryByText('35%')).not.toBeInTheDocument()
  const last = prevMonth(todayIn().slice(0, 7))
  expect(months).toEqual([last, last])
})
