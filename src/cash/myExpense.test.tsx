import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'
import { todayIn } from '../lib/time'

type Row = Schemas['SalaryControllerSalaryRow']
type Me = Schemas['BookingViewsMe']
type Expense = Schemas['ExpensesExpense']

// Вымышленный врач на аренде кресла в клинике «врачи работают независимо» — как у владельца (27 500 сом, 10-го числа)
const ROW: Row = {
  doctorId: 1, doctor: 'Айгерим Садыкова', percent: 100, baseSom: 0, revenueSom: 120000, earnedSom: 120000, rentFixedSom: 27500, rentPercent: 0,
  rentSom: 27500, rentDay: 10, dueSom: 0, owesSom: 27500, rentReceivedSom: 0, paidSom: 0, former: false, byTimesheet: false, baseAccruedSom: 0,
  labPercent: 0, expensesSom: 6000, labSom: 0, labNoExpenseSom: 0, rentWaiting: false, percentAfterCosts: false, materialsSom: 0, percentBaseSom: 0,
}
const independent = (who: Partial<Me>): Me => ({ ...me, ...who, clinic: { ...me.clinic!, independentDoctors: true } })

const EARNINGS: Schemas['EarningsView'] = {
  date: todayIn(), month: todayIn().slice(0, 7), hasTerms: true, percent: 100, baseSom: 0, todaySom: 0, todayRevenueSom: 0,
  monthSom: 44500, monthRevenueSom: 44500, previousMonthSom: 37500, changePercent: 19, workDaysLeft: 10, eveningSummary: true, percentAfterCosts: false, expensesSom: 0, materialsSom: 0, percentBaseSom: 0, rentSom: 0, labSom: 0,
}

function backend(who: Me, rows: Row[], expenses: Expense[] = []) {
  const posted: unknown[] = []
  let list = expenses
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', () => HttpResponse.json(rows)),
    http.get('*/api/me/earnings', () => HttpResponse.json(EARNINGS)),
    http.get('*/api/expenses', () => HttpResponse.json(list)),
    http.post('*/api/expenses', async ({ request }) => {
      const body = (await request.json()) as { amountSom: number; category: string; spentOn: string; doctorId?: number }
      posted.push(body)
      list = [...list, { id: 99, spentOn: body.spentOn, amountSom: body.amountSom, category: body.category, doctorId: 1, repeatMonthly: false, fromCash: false }]
      return HttpResponse.json(list.at(-1))
    }),
  )
  return posted
}

beforeEach(() => {
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель «независимой» клиники: врач на аренде должен клинике аренду, «Выплатить» нет — «Получено от врача…»', async () => {
  backend(independent({ doctorId: undefined }), [ROW, { ...ROW, doctorId: 2, doctor: 'Дастан Т.', owesSom: 25000, rentFixedSom: 25000, rentSom: 25000, rentReceivedSom: 25000 }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Айгерим Садыкова' })
  expect(card).toHaveTextContent(/Выручка — у врача120\s000 сом/)
  expect(within(card).getByLabelText('Врач должен клинике')).toHaveTextContent(/27\s500 сом/)
  expect(within(card).getByLabelText('Кто кому платит')).toHaveTextContent('Оплаты пациентов врач получает сам — клиника ему не выплачивает. Клинике за')
  expect(card).toHaveTextContent('Условия: оплаты пациентов — у врача, аренда кресла клинике 27 500 сом 10-го числа')
  expect(within(card).queryByRole('button', { name: /Выплатить/ })).toBeNull()
  expect(within(card).getByRole('button', { name: 'Получено от врача…' })).toBeInTheDocument()
  // Второй врач уже отдал — «✅ Аренда получена»; вверху — сколько ещё получить от врачей
  expect(within(screen.getByRole('region', { name: 'Зарплата: Дастан Т.' })).getByText('✅ Аренда получена')).toBeInTheDocument()
  expect(screen.getByLabelText('Получить от врачей')).toHaveTextContent(/27\s500 сом/)
  expect(screen.getByLabelText('Осталось выплатить')).toHaveTextContent(/0 сом/)
})

test('руководитель: «＋ Расход врача» в карточке «Зарплаты» — расход записан на этого врача', async () => {
  const posted = backend({ ...me, doctorId: undefined }, [{ ...ROW, rentFixedSom: 0, rentSom: 0, rentDay: undefined, owesSom: 0, dueSom: 120000, labPercent: 100 }])
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Зарплата'))
  const card = await screen.findByRole('region', { name: 'Зарплата: Айгерим Садыкова' })
  expect(within(card).getByLabelText('Расходы врача: Айгерим Садыкова')).toHaveTextContent('Из «К выплате» вычитается вся сумма')
  await user.click(within(card).getByRole('button', { name: '＋ Расход врача' }))
  const dialog = await screen.findByRole('dialog', { name: 'Расход врача · Айгерим Садыкова' })
  await user.type(within(dialog).getByLabelText('Сумма, сом'), '4000')
  await user.click(within(dialog).getByRole('button', { name: 'Лаборатория' }))
  await user.click(within(dialog).getByRole('button', { name: 'Записать расход' }))
  expect(posted).toHaveLength(1)
  expect(posted[0]).toMatchObject({ amountSom: 4000, category: 'Лаборатория', doctorId: 1 })
})

test('врач: «Мой заработок» — что платить клинике, «＋ Мой расход» с подсказками и «Мои расходы −N» списком', async () => {
  const month = todayIn().slice(0, 7)
  const past: Expense[] = [{ id: 5, spentOn: `${month}-01`, amountSom: 2500, category: 'Техник', comment: 'Вкладка', doctorId: 1, repeatMonthly: false, fromCash: false }]
  const posted = backend(independent({ admin: false }), [{ ...ROW, rentSom: 0, owesSom: 0, rentWaiting: true }], past)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Мой заработок'))

  // Аренда ещё впереди: сумма и день — «до 10 …», без красного
  const due = await screen.findByRole('region', { name: 'Что платить клинике' })
  expect(due).toHaveTextContent(/27\s500 сом/)
  expect(due).toHaveTextContent(/до 10 /)
  expect(due).toHaveTextContent('срок ещё не наступил')
  // Независимая клиника — без «как К выплате в Зарплате»
  expect(screen.getByRole('region', { name: 'Мой заработок' })).not.toHaveTextContent('как «К выплате»')

  const mine = screen.getByRole('region', { name: 'Мои расходы за месяц' })
  const line = await within(mine).findByRole('button', { name: /Мои расходы/ })
  expect(line).toHaveTextContent(/−2\s500 сом · 1/)
  await user.click(line)
  expect(within(mine).getByRole('list', { name: 'Мои расходы за месяц' })).toHaveTextContent('Техник · Вкладка')

  await user.click(within(mine).getByRole('button', { name: '＋ Мой расход' }))
  const dialog = await screen.findByRole('dialog', { name: 'Мой расход' })
  // Подсказки: прошлые статья и комментарий врача, затем частые
  const chips = within(within(dialog).getByRole('group', { name: 'Подсказки: на что' })).getAllByRole('button').map((b) => b.textContent)
  expect(chips).toEqual(['Техник', 'Вкладка', 'Материалы', 'Лаборатория'])
  expect(within(dialog).getByLabelText('Дата')).toBeInTheDocument()
  await user.type(within(dialog).getByLabelText('Сумма, сом'), '3000')
  await user.type(within(dialog).getByLabelText('На что'), 'Коронка — техник')
  await user.click(within(dialog).getByRole('button', { name: 'Записать расход' }))
  expect(posted[0]).toEqual({ spentOn: todayIn(), amountSom: 3000, category: 'Коронка — техник', fromCash: false, doctorId: 1 })
  expect(screen.queryByRole('dialog', { name: 'Мой расход' })).toBeNull()
  expect(await within(mine).findByRole('button', { name: /Мои расходы/ })).toHaveTextContent(/−5\s500 сом · 2/)
})

test('врач «независимой» клиники видит свою строку «Зарплаты»: «Вы должны клинике», а не «К выплате»', async () => {
  backend(independent({ admin: false }), [ROW])
  window.location.hash = '/cash/salary'
  renderApp()
  const card = await screen.findByRole('region', { name: 'Зарплата: Айгерим Садыкова' })
  expect(within(card).getByLabelText('Вы должны клинике')).toHaveTextContent(/27\s500 сом/)
  expect(card).not.toHaveTextContent('К выплате')
  expect(within(card).getByLabelText('Кто кому платит')).toHaveTextContent('Оплаты пациентов вы получаете сами')
  expect(within(card).getByRole('button', { name: '＋ Мой расход' })).toBeInTheDocument()
})
