import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'

type Row = Schemas['SalaryControllerSalaryRow']

beforeEach(() => {
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

const base: Row = { doctorId: 2, doctor: 'Дастан Т.', percent: 40, baseSom: 0, revenueSom: 55000, dueSom: 22000, paidSom: 0, former: false, earnedSom: 22000, rentFixedSom: 0, rentSom: 0, owesSom: 0, rentReceivedSom: 0, byTimesheet: false, baseAccruedSom: 0, labPercent: 0, expensesSom: 0, labSom: 0, labNoExpenseSom: 0, rentWaiting: false, percentAfterCosts: false, materialsSom: 0, percentBaseSom: 55000, sections: [] }

test('процент по разделам прайса: задать свой процент, разбивка в карточке', async () => {
  // Вымышленный врач; разбивку считает сервер — тест отвечает тем, что он бы вернул
  let row: Row = base
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', () => HttpResponse.json([row])),
    http.put('*/api/salaries/2', async ({ request }) => {
      sent.push(await request.json())
      row = {
        ...row, earnedSom: 15000, dueSom: 15000, sections: [
          { group: 'THERAPY', label: 'Терапия', percent: 30, own: true, revenueSom: 10000, earnedSom: 3000 },
          { group: 'SURGERY', label: 'Хирургия', percent: 40, own: false, revenueSom: 10000, earnedSom: 4000 },
          { group: 'PROSTHETICS', label: 'Ортопедия', percent: 20, own: true, revenueSom: 30000, earnedSom: 6000 },
          { label: 'Без услуг в приёме', percent: 40, own: false, revenueSom: 5000, earnedSom: 2000 },
        ],
      }
      return HttpResponse.json(row)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Дастан Т.' })
  expect(within(card).queryByLabelText('Процент по разделам прайса')).not.toBeInTheDocument()

  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const field = within(card).getByRole('group', { name: 'Свой процент по разделам' })
  await choose(within(field).getByLabelText('Добавить раздел'), 'Терапия')
  await user.type(within(card).getByLabelText('Процент: Терапия'), '30')
  await choose(within(field).getByLabelText('Добавить раздел'), 'Ортопедия')
  // Новый раздел — сразу курсор в его процент
  expect(within(card).getByLabelText('Процент: Ортопедия')).toHaveFocus()
  await user.type(within(card).getByLabelText('Процент: Ортопедия'), '20')
  expect(within(card).getByLabelText('Пример расчёта')).toHaveTextContent('по разделам — своим процентом')
  await user.click(within(card).getByRole('button', { name: 'Сохранить' }))

  const breakdown = await within(card).findByLabelText('Процент по разделам прайса')
  expect(breakdown).toHaveTextContent(/Терапия10\s000 сом × 30% = 3\s000 сом/)
  expect(breakdown).toHaveTextContent(/Хирургия · общий10\s000 сом × 40% = 4\s000 сом/)
  expect(breakdown).toHaveTextContent('Без услуг в приёме')
  expect(sent).toEqual([{ percent: 40, baseSom: 0, rentSom: 0, rentPercent: 0, byTimesheet: false, labPercent: 0, percentAfterCosts: false,
    sections: [{ group: 'THERAPY', percent: 30 }, { group: 'PROSTHETICS', percent: 20 }] }])

  // Снова открыли — свои разделы на месте; убрали терапию — уходит только ортопедия
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  expect(within(card).getByLabelText('Процент: Терапия')).toHaveValue('30')
  await user.click(within(card).getByRole('button', { name: 'Убрать раздел: Терапия' }))
  await user.click(within(card).getByRole('button', { name: 'Сохранить' }))
  expect(sent[1]).toMatchObject({ sections: [{ group: 'PROSTHETICS', percent: 20 }] })
})
