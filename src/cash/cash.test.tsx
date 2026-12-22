import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { periodText, previousRange } from '../lib/compare'
import { addDays, periodOf, todayIn } from '../lib/time'
import { appointment, me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

beforeEach(() => {
  window.location.hash = '/cash'
})
afterEach(() => {
  window.location.hash = ''
})

const debt = (id: number, patient: string, extra: Partial<Schemas['PaymentQueryDebt']> = {}) => ({
  appointmentId: id, patientId: id, patient, doctorId: 1, doctor: 'Айгерим Садыкова', startAt: `${todayIn()}T04:00:00Z`, chargeSom: 0, paidSom: 0, debtSom: 0, unpaidAtDesk: false, ...extra,
}) satisfies Schemas['PaymentQueryDebt']

test('периоды: неделя — с понедельника, месяц — с 1-го', () => {
  expect(periodOf('week', '2026-10-31')).toEqual({ from: '2026-10-26', to: '2026-10-31' }) // суббота
  expect(periodOf('week', '2026-10-26')).toEqual({ from: '2026-10-26', to: '2026-10-26' }) // понедельник
  expect(periodOf('month', '2026-10-31')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
})

test('админ: выручка за месяц, по способам; выбрать врача — его касса; долги таблицей', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/revenue', ({ request }) => {
      const q = new URL(request.url).searchParams
      asked.push(`${q.get('from')}..${q.get('to')} ${q.get('doctorId') ?? 'все'}`)
      return HttpResponse.json({
        totalSom: q.get('doctorId') ? 7000 : 25000, paidCount: 6, unpaidCount: 1, freeCount: 2, prepaidCount: 1, debtCount: 1, debtSom: 2500, partialCount: 1, partialDebtSom: 1500, discountCount: 0, discountSom: 0, byMethod: { CASH: 15000, TRANSFER: 10000 },
        days: [{ date: '2026-10-01', totalSom: 5000 }, { date: '2026-10-02', totalSom: 20000 }],
        cash: { totalSom: q.get('doctorId') ? 8000 : 31000, paymentsCount: 8, depositsSom: 1000, byMethod: { CASH: 16000, CARD: 15000 }, days: [], openingDebtsSom: 0, advancesSom: 0, giftsSom: 0, refundsSom: 0 },
      } satisfies Schemas['RevenueView'])
    }),
    http.get('*/api/appointments/debts', () => HttpResponse.json([debt(7, 'Бакыт М.', { debtSom: 2000, dueOn: '2020-01-01' })])),
  )
  renderApp()
  expect(await screen.findByLabelText('Выручка за период')).toHaveTextContent(/25\s000 сом/)
  expect(screen.getByText(/Наличные: 15\s000 сом/)).toBeInTheDocument()
  // Рядом — касса: деньги, полученные за период, с пояснением и по способам
  expect(screen.getByLabelText('Касса за период')).toHaveTextContent(/31\s000 сом/)
  expect(screen.getByText('Касса — деньги, полученные за период (по дню оплаты)')).toBeInTheDocument()
  expect(screen.getByText(/^Выручка — оплачено за состоявшиеся приёмы периода \(по дню приёма\)/)).toBeInTheDocument()
  expect(screen.getByText(/Поступлений: 8 · Наличные: 16\s000 сом · Карта: 15\s000 сом · из них предоплаты: 1\s000 сом/)).toBeInTheDocument()
  expect(screen.getByText(/без оплаты: 1/)).toBeInTheDocument()
  // Отметки 0 сом — отдельно: бесплатно и оплачено заранее
  expect(screen.getByText(/Оплачено приёмов: 6/)).toHaveTextContent(/бесплатно: 2 · оплачено заранее: 1/)
  // «Всё в долг» — не «оплачено»: отдельно, с суммой; частичная оплата — «из них с долгом»
  expect(screen.getByText(/Оплачено приёмов: 6/)).toHaveTextContent(/из них с долгом: 1 \(1\s500 сом\) · в долг: 1 \(2\s500 сом\)/)
  const month = periodOf('month')
  expect(asked).toContain(`${month.from}..${month.to} все`)
  // Под переключателем видно, какие даты входят в «Месяц»
  expect(screen.getByLabelText('Даты периода')).toHaveTextContent(periodText('month', month, todayIn()))

  await choose(screen.getByRole('button', { name: /^Чья касса:/ }), 'Дастан Т.')
  expect(await screen.findByLabelText('Выручка за период')).toHaveTextContent(/7\s000 сом/)
  expect(screen.getByLabelText('Касса за период')).toHaveTextContent(/8\s000 сом/)
  expect(asked).toContain(`${month.from}..${month.to} 2`)
  // Сравнение — с теми же числами прошлого месяца; ответ тот же, значит «как было»
  const prev = previousRange('month', month)
  expect(asked).toContain(`${prev.from}..${prev.to} 2`)
  expect(await screen.findByLabelText('Сравнение выручки')).toHaveTextContent('как было к тем же дням прошлого месяца')

  await userEvent.click(screen.getByRole('button', { name: 'День' }))
  await screen.findByLabelText('Выручка за период')
  expect(asked).toContain(`${todayIn()}..${todayIn()} 2`)
  // Любой день: «Вчера» — выручка за вчера и сравнение с тем же днём прошлой недели
  await userEvent.click(screen.getByRole('button', { name: 'Вчера' }))
  const yesterday = addDays(todayIn(), -1)
  await waitForSlow(() => expect(asked).toContain(`${yesterday}..${yesterday} 2`))
  expect(asked).toContain(`${addDays(yesterday, -7)}..${addDays(yesterday, -7)} 2`)

  const debts = screen.getByRole('table', { name: 'Долги пациентов' })
  expect(debts).toHaveTextContent('Бакыт М.')
  expect(debts).toHaveTextContent(/2\s000 сом/)
  // «К оплате» — только где есть регистратура
  expect(screen.queryByRole('heading', { name: /К оплате на кассе/ })).not.toBeInTheDocument()
})

test('врач: на месте выбора врача — «ваша касса»; «в долг» отдельно; поступления — списком, строка открывает приём', async () => {
  const doctorMe = { ...me, admin: false }
  const asked: string[] = []
  const today = todayIn()
  const yesterday = addDays(today, -1)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(doctorMe)),
    http.get('*/api/appointments/revenue', ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('doctorId') ?? 'все')
      return HttpResponse.json({
        totalSom: 3000, paidCount: 1, unpaidCount: 0, freeCount: 0, prepaidCount: 0, debtCount: 1, debtSom: 2000, partialCount: 0, partialDebtSom: 0, discountCount: 0, discountSom: 0,
        byMethod: { CASH: 3000 }, days: [],
        cash: { totalSom: 9500, paymentsCount: 3, depositsSom: 1000, byMethod: { CASH: 3000, TRANSFER: 6500 }, days: [], openingDebtsSom: 5000, advancesSom: 0, giftsSom: 0, refundsSom: 0 },
      } satisfies Schemas['RevenueView'])
    }),
    http.get('*/api/appointments/cash-entries', ({ request }) => {
      asked.push(`entries ${new URL(request.url).searchParams.get('doctorId')}`)
      return HttpResponse.json([
        { paidAt: `${today}T05:10:00Z`, amountSom: 3000, method: 'CASH', purpose: 'VISIT', appointmentId: 41, appointmentStartAt: `${today}T04:00:00Z`,
          patientId: 5, patient: 'Пример А.', takenBy: 'Айгерим Садыкова', viaBot: false },
        { paidAt: `${today}T04:30:00Z`, amountSom: 1500, method: 'TRANSFER', purpose: 'DEBT', appointmentId: 42, appointmentStartAt: `${yesterday}T04:00:00Z`,
          patientId: 6, patient: 'Пример Б.', takenBy: 'Айгерим Садыкова', viaBot: true },
        { paidAt: `${today}T03:00:00Z`, amountSom: 5000, method: 'TRANSFER', purpose: 'OPENING_DEBT', patientId: 7, patient: 'Пример В.', viaBot: false },
      ] satisfies Schemas['PaymentQueryCashEntry'][])
    }),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/42', () => HttpResponse.json(appointment(42, 1, '10:00', 'Пример Б.', { status: 'DONE', paidSom: 1500, chargeSom: 3500, debtSom: 2000, paymentMethod: 'TRANSFER' }))),
  )
  renderApp()
  // Подпись — текст, не выбор
  expect(await screen.findByLabelText('Чья касса')).toHaveTextContent('🧑‍⚕️ Айгерим Садыкова — ваша касса')
  expect(screen.queryByRole('button', { name: /^Чья касса/ })).not.toBeInTheDocument()
  expect(await screen.findByText(/Оплачено приёмов: 1/)).toHaveTextContent(/в долг: 1 \(2\s000 сом\)/)
  expect(asked).toContain('1')

  // Список — только по нажатию: до этого не запрашивается
  expect(asked.some((a) => a.startsWith('entries'))).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: /Поступления \(3\)/ }))
  const list = await screen.findByRole('list', { name: 'Поступления' })
  expect(asked).toContain('entries 1')
  const rows = within(list).getAllByRole('listitem')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toHaveTextContent(/11:10.*приём сегодня 10:00 · Пример А\..*3\s000 сом.*наличные · Айгерим Садыкова/)
  expect(rows[1]).toHaveTextContent(`долг за приём ${yesterday.slice(8, 10)}.${yesterday.slice(5, 7)} · Пример Б.`)
  expect(rows[1]).toHaveTextContent('перевод · Айгерим Садыкова · через бот')
  expect(rows[2]).toHaveTextContent('старый долг (из Excel) · Пример В.')

  await userEvent.click(within(rows[1]!).getByRole('button'))
  const panel = await screen.findByRole('complementary', { name: 'Карточка приёма' })
  expect(panel).toHaveTextContent('Пример Б.')
})

test('регистратура: «К оплате на кассе» — нажать, принять оплату в карточке, строка уходит', async () => {
  let waiting = [debt(30, 'Айгуль Т.', { chargeSom: 4000 })]
  let paid: unknown
  const billed = appointment(30, 1, '09:00', 'Айгуль Т.', { status: 'DONE', chargeSom: 4000, version: 2 })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined, hasReception: true })),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json(waiting)),
    http.get('*/api/appointments/30', () => HttpResponse.json(billed)),
    http.post('*/api/appointments/30/payment', async ({ request }) => {
      paid = await request.json()
      waiting = []
      return HttpResponse.json({ ...billed, paidSom: 4000, paymentMethod: 'CASH', version: 3 })
    }),
  )
  renderApp()
  const table = await screen.findByRole('table', { name: 'К оплате на кассе' })
  expect(table).toHaveTextContent(/4\s000 сом/)
  // Регистратура не видит выручку и долги врачей
  expect(screen.queryByRole('heading', { name: 'Выручка' })).not.toBeInTheDocument()

  await userEvent.click(within(table).getByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка приёма' })
  expect(within(panel).getByLabelText('Сумма, сом')).toHaveValue(4000)
  await userEvent.click(within(panel).getByRole('button', { name: /^Принять оплату/ }))

  expect(await screen.findByText('Никто не ждёт оплаты')).toBeInTheDocument()
  expect(paid).toEqual({ amountSom: 4000, method: 'CASH' })
})

test('«К оплате на кассе» и «Долги» с сервера: сегодня — у кассы, прошлые дни без оплаты — долг с пометкой и кнопками', async () => {
  const today = todayIn()
  const earlier = addDays(today, -3)
  // Вымышленные пациенты. Делит сервер (DebtRule): «к оплате» — только сегодняшний; «на кассу» три дня назад без оплаты —
  // уже в долгах (unpaidAtDesk), рядом с частичной оплатой
  const toPay = [debt(41, 'Тестова Айпери', { chargeSom: 4000, debtSom: 4000, unpaidAtDesk: true })]
  const debts = [
    debt(43, 'Образцова Жылдыз', { chargeSom: 5000, paidSom: 3000, debtSom: 2000, startAt: `${addDays(today, -10)}T05:00:00Z` }),
    debt(42, 'Примеров Бакыт', { chargeSom: 3000, debtSom: 3000, startAt: `${earlier}T05:00:00Z`, unpaidAtDesk: true }),
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, hasReception: true })),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json(toPay)),
    http.get('*/api/appointments/debts', () => HttpResponse.json(debts)),
  )
  renderApp()
  const atDesk = await screen.findByRole('table', { name: 'К оплате на кассе' })
  expect(within(atDesk).getAllByRole('row')).toHaveLength(2)
  expect(atDesk).toHaveTextContent('Тестова Айпери')
  expect(within(atDesk).queryByText('не оплатил на кассе')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: /^К оплате на кассе · 4\s000 сом$/ })).toBeInTheDocument()
  expect(screen.getByText(/Приём сегодня, пациент ещё у стойки/)).toBeInTheDocument()

  // Долги — как прислал сервер, без склейки на фронте; «не оплатил на кассе» — пометкой; итог 2 000 + 3 000
  const owed = await screen.findByRole('table', { name: 'Долги пациентов' })
  expect(owed).toHaveTextContent('Образцова Жылдыз')
  expect(owed).not.toHaveTextContent('Тестова Айпери')
  expect(within(owed).getByText('не оплатил на кассе').closest('tr')).toHaveTextContent('Примеров Бакыт')
  expect(within(owed).getAllByText('не оплатил на кассе')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: /^Долги пациентов · 5\s000 сом$/ })).toBeInTheDocument()
  expect(screen.getByText(/не оплатили на кассе: 1/)).toBeInTheDocument()

  // «Должники» — те же долги одним списком: пометка у имени и обычные «Напомнить» / «Принять оплату»; итог не задвоен
  await userEvent.click(await findSub('Должники'))
  const tiles = await screen.findByRole('list', { name: 'Итог' })
  expect(tiles).toHaveTextContent(/Должны всего5\s000 сом/)
  expect(tiles).toHaveTextContent(/Пациентов2/)
  expect(tiles).toHaveTextContent(/Из них не оплатили на кассе1 · 3\s000 сом/)
  expect(screen.queryByRole('region', { name: 'Не оплатили на кассе в день приёма' })).not.toBeInTheDocument()
  const list = screen.getByRole('list', { name: 'Должники по приёмам' })
  const row = within(list).getByText('не оплатил на кассе').closest('li')!
  expect(row).toHaveTextContent('Примеров Бакыт')
  expect(within(row).getByRole('button', { name: 'Напомнить' })).toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'Принять оплату' })).toBeInTheDocument()
  expect(screen.queryByText('Тестова Айпери')).not.toBeInTheDocument()
})

test('регистратура: «Не оплатили в день приёма» — с сервера (/unpaid-at-desk), отдельной карточкой; долгов она не видит', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined, hasReception: true })),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([debt(51, 'Пробная Асель', { chargeSom: 2500, debtSom: 2500, unpaidAtDesk: true })])),
    http.get('*/api/appointments/unpaid-at-desk', () => HttpResponse.json([
      debt(52, 'Вымышленный Эрлан', { chargeSom: 1500, debtSom: 1500, startAt: `${addDays(todayIn(), -1)}T05:00:00Z`, unpaidAtDesk: true }),
    ])),
  )
  renderApp()
  const atDesk = await screen.findByRole('table', { name: 'К оплате на кассе' })
  expect(atDesk).toHaveTextContent('Пробная Асель')
  expect(atDesk).not.toHaveTextContent('Вымышленный Эрлан')
  const missed = await screen.findByRole('table', { name: 'Не оплатили в день приёма' })
  expect(missed).toHaveTextContent('Вымышленный Эрлан')
  expect(screen.getByRole('heading', { name: /^Не оплатили в день приёма · 1\s500 сом$/ })).toBeInTheDocument()
  expect(screen.queryByRole('table', { name: 'Долги пациентов' })).not.toBeInTheDocument()
})

test('«Врачи работают независимо»: владелец (админ без своего приёма) видит всю кассу; админ-врач — только свою', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctorId: undefined, platform: false, clinic: { ...me.clinic, independentDoctors: true } })),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
  )
  renderApp()
  expect(await screen.findByRole('button', { name: /^Чья касса:/ })).toHaveTextContent('Вся клиника')
})

test('«Должники»: по пациентам — кто сколько должен, с какого числа, просрочено; приём — в карточку', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([
      { appointmentId: 1, startAt: '2026-10-01T04:00:00Z', patientId: 5, patient: 'Айгуль С.', doctor: 'Айгерим', service: 'Пломба', chargeSom: 5000, paidSom: 2000, debtSom: 3000, unpaidAtDesk: false, dueOn: '2026-10-10', doctorId: 0 },
      { appointmentId: 2, startAt: '2026-10-20T04:00:00Z', patientId: 5, patient: 'Айгуль С.', doctor: 'Айгерим', chargeSom: 2000, paidSom: 0, debtSom: 2000, unpaidAtDesk: false, doctorId: 0 },
      { appointmentId: 3, startAt: '2026-10-25T04:00:00Z', patientId: 6, patient: 'Бакыт М.', doctor: 'Айгерим', chargeSom: 8000, paidSom: 0, debtSom: 8000, unpaidAtDesk: false, dueOn: '2099-01-01', doctorId: 0 },
    ] satisfies Schemas['PaymentQueryDebt'][])),
  )
  renderApp()
  await userEvent.click(await findSub('Должники'))
  const tiles = await screen.findByRole('list', { name: 'Итог' })
  expect(tiles).toHaveTextContent(/Должны всего13\s000 сом/)
  expect(tiles).toHaveTextContent(/Пациентов2/)
  expect(tiles).toHaveTextContent(/Просрочили оплату1 · 5\s000 сом/)
  expect(tiles).not.toHaveTextContent('Старые долги')
  const box = screen.getByRole('region', { name: 'Должники' })
  const items = within(box).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent(/Бакыт М\./)
  expect(items[0]).toHaveTextContent(/8\s000 сом/)
  expect(items[1]).toHaveTextContent('2 визита в долг')
  expect(items[1]).toHaveTextContent('Просрочил')
  expect(items[1]).toHaveTextContent('обещал до')

  // По давности — с самого давнего неоплаченного визита; «Просрочили» — только просроченные
  await userEvent.click(screen.getByRole('combobox', { name: 'Порядок' }))
  await userEvent.click(await screen.findByRole('option', { name: 'По давности' }))
  expect(within(box).getAllByRole('listitem')[0]).toHaveTextContent('Айгуль С.')
  await userEvent.click(screen.getByRole('button', { name: 'Просрочили · 1' }))
  expect(within(box).getAllByRole('listitem')).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Все' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск должника' }), 'бакыт')
  expect(within(box).getAllByRole('listitem')).toHaveLength(1)
  expect(within(box).getByRole('listitem')).toHaveTextContent('Бакыт М.')
})

test('«Должники»: никого — коротко «Должников нет 🎉»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([] satisfies Schemas['PaymentQueryDebt'][])),
  )
  renderApp()
  await userEvent.click(await findSub('Должники'))
  expect(await screen.findByText('Должников нет 🎉')).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Итог' })).not.toBeInTheDocument()
})

test('«Должники»: долг из прежней программы — отдельным блоком и плиткой, «Принять оплату» → как отдали', async () => {
  let debts: Schemas['OpeningDebtsView'][] = [{ id: 7, patientId: 9, patient: 'Пример Старый', amountSom: 2500, createdAt: '2026-11-10T06:00:00Z' }]
  const paid: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([] satisfies Schemas['PaymentQueryDebt'][])),
    http.get('*/api/opening-debts', () => HttpResponse.json(debts)),
    http.post('*/api/opening-debts/:id/paid', async ({ request, params }) => {
      paid.push({ id: params.id, ...(await request.json() as object) })
      debts = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp()
  await userEvent.click(await findSub('Должники'))
  const box = await screen.findByRole('region', { name: 'Старые долги из прежней программы' })
  expect(box).toHaveTextContent(/Пример Старый/)
  expect(box).toHaveTextContent(/2\s500 сом/)
  expect(screen.getByRole('list', { name: 'Итог' })).toHaveTextContent(/Старые долги из прежней программы2\s500 сом/)
  await userEvent.click(within(box).getByRole('button', { name: 'Принять оплату' }))
  await userEvent.click(within(box).getByRole('button', { name: 'Переводом (Mbank и др.)' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Старые долги из прежней программы' })).not.toBeInTheDocument())
  expect(await screen.findByText('Должников нет 🎉')).toBeInTheDocument()
  expect(paid).toEqual([{ id: '7', method: 'TRANSFER' }])
})

test('«Должники» врача: долги из прежней программы не спрашиваем — сервер ответил бы 403', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([debt(7, 'Бакыт М.', { debtSom: 2000 })])),
    http.get('*/api/opening-debts', ({ request }) => {
      asked.push(request.url)
      return HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })
    }),
  )
  renderApp()
  await userEvent.click(await findSub('Должники'))
  expect(await screen.findByText('Бакыт М.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Старые долги из прежней программы' })).not.toBeInTheDocument()
  expect(asked).toEqual([])
})

test('«Должники»: семья — одной строкой, «Семьи вместе» можно выключить', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/families', () => HttpResponse.json([{ id: 9, name: 'Семья Садыкова', members: [{ id: 5, fullName: 'Айгуль С.' }, { id: 6, fullName: 'Эрлан С.' }] }])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([
      { appointmentId: 1, startAt: '2026-10-01T04:00:00Z', patientId: 5, patient: 'Айгуль С.', debtSom: 3000, unpaidAtDesk: false, doctorId: 0, chargeSom: 0, paidSom: 0 },
      { appointmentId: 2, startAt: '2026-10-02T04:00:00Z', patientId: 6, patient: 'Эрлан С.', debtSom: 2000, unpaidAtDesk: false, doctorId: 0, chargeSom: 0, paidSom: 0 },
    ] satisfies Schemas['PaymentQueryDebt'][])),
  )
  renderApp()
  await userEvent.click(await findSub('Должники'))
  const box = await screen.findByRole('region', { name: 'Должники' })
  expect(await within(box).findByText('👨‍👩‍👧 Семья Садыкова')).toBeInTheDocument()
  expect(within(box).getAllByRole('listitem')).toHaveLength(1)
  // «Семьи вместе» — в строке шапки «Кассы» (PageHead), не в карточке
  await userEvent.click(screen.getByRole('checkbox', { name: 'Семьи вместе' }))
  expect(within(box).getAllByRole('listitem')).toHaveLength(2)
})
