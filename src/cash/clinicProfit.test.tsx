import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { choose } from '../test/select'

type Me = Schemas['BookingViewsMe']

/** Руководитель клиники «врачи работают независимо» (сам не врач — видит деньги всех). */
const head: Me = { ...me, doctorId: undefined, clinic: { ...me.clinic!, independentDoctors: true } }

/** Вымышленные врачи и суммы — как посчитал бы NetMonth.clinicProfit на сервере. */
const NOVEMBER: Schemas['NetMonthClinic'] = {
  from: '2026-11-01', to: '2026-11-30', incomeSom: 53500, receivedSom: 30500, notReceivedSom: 23000, expensesSom: 21000, sharedSom: 3000,
  materialsSom: 600, lossesSom: 200, profitSom: 31700, doctorsRevenueSom: 130000, doctorsExpensesSom: 11000, doctorsMaterialsSom: 700,
  doctors: [
    { doctorId: 1, doctor: 'Айгерим Садыкова', revenueSom: 60000, dueSom: 27500, receivedSom: 27500, rentWaiting: false, rentDay: 10 },
    { doctorId: 2, doctor: 'Дастан Т.', revenueSom: 40000, dueSom: 20000, receivedSom: 0, rentWaiting: false },
  ],
}
const OCTOBER: Schemas['NetMonthClinic'] = { ...NOVEMBER, from: '2026-10-01', to: '2026-10-31', incomeSom: 47500, profitSom: 47500, doctors: [] }

const DASTAN: Schemas['NetMonthRow'] = {
  doctorId: 2, doctor: 'Дастан Т.', selfEmployed: true, revenueSom: 40000, earnedSom: 40000, rentSom: 20000, materialsSom: 300,
  unpricedMaterials: 0, lossesSom: 100, expensesSom: 4000, sharedExpensesSom: 3000, doctorNetSom: 12600, clinicSom: 20000, rentTwice: false, labSom: 0,
}
const AIGERIM: Schemas['NetMonthRow'] = {
  doctorId: 1, doctor: 'Айгерим Садыкова', selfEmployed: true, revenueSom: 60000, earnedSom: 54000, rentSom: 0, materialsSom: 600,
  unpricedMaterials: 0, lossesSom: 0, expensesSom: 5000, sharedExpensesSom: 3000, doctorNetSom: 45400, clinicSom: 6000, sharedSom: 4000,
  clinicAfterSharedSom: 2000, rentTwice: false, labSom: 0,
}
/** «Итого по врачам» — как собирает сервер: сумма строк. */
const sum = (k: 'revenueSom' | 'earnedSom' | 'rentSom' | 'materialsSom' | 'lossesSom' | 'expensesSom' | 'sharedExpensesSom' | 'clinicSom') =>
  AIGERIM[k] + DASTAN[k]
const TOTAL: Schemas['NetMonthRow'] = {
  doctor: 'Итого по врачам', selfEmployed: true, revenueSom: sum('revenueSom'), earnedSom: sum('earnedSom'), rentSom: sum('rentSom'),
  materialsSom: sum('materialsSom'), unpricedMaterials: 0, lossesSom: sum('lossesSom'), expensesSom: sum('expensesSom'),
  sharedExpensesSom: sum('sharedExpensesSom'), doctorNetSom: AIGERIM.doctorNetSom! + DASTAN.doctorNetSom!, clinicSom: sum('clinicSom'),
  sharedSom: 6000, clinicAfterSharedSom: 20000, rentTwice: false, labSom: 0,
}
const NET: Schemas['NetMonthReport'] = {
  month: '2026-11', rows: [AIGERIM, DASTAN], total: TOTAL, generalExpensesSom: 21000,
  purchasedSom: 1000, clinicMaterialsSom: 0, usedSom: 600, lossesSom: 200, supplySom: -800, selfEmployedExpensesSom: 0, accruedSom: 20000,
  paidSom: 0, rentReceivedSom: 0, payoutsSom: 0, otherSom: 0, profitSom: 31700, clinic: NOVEMBER,
}

const asked: string[] = []

function backend(who: Me) {
  asked.length = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/expenses', () => HttpResponse.json([
      { id: 1, spentOn: '2026-11-02', amountSom: 15000, category: 'Аренда', doctorId: undefined, repeatMonthly: false, fromCash: false },
      { id: 2, spentOn: '2026-11-11', amountSom: 5000, category: 'Зуботехническая лаборатория', doctorId: 2, doctor: 'Дастан Т.', repeatMonthly: false, fromCash: false },
    ] satisfies Schemas['ExpensesExpense'][])),
    http.get('*/api/expenses/shared', () => HttpResponse.json([])),
    http.get('*/api/expenses/categories', () => HttpResponse.json({ standard: [], own: [] })),
    http.get('*/api/salaries', () => HttpResponse.json([])),
    http.get('*/api/supplies/spending', () => HttpResponse.json({ revenueSom: 130000, purchasedSom: 1000, expensesSom: 32000, usedSom: 600,
      unpricedUsed: 0, unpricedDeliveries: 0, lossesSom: 200, rentSom: 0 } satisfies Schemas['SpendingView'])),
    http.get('*/api/finance/net-month', () => HttpResponse.json(NET)),
    http.get('*/api/finance/clinic-profit', ({ request }) => {
      const from = new URL(request.url).searchParams.get('from') ?? ''
      asked.push(from)
      return HttpResponse.json(from.startsWith('2026-11') ? NOVEMBER : OCTOBER)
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

async function openNovember() {
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Расходы'))
  await user.click((await screen.findAllByRole('button', { name: 'Предыдущий месяц' }))[0]!)
  return user
}

test('независимая клиника, руководитель: «Деньги клиники» — доход от врачей, расходы и прибыль клиники', async () => {
  backend(head)
  await openNovember()

  const card = await screen.findByRole('region', { name: 'Деньги клиники' })
  expect(card).toHaveTextContent('Деньги клиники за ноябрь 2026')
  const tiles = within(card).getByLabelText('Прибыль клиники за месяц')
  expect(tiles).toHaveTextContent(/Доход клиники: аренда и доли от врачей53\s500 сомполучено 30\s500 сом · ещё не получено 23\s000 сом/)
  expect(tiles).toHaveTextContent(/Расходы клиники−21\s000 сом/)
  expect(tiles).toHaveTextContent(/Склад клиники≈ −800 сом/)
  expect(tiles).toHaveTextContent(/Прибыль клиники31\s700 сом/)
  // Сравнение — с прибылью клиники прошлого месяца целиком
  expect(within(card).getByLabelText('Сравнение прибыли клиники')).toHaveTextContent(/Прибыль клиники ▼ 33% к прошлому месяцу/)
  expect(asked).toEqual(expect.arrayContaining(['2026-11-01', '2026-10-01']))
  // Кто сколько должен клинике
  const rent = within(card).getByRole('table', { name: 'Аренда от врачей' })
  expect(within(rent).getByRole('row', { name: /Айгерим/ })).toHaveTextContent('✓ получено')
  expect(within(rent).getByRole('row', { name: /Дастан/ })).toHaveTextContent(/ещё 20\s000 сом/)
  // Деньги врачей — справочно: «Все врачи вместе» — сумма строк врачей, с материалами (склад клиники на их приёмы — их расход)
  const all = await within(card).findByLabelText('Все врачи вместе')
  expect(all).toHaveTextContent(/выручка 100\s000 сом · аренда −20\s000 сом · доля клиники −6\s000 сом · материалы ≈ −1\s000 сом · их расходы −9\s000 сом · доля общих −6\s000 сом/)
  expect(all).toHaveTextContent(/Чистыми 58\s000 сом/)
  expect(within(card).getByLabelText('Материалы врачей со склада клиники')).toHaveTextContent(/≈ 700 сом \(за счёт врачей\)/)
  expect(within(card).getByLabelText('У врачей, справочно')).toHaveTextContent('Деньги врачей — справочно')

  // Старой «прибыли всех врачей вместе» больше нет
  expect(screen.queryByLabelText('Прибыль за месяц')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Все записанные расходы за ноябрь 2026' })).toBeInTheDocument()
  expect(screen.getByLabelText('Чьи расходы')).toHaveTextContent(/расходы клиники без врача — 15\s000 сом/)
})

test('независимая клиника: выбран врач — его деньги и «Чистыми», как в «Мой заработок»', async () => {
  backend(head)
  await openNovember()
  await choose(await screen.findByRole('button', { name: /^Чья касса:/ }), 'Дастан Т.')

  const line = await screen.findByLabelText('Деньги врача за месяц')
  expect(line).toHaveTextContent(/выручка 40\s000 сом · аренда −20\s000 сом · материалы ≈ −400 сом · его расходы −4\s000 сом · доля общих −3\s000 сом/)
  expect(line).toHaveTextContent(/Чистыми 12\s600 сом/)
  expect(screen.queryByRole('region', { name: 'Деньги клиники' })).not.toBeInTheDocument()
})

/** «12 600 сом» → 12600 */
const somOf = (text: string) => Number((/Чистыми (−?[\d\s]+) сом/.exec(text)?.[1] ?? '').replace(/\s/g, ''))

test('независимая клиника: строки врачей в сумме — ровно «Все врачи вместе»', async () => {
  backend(head)
  await openNovember()
  const all = somOf((await screen.findByLabelText('Все врачи вместе')).textContent ?? '')
  const picker = async (name: string) => {
    await choose(await screen.findByRole('button', { name: /^Чья касса:/ }), name)
    return somOf((await screen.findByLabelText('Деньги врача за месяц')).textContent ?? '')
  }
  const aigerim = await picker('Айгерим Садыкова')
  expect(screen.getByLabelText('Деньги врача за месяц')).toHaveTextContent(/материалы ≈ −600 сом/)
  const dastan = await picker('Дастан Т.')
  expect(aigerim).toBe(45400)
  expect(dastan).toBe(12600)
  expect(aigerim + dastan).toBe(all)
})

test('независимая клиника: в «Итоге месяца по врачам» нет «С долей общих расходов», материалы врачей — справочно', async () => {
  backend(head)
  await openNovember()
  const table = await screen.findByRole('table', { name: 'Итог месяца по врачам' })
  expect(within(table).queryByRole('columnheader', { name: 'С долей общих расходов' })).not.toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: 'Врачу чистыми' })).toBeInTheDocument()
  const check = screen.getByLabelText('Сверка с прибылью')
  expect(within(check).getByLabelText('Материалы врачей со склада клиники')).toHaveTextContent(/≈ 700 сом \(за счёт врачей/)
  expect(check).toHaveTextContent(/Склад клиники \(списано без врача/)
})

test('обычная клиника: прибыль «Расходов» как была, «Деньги клиники» не запрашиваем', async () => {
  backend({ ...head, clinic: { ...head.clinic!, independentDoctors: false } })
  await openNovember()

  const profit = await screen.findByLabelText('Прибыль за месяц')
  expect(profit).toHaveTextContent(/Выручка за приёмы месяца130\s000 сом/)
  expect(profit).toHaveTextContent(/Прибыль97\s200 сом/)
  expect(screen.queryByRole('region', { name: 'Деньги клиники' })).not.toBeInTheDocument()
  expect(asked).toEqual([])
})

type View = Schemas['MonthReportView']

const REPORT: View = {
  month: '2026-11',
  current: {
    month: '2026-11', revenueSom: 130000, debtSom: 2000, costsSom: 21800, profitSom: 31700, rentReceivedSom: 30500, booked: 4, done: 4,
    cancelled: 0, noShow: 0, noShowPercent: 0, newPatients: 1, returningPatients: 3, avgCheckSom: 32500, doctorsLoadPercent: 60,
    independent: true, incomeSom: 53500, incomeNotReceivedSom: 23000, rentUnpaidDoctors: 1, goodsSom: 0,
  },
  previous: {
    month: '2026-10', revenueSom: 50000, debtSom: 0, costsSom: 0, profitSom: 47500, rentReceivedSom: 0, booked: 1, done: 1, cancelled: 0,
    noShow: 0, newPatients: 1, returningPatients: 0, independent: true, incomeSom: 47500, incomeNotReceivedSom: 47500, rentUnpaidDoctors: 2, goodsSom: 0,
  },
  doctors: [
    { doctorId: 1, name: 'Айгерим Садыкова', revenueSom: 60000, previousRevenueSom: 50000, dueSom: 27500, receivedSom: 27500 },
    { doctorId: 2, name: 'Дастан Т.', revenueSom: 40000, previousRevenueSom: 0, dueSom: 20000, receivedSom: 0 },
  ],
  chairs: [], topServices: [], sources: [],
  conclusions: ['Аренду за ноябрь не отметили у 1 врача — 20 000 сом. Получили — отметьте в «Касса → Зарплата → Получено от врача».'],
  autoSend: true, empty: false,
}

test('«Отчёт за месяц» независимой клиники: доход и прибыль клиники, выручка — у врачей', async () => {
  backend(head)
  server.use(http.get('*/api/finance/month-report', () => HttpResponse.json(REPORT)))
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Отчёт за месяц'))

  const tiles = await screen.findByRole('list', { name: 'Главные числа' })
  expect(tiles).toHaveTextContent(/Доход клиники53\s500 сом▲ 13% к октябрю/)
  expect(tiles).toHaveTextContent(/получено 30\s500 сом/)
  expect(tiles).toHaveTextContent(/Прибыль клиники31\s700 сом▼ 33% к октябрю/)
  // Выручки врачей и среднего чека среди плиток нет — это деньги врачей
  expect(tiles).not.toHaveTextContent('Выручка')
  expect(tiles).not.toHaveTextContent('Средний чек')
  expect(screen.getByRole('region', { name: 'Выводы' })).toHaveTextContent('Аренду за ноябрь не отметили у 1 врача')

  const money = screen.getByRole('table', { name: 'Деньги' })
  expect(within(money).getByRole('row', { name: /^Доход клиники/ })).toHaveTextContent(/53\s500 сом47\s500 сом▲ 13%/)
  expect(within(money).getByRole('row', { name: /Ещё не получено/ })).toHaveTextContent(/23\s000 сом/)
  expect(within(money).getByRole('row', { name: /Прибыль клиники/ })).toHaveTextContent(/31\s700 сом47\s500 сом▼ 33%/)
  expect(within(money).queryByRole('row', { name: /^Выручка/ })).not.toBeInTheDocument()

  const doctors = screen.getByRole('table', { name: 'Выручка по врачам' })
  expect(screen.getByRole('heading', { name: 'Врачи: выручка (у врачей) и аренда клинике' })).toBeInTheDocument()
  expect(within(doctors).getByRole('row', { name: /Дастан/ })).toHaveTextContent(/40\s000 сом0 сомраньше было 020\s000 сом0 сом/)
  expect(within(doctors).getByRole('row', { name: /Итого у врачей/ })).toHaveTextContent(/130\s000 сом50\s000 сом▲ 160%53\s500 сом30\s500 сом/)
  expect(screen.queryByText(/все врачи вместе/)).not.toBeInTheDocument()
})
