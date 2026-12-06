import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'

type Row = Schemas['SalaryControllerSalaryRow']
type Me = Schemas['BookingViewsMe']

/** Вымышленный врач: 40% от 100 000, расходы на него в «Расходах» 10 000 — сервер считает сам, тест только отвечает. */
const base: Row = {
  doctorId: 2, doctor: 'Тестов Т.', percent: 40, baseSom: 0, revenueSom: 100000, dueSom: 40000, paidSom: 0, former: false, earnedSom: 40000,
  rentFixedSom: 0, rentPercent: 0, rentSom: 0, owesSom: 0, rentReceivedSom: 0, byTimesheet: false, baseAccruedSom: 0,
  labPercent: 0, expensesSom: 10000, labSom: 0, labNoExpenseSom: 0, rentWaiting: false, percentAfterCosts: false, materialsSom: 0, percentBaseSom: 0,
}

function backend(who: Me, rows: Row[], sent: unknown[] = [], reply?: (body: Record<string, unknown>) => Row) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', () => HttpResponse.json(rows)),
    http.put('*/api/salaries/2', async ({ request }) => {
      const body = await request.json() as Record<string, unknown>
      sent.push(body)
      // Сохранили — и строка, и список «Зарплаты» теперь отвечают новыми суммами
      if (reply) rows[0] = reply(body)
      return HttpResponse.json(rows[0]!)
    }),
    http.get('*/api/expenses', () => HttpResponse.json([])),
    http.get('*/api/expenses/shared', () => HttpResponse.json([])),
    http.get('*/api/expenses/categories', () => HttpResponse.json({ standard: ['Аренда'], own: [] } satisfies Schemas['ExpenseControllerCategories'])),
  )
}

beforeEach(() => {
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

test('«Техник и расходы врача»: плитка −N, строка условий, переключатель «пополам» и день оплаты аренды уходят на сервер', async () => {
  const sent: unknown[] = []
  const half: Row = { ...base, labPercent: 50, labSom: 5000, dueSom: 7500, rentFixedSom: 27500, rentSom: 27500, rentDay: 10 }
  backend(me, [{ ...base }], sent, () => half)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Тестов Т.' })
  // Платит клиника — плитки нет
  expect(within(card).queryByLabelText('Техник и расходы врача')).toBeNull()

  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const form = within(card).getByRole('form', { name: 'Условия: Тестов Т.' })
  const share = within(form).getByRole('group', { name: 'Техник и расходы врача' })
  expect(share).toHaveTextContent('Платит врачПополамПлатит клиникаПроцент от выручки после расходов')
  expect(within(form).getByText(/Расходы на врача в «Касса → Расходы» за месяц/)).toBeInTheDocument()
  await user.click(within(share).getByRole('button', { name: 'Пополам' }))
  // Пример расчёта: 40% от 100 000 − половина от 10 000
  expect(within(form).getByLabelText('Пример расчёта')).toHaveTextContent(/− техник и расходы 5\s000 сом = 35\s000 сом/)

  await user.click(within(form).getByRole('combobox', { name: 'Аренда кресла' }))
  await user.click(await screen.findByRole('option', { name: 'Сумма в месяц' }))
  await user.type(within(form).getByLabelText('Аренда в месяц, сом'), '27500')
  await user.type(within(form).getByLabelText('День оплаты аренды'), '10')
  expect(within(form).getByText(/До этого дня аренда в «К выплате» не вычитается/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))

  expect(await within(card).findByLabelText('Техник и расходы врача')).toHaveTextContent(/−5\s000 сом/)
  expect(card).toHaveTextContent('Условия: 40% от выручки, минус аренда кресла 27 500 сом 10-го числа, техник и расходы — пополам')
  expect(sent).toEqual([{ percent: 40, baseSom: 0, byTimesheet: false, rentSom: 27500, rentPercent: 0, rentDay: 10, labPercent: 50, percentAfterCosts: false }])
})

test('«Процент от выручки после расходов»: подсказка-пример, на сервер — percentAfterCosts, в карточке — расшифровка', async () => {
  const sent: unknown[] = []
  // Сервер посчитал: 100 000 − техник 20 000 − материалы 5 000 = 75 000 × 40% = 30 000
  const after: Row = { ...base, expensesSom: 20000, percentAfterCosts: true, materialsSom: 5000, percentBaseSom: 75000, earnedSom: 30000, dueSom: 30000 }
  backend(me, [{ ...base, expensesSom: 20000 }], sent, () => after)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Тестов Т.' })
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  const form = within(card).getByRole('form', { name: 'Условия: Тестов Т.' })
  await user.click(within(form).getByRole('button', { name: 'Процент от выручки после расходов' }))
  expect(within(form).getByText(/Пример: выручка 100 000 − техник 20 000 − материалы 5 000 = 75 000 × 40% = 30 000/)).toBeInTheDocument()
  // Пример до сохранения — без материалов (их сервер ещё не считал), и без вычета техника из выплаты
  expect(within(form).getByLabelText('Пример расчёта')).toHaveTextContent(/40% от \(100\s000 сом − техник и расходы 20\s000 сом = 80\s000 сом\) = 32\s000 сом/)
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))

  expect(await within(card).findByLabelText('Процент после расходов')).toHaveTextContent(
    /^Выручка 100\s000 сом − техник и расходы 20\s000 сом − материалы 5\s000 сом = 75\s000 сом × 40% = 30\s000 сом$/)
  expect(within(card).queryByLabelText('Техник и расходы врача')).toBeNull()
  expect(card).toHaveTextContent('процент — от выручки после расходов')
  expect(sent).toEqual([{ percent: 40, baseSom: 0, byTimesheet: false, rentSom: 0, rentPercent: 0, labPercent: 0, percentAfterCosts: true }])
})

test('день оплаты аренды ещё впереди: тихая строка «с 10 …», а не −27 500', async () => {
  backend(me, [{ ...base, rentFixedSom: 27500, rentDay: 10, rentWaiting: true, rentSom: 0 }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  await user.click(await screen.findByRole('button', { name: 'Этот месяц' }))
  const card = await screen.findByRole('region', { name: 'Зарплата: Тестов Т.' })
  const note = await within(card).findByLabelText('Аренда позже')
  expect(note).toHaveTextContent(/^Аренда 27\s500 сом — с 10 [а-я]+: до этого дня в «К выплате» не вычитается\.$/)
  expect(card).not.toHaveTextContent(/−27\s500/)
})

test('«врачи работают независимо»: условия «Техник» нет', async () => {
  backend({ ...me, doctorId: undefined, clinic: { ...me.clinic!, independentDoctors: true } }, [{ ...base }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Тестов Т.' })
  await user.click(within(card).getByRole('button', { name: '⚙️ Изменить условия' }))
  expect(within(card).queryByRole('group', { name: 'Техник и расходы врача' })).toBeNull()
})

test('«Расходы» врача с арендой: тихая строка под итогом — не расход', async () => {
  const doctor: Me = { ...me, admin: false }
  backend(doctor, [{ ...base, doctorId: 1, rentFixedSom: 27500, rentDay: 10, rentSom: 27500 }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Расходы'))
  expect(await screen.findByLabelText('Аренда кресла')).toHaveTextContent(
    'Аренда кресла 27 500 сом (10-го числа) — не расход: вычитается из выплаты врачу в «Зарплате»')
  expect(screen.getByLabelText('Расходы за месяц')).toHaveTextContent(/^0 сом$/)
})

test('«Расходы» в независимой клинике: аренда процентом — уже в «Чистыми за месяц»', async () => {
  const doctor: Me = { ...me, clinic: { ...me.clinic!, independentDoctors: true } }
  backend(doctor, [{ ...base, doctorId: 1, rentPercent: 30, rentSom: 30000 }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Расходы'))
  expect(await screen.findByLabelText('Аренда кресла')).toHaveTextContent(
    'Аренда кресла 30% от выручки — не расход, сюда её вносить не нужно: её вы отдаёте клинике («Мой заработок → Что платить клинике»), из «Чистыми за месяц» она вычитается')
})
