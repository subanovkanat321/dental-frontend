import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub, querySub } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Me = Schemas['BookingViewsMe']
type Salary = Schemas['SalaryControllerSalaryRow']
type Net = Schemas['NetMonthRow']
type Earnings = Schemas['EarningsView']

/** Вымышленные врачи и суммы — как посчитал бы сервер (SalaryCalculator, NetMonth, Earnings). */
const base: Salary = {
  doctorId: 1, doctor: 'Айгерим Садыкова', percent: 40, baseSom: 0, revenueSom: 100000, dueSom: 40000, paidSom: 0, former: false, earnedSom: 40000,
  rentFixedSom: 0, rentSom: 0, owesSom: 0, rentReceivedSom: 0, byTimesheet: false, baseAccruedSom: 0, labPercent: 0, expensesSom: 0, labSom: 0,
  labNoExpenseSom: 0, rentWaiting: false,
}
const AIGERIM: Salary = base
const DASTAN: Salary = { ...base, doctorId: 2, doctor: 'Дастан Т.', percent: 100, revenueSom: 60000, dueSom: 30000, earnedSom: 60000, rentFixedSom: 30000, rentSom: 30000 }
const ASEL: Salary = { ...base, doctorId: undefined, assistantId: 7201, doctor: 'Асель', position: 'ассистент', revenueSom: 160000, dueSom: 12000 }

const netRow: Net = {
  doctorId: 2, doctor: 'Дастан Т.', selfEmployed: true, revenueSom: 60000, earnedSom: 60000, rentSom: 30000, materialsSom: 1000, unpricedMaterials: 0,
  lossesSom: 0, expensesSom: 4000, sharedExpensesSom: 0, doctorNetSom: 25000, clinicSom: 30000, sharedSom: 0, rentTwice: false, labSom: 0,
}
const REPORT: Schemas['NetMonthReport'] = {
  month: '2026-12', rows: [{ ...netRow, doctorId: 1, doctor: 'Айгерим Садыкова', selfEmployed: false, doctorNetSom: undefined }, netRow],
  generalExpensesSom: 0, purchasedSom: 0, clinicMaterialsSom: 0, usedSom: 0, lossesSom: 0, supplySom: 0, selfEmployedExpensesSom: 0, accruedSom: 0,
  paidSom: 0, rentReceivedSom: 0, payoutsSom: 0, otherSom: 0, profitSom: 0,
}

const earningsOf = (doctorId: number): Earnings => ({
  date: '2026-12-05', month: '2026-12', hasTerms: true, percent: doctorId === 2 ? 100 : 40, baseSom: 0, todaySom: doctorId === 2 ? 7000 : 3000,
  todayRevenueSom: doctorId === 2 ? 7000 : 7500, monthSom: doctorId === 2 ? 30000 : 40000, monthRevenueSom: doctorId === 2 ? 60000 : 100000,
  previousMonthSom: 0, workDaysLeft: 18, eveningSummary: true, rentSom: doctorId === 2 ? 30000 : 0, labSom: 0,
  goalSom: doctorId === 2 ? 50000 : undefined, goalLeftSom: doctorId === 2 ? 20000 : undefined, perDayNeededSom: doctorId === 2 ? 1112 : undefined,
})

/** Руководитель без своего приёма — клиника, где у него касса (владелец кабинета). */
const head: Me = { ...me, doctorId: undefined, fullName: 'Управляющий Н.' }

function backend(who: Me, salaries: Salary[] = [AIGERIM, DASTAN, ASEL]) {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/salaries', () => HttpResponse.json(salaries)),
    http.get('*/api/finance/net-month', () => HttpResponse.json(REPORT)),
    http.get('*/api/expenses', () => HttpResponse.json([])),
    http.get('*/api/expenses/categories', () => HttpResponse.json({ standard: [], own: [] })),
    http.get('*/api/me/earnings', ({ request }) => {
      const id = new URL(request.url).searchParams.get('doctorId')
      asked.push(`earnings:${id ?? 'me'}`)
      return HttpResponse.json(earningsOf(Number(id ?? who.doctorId)))
    }),
    http.get('*/api/me/net-month', ({ request }) => {
      const id = new URL(request.url).searchParams.get('doctorId')
      asked.push(`net:${id ?? 'me'}`)
      const mine = Number(id ?? who.doctorId) === 2
      return HttpResponse.json({ month: '2026-12', row: mine ? netRow : undefined, expenses: [], purchasedSom: 0 } satisfies Schemas['NetMonthMine'])
    }),
  )
  return asked
}

afterEach(() => {
  window.location.hash = ''
})

test('руководитель без приёма: «Заработок врачей» — все врачи с итогом, нажал — экран врача, как его видит врач', async () => {
  window.location.hash = '/cash'
  const asked = backend(head)
  const user = userEvent.setup()
  renderApp()
  const sub = await findSub('Заработок врачей')
  expect(querySub('Мой заработок')).not.toBeInTheDocument()
  await user.click(sub)

  const all = await screen.findByRole('region', { name: 'Все врачи' })
  // Ассистента в списке врачей нет; суммы — из строк «Зарплаты» и «Итога месяца»
  expect(all).not.toHaveTextContent('Асель')
  const dastan = within(all).getByRole('button', { name: /Дастан Т\./ })
  expect(dastan).toHaveTextContent(/Выручка60\s000 сом/)
  expect(dastan).toHaveTextContent(/К выплате30\s000 сом/)
  expect(await within(dastan).findByText(/25\s000 сом/)).toBeInTheDocument()
  expect(within(all).getByRole('button', { name: /Айгерим Садыкова/ })).toHaveTextContent(/Чистыми—/)
  const total = within(all).getByLabelText('Итого по врачам')
  expect(total).toHaveTextContent(/Выручка160\s000 сом/)
  expect(total).toHaveTextContent(/К выплате70\s000 сом/)
  expect(total).toHaveTextContent(/Чистыми25\s000 сом/)
  // Руководителю без приёма свой заработок не спрашиваем
  expect(asked).not.toContain('earnings:me')

  await user.click(dastan)
  const note = await screen.findByRole('note', { name: 'Как видит врач' })
  expect(note).toHaveTextContent('Так свой заработок видит Дастан Т.. Только просмотр')
  const block = await screen.findByRole('region', { name: 'Заработок: Дастан Т.' })
  expect(within(block).getByLabelText('За месяц')).toHaveTextContent(/30\s000 сом/)
  expect(await screen.findByRole('region', { name: 'Чистыми за месяц' })).toHaveTextContent(/25\s000 сом/)
  // Цель видна, а менять её нельзя — и галочки «итог дня» нет
  const goal = screen.getByRole('region', { name: 'Цель на месяц' })
  expect(within(goal).getByLabelText('До цели')).toHaveTextContent(/20\s000 сом/)
  expect(within(goal).queryByRole('button', { name: 'Изменить цель' })).not.toBeInTheDocument()
  expect(within(goal).queryByRole('checkbox')).not.toBeInTheDocument()
  expect(asked).toEqual(expect.arrayContaining(['earnings:2', 'net:2']))
  // В адресе — номер врача, без имени
  expect(window.location.hash).toBe('#/cash/earnings/2')

  await user.click(within(note).getByRole('button', { name: '‹ Все врачи' }))
  expect(await screen.findByRole('region', { name: 'Все врачи' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/cash/earnings/all')
})

test('клиника «врачи работают независимо»: частный врач — «Должен клинике», «Выручка — у врача»', async () => {
  window.location.hash = '/cash/earnings'
  const indep: Salary = { ...DASTAN, dueSom: 0, owesSom: 30000, rentReceivedSom: 0 }
  backend({ ...head, clinic: { ...head.clinic!, independentDoctors: true } }, [AIGERIM, indep])
  renderApp()
  const all = await screen.findByRole('region', { name: 'Все врачи' })
  const dastan = within(all).getByRole('button', { name: /Дастан Т\./ })
  expect(dastan).toHaveTextContent(/Выручка — у врача60\s000 сом/)
  expect(dastan).toHaveTextContent(/Должен клинике30\s000 сом/)
  expect(all).toHaveTextContent('Оплаты пациентов врачи получают сами')
})

test('руководитель-врач: по умолчанию «Мой» (цель меняет), переключатель «Все врачи» и выбор врача', async () => {
  window.location.hash = '/cash'
  const asked = backend(me)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Мой заработок'))
  const own = await screen.findByRole('region', { name: 'Мой заработок' })
  expect(within(own).getByLabelText('За месяц')).toHaveTextContent(/40\s000 сом/)
  expect(screen.queryByRole('note', { name: 'Как видит врач' })).not.toBeInTheDocument()
  expect(asked).toContain('earnings:me')

  const toggle = screen.getByRole('group', { name: 'Мой или все врачи' })
  expect(within(toggle).getByRole('button', { name: 'Мой' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(toggle).getByRole('button', { name: 'Все врачи' }))
  const all = await screen.findByRole('region', { name: 'Все врачи' })
  expect(within(all).getByRole('button', { name: /Айгерим Садыкова \(я\)/ })).toBeInTheDocument()
  await user.click(within(all).getByRole('button', { name: /Дастан Т\./ }))
  expect(await screen.findByRole('region', { name: 'Заработок: Дастан Т.' })).toBeInTheDocument()
  await user.click(within(screen.getByRole('group', { name: 'Мой или все врачи' })).getByRole('button', { name: 'Мой' }))
  expect(await screen.findByRole('region', { name: 'Мой заработок' })).toBeInTheDocument()
})

test('врач без права видеть всех: только свой заработок, без выбора и без чужих номеров', async () => {
  window.location.hash = '/cash/earnings/1'
  const asked = backend({ ...me, admin: false, doctorId: 2 }, [DASTAN])
  renderApp()
  expect(await screen.findByRole('region', { name: 'Мой заработок' })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Мой или все врачи' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Все врачи' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Чей заработок/ })).not.toBeInTheDocument()
  await waitForSlow(() => expect(asked).toContain('net:me'))
  expect(asked.every((a) => a.endsWith(':me'))).toBe(true)
})

test('«Зарплата»: «Как видит врач» у строки врача открывает его экран', async () => {
  window.location.hash = '/cash/salary'
  backend(head)
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Зарплата: Дастан Т.' })
  await user.click(within(card).getByRole('button', { name: '👁 Как видит врач' }))
  expect(await screen.findByRole('region', { name: 'Заработок: Дастан Т.' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/cash/earnings/2')
  // У сотрудника (ассистент) ссылки нет — у него нет «Моего заработка»
  await user.click(await findSub('Зарплата'))
  const asel = await screen.findByRole('region', { name: 'Зарплата: Асель' })
  expect(within(asel).queryByRole('button', { name: '👁 Как видит врач' })).not.toBeInTheDocument()
})
