import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { addDays, todayIn } from '../lib/time'
import { appointment, me, renderApp } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { LabOrderDialog } from './LabOrderDialog'
import { PatientTechnician } from './PatientTechnician'

type Order = Schemas['LabOrderView']
type Expense = Schemas['ExpensesExpense']

/**
 * «Техник и лаборатория» в карточке приёма (2026-12-28, владелец: «расход технику написали, а в лаборатории ничего нет»): работа и
 * деньги за неё — одним сохранением, лаборатория — если хочется; записанный расход превращается в работу, второго расхода нет.
 * «Сейчас» — 2026-11-11 12:00. Пациенты, врачи, лаборатории — вымышленные.
 */
const lab = (id: number, name: string, extra: Partial<Schemas['LabView']> = {}): Schemas['LabView'] =>
  ({ id, name, phone: `99655511122${id}`, archived: false, boardLink: false, notified: false, ...extra })
const crown: Order = {
  id: 9, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', kind: 'CROWN', teeth: '36', work: 'Коронка 36',
  sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'SENT', reworkCount: 0, overdue: false, paid: false, canMoney: true, canDelete: true,
  createdAt: '2026-11-04T05:00:00Z', number: 9, patientCode: 'П-0009', works: [{ kind: 'CROWN', teeth: '36', quantity: 1, work: 'Коронка 36' }],
}
const spent = (id: number, extra: Partial<Expense> = {}): Expense => ({
  id, spentOn: '2026-11-10', amountSom: 1300, category: 'Зуботехническая лаборатория', comment: '16 зуба м.к', doctorId: 1, patientId: 10,
  patient: 'Бакыт Тестов', repeatMonthly: false, fromCash: false, ...extra,
})

function backend({ orders = [], expenses = [], labs = [lab(5, 'Дент-Лаб'), lab(6, 'Лаб-Плюс')], recent = [] }: {
  orders?: Order[]
  expenses?: Expense[]
  labs?: Schemas['LabView'][]
  recent?: number[]
}) {
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/labs', () => HttpResponse.json(labs)),
    http.get('*/api/labs/recent', () => HttpResponse.json({ labIds: recent } satisfies Schemas['LabControllerRecentLab'])),
    http.get('*/api/lab-orders', () => HttpResponse.json(orders)),
    http.get('*/api/patients/:id/expenses', () => HttpResponse.json(expenses)),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json([{ number: 16, state: 'CARIES' }])),
    http.post('*/api/lab-orders', async ({ request }) => {
      const body = (await request.json()) as Schemas['LabOrderDraft']
      calls.push({ path: 'create', body })
      const o: Order = { ...crown, id: 50 + calls.length, teeth: body.teeth, work: `Коронка ${body.teeth}`, status: body.status ?? 'SENT',
        labId: body.labId, labName: labs.find((l) => l.id === body.labId)?.name, labPhone: labs.find((l) => l.id === body.labId)?.phone,
        priceSom: body.priceSom ?? expenses.find((x) => x.id === body.expenseId)?.amountSom, paid: Boolean(body.paid || body.expenseId),
        expenseId: body.expenseId ?? (body.paid ? 99 : undefined), works: [], linkUrl: body.labId ? 'https://tish.kg/l#secret' : undefined }
      orders = [...orders, o]
      return HttpResponse.json(o, { status: 201 })
    }),
    http.post('*/api/lab-orders/:id/pay', async ({ params, request }) => {
      const body = (await request.json()) as Schemas['LabControllerPay']
      calls.push({ path: `pay ${params.id}`, body })
      orders = orders.map((o) => (o.id === Number(params.id) ? { ...o, paid: true, expenseId: body.expenseId } : o))
      return HttpResponse.json(orders.find((o) => o.id === Number(params.id)))
    }),
  )
  return calls
}

function show(ui: React.ReactElement) {
  return render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>{ui}</QueryClientProvider>)
}
const visit = appointment(10, 1, '09:00', 'Бакыт Тестов', { status: 'DONE' })
const section = (props: Partial<React.ComponentProps<typeof PatientTechnician>> = {}) =>
  show(<PatientTechnician me={me} patient={visit.patient} appointment={visit} doctorId={1} money {...props} />)
const open = async () => {
  const fold = await screen.findByRole('region', { name: 'Техник и лаборатория' })
  await userEvent.click(within(fold).getByRole('button', { name: /^Техник и лаборатория/ }))
  return fold
}
const pressed = (name: string) => within(screen.getByRole('group', { name })).getAllByRole('button', { pressed: true }).map((b) => b.textContent)

beforeEach(() => localStorage.clear())
afterEach(() => { window.location.hash = '' })

test('«＋ Работа технику»: зуб приёма подставлен, сумма — и расход, и цена; лабораторию не указали — работа всё равно в списке', async () => {
  const calls = backend({})
  section()
  const fold = await open()
  await waitForSlow(() => expect(fold).toHaveTextContent('Техник и лабораториянет'))
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Работа технику' }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  expect(within(dialog).getByLabelText('Зубы')).toHaveValue('16')
  expect(pressed('Вид работы')).toEqual(['Коронка'])
  expect(pressed('Лаборатория')).toEqual(['Не указывать'])
  expect(pressed('Где работа сейчас')).toEqual(['У техника'])
  // Главное — без лишнего: ни цвета, ни количества; врач приёма известен
  expect(within(dialog).queryByLabelText('Цвет (шкала VITA)')).toBeNull()
  expect(within(dialog).queryByRole('status', { name: 'Количество' })).toBeNull()
  expect(within(dialog).queryByLabelText('Врач')).toBeNull()
  // Суммы нет — об оплате не спрашиваем; вписали — «Уже заплатили»
  expect(within(dialog).queryByRole('group', { name: 'Оплата технику' })).toBeNull()
  await userEvent.type(within(dialog).getByLabelText('Цена технику, сом'), '1300')
  expect(pressed('Оплата технику')).toEqual(['Уже заплатили'])
  expect(dialog).toHaveTextContent('Расход запишется сам, сегодняшним днём.')
  // Отправлять некому — «Сохранить» и «Отмена» рядом
  expect(within(dialog).queryByRole('button', { name: 'Сохранить и отправить' })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'create', body: {
    patientId: 10, doctorId: 1, kind: 'CROWN', teeth: '16', quantity: 1, sentOn: todayIn(), dueOn: addDays(todayIn(), 7), status: 'SENT',
    paid: true, priceSom: 1300, more: [],
  } }])
  const row = await within(fold).findByRole('button', { name: 'Открыть заказ: Коронка 16' })
  expect(row).toHaveTextContent('лаборатория не указана')
  expect(row.closest('li')).toHaveTextContent(/1 300 сом/)
  expect(within(fold).getByRole('button', { name: 'Указать лабораторию: Коронка 16' })).toBeInTheDocument()
})

test('работа уже стоит, заплатим потом: срока и отправки нет; ответ об оплате запомнен для этого врача', async () => {
  const calls = backend({ recent: [6] })
  section()
  const fold = await open()
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Работа технику' }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  // Последняя лаборатория врача — первой и выбрана
  await waitForSlow(() => expect(pressed('Лаборатория')).toEqual(['Лаб-Плюс']))
  expect(within(within(dialog).getByRole('group', { name: 'Лаборатория' })).getAllByRole('button').map((b) => b.textContent))
    .toEqual(['Не указывать', 'Лаб-Плюс', 'Дент-Лаб', '＋ Новая'])
  expect(within(dialog).getByRole('button', { name: 'Сохранить и отправить' })).toBeEnabled()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Стоит у пациента' }))
  expect(within(dialog).queryByLabelText('Срок готовности')).toBeNull()
  expect(within(dialog).queryByRole('button', { name: 'Сохранить и отправить' })).toBeNull()
  await userEvent.type(within(dialog).getByLabelText('Цена технику, сом'), '2000')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Заплатим потом' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual({ patientId: 10, doctorId: 1, labId: 6, kind: 'CROWN', teeth: '16', quantity: 1, status: 'FITTED', priceSom: 2000, more: [] })
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  // Не оплачено — видно и в свёрнутой строке, и «Заплатить» на карточке
  await waitForSlow(() => expect(fold).toHaveTextContent('не оплачено 2 000 сом'))
  expect(within(fold).getByRole('button', { name: 'Заплатить технику: Коронка 16' })).toBeInTheDocument()

  await userEvent.click(within(fold).getByRole('button', { name: '＋ Работа технику' }))
  await userEvent.type(within(await screen.findByRole('dialog', { name: 'Работа технику' })).getByLabelText('Цена технику, сом'), '500')
  expect(pressed('Оплата технику')).toEqual(['Заплатим потом'])
})

test('расход без работы → «Завести работу»: зуб и материал из комментария, сумма — из расхода, второго расхода нет', async () => {
  const calls = backend({ expenses: [spent(7)] })
  section()
  const fold = await open()
  const loose = await within(fold).findByRole('list', { name: 'Расходы на техника без работы' })
  expect(loose).toHaveTextContent('1 300 сом 10 нояб · «16 зуба м.к»')
  expect(within(fold).getByRole('button', { name: /^Техник и лаборатория/ })).toHaveTextContent('1 300 сом')
  await userEvent.click(within(loose).getByRole('button', { name: /^Завести работу/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  expect(within(dialog).getByRole('region', { name: 'Расход на техника' })).toHaveTextContent('1 300 сом — расход 10 нояб, «16 зуба м.к»')
  expect(pressed('Вид работы')).toEqual(['Коронка'])
  expect(within(dialog).getByLabelText('Зубы')).toHaveValue('16')
  expect(within(dialog).getByLabelText('Материал')).toHaveValue('металлокерамика')
  // Сумма уже есть — ни поля, ни вопроса об оплате
  expect(within(dialog).queryByLabelText('Цена технику, сом')).toBeNull()
  expect(within(dialog).queryByRole('group', { name: 'Оплата технику' })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'create', body: {
    patientId: 10, doctorId: 1, kind: 'CROWN', kindNote: 'металлокерамика', teeth: '16', quantity: 1, sentOn: '2026-11-10', dueOn: '2026-11-18',
    status: 'SENT', expenseId: 7, note: '16 зуба м.к', more: [],
  } }])
  // Работа есть — расход больше не «без работы»
  await waitForSlow(() => expect(within(fold).queryByRole('list', { name: 'Расходы на техника без работы' })).toBeNull())
  expect(within(fold).getByRole('button', { name: 'Открыть заказ: Коронка 16' })).toBeInTheDocument()
})

test('комментарий не поняли — вид не выбран, и сказано почему нельзя сохранить; давний расход — работа уже стоит', async () => {
  const calls = backend({ expenses: [spent(7, { comment: 'Азамату', spentOn: '2026-10-01' })] })
  section()
  const fold = await open()
  await userEvent.click(await within(fold).findByRole('button', { name: /^Завести работу/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  expect(within(within(dialog).getByRole('group', { name: 'Вид работы' })).queryAllByRole('button', { pressed: true })).toEqual([])
  expect(dialog).toHaveTextContent('Выберите, что делает техник')
  expect(within(dialog).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  expect(pressed('Где работа сейчас')).toEqual(['Стоит у пациента'])
  await userEvent.click(within(dialog).getByRole('button', { name: 'Протез съёмный' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual({ patientId: 10, doctorId: 1, kind: 'DENTURE', quantity: 1, status: 'FITTED', expenseId: 7, note: 'Азамату', more: [] })
})

test('работа по этому расходу уже записана без оплаты — предложить связать, а не заводить вторую', async () => {
  const calls = backend({ orders: [{ ...crown, priceSom: 1300 }], expenses: [spent(7)] })
  section()
  const fold = await open()
  await userEvent.click(await within(fold).findByRole('button', { name: /^Завести работу/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  expect(await within(dialog).findByText(/эта работа уже есть/)).toHaveTextContent('Коронка 36')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Связать расход с ней' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'pay 9', body: { expenseId: 7 } }])
})

test('без права на деньги — работы видны, сумм и расходов нет; до приёма без работ раздела нет вовсе', async () => {
  const asked: string[] = []
  backend({ orders: [{ ...crown, canMoney: false, canDelete: false }] })
  server.use(http.get('*/api/patients/:id/expenses', ({ request }) => {
    asked.push(request.url)
    return HttpResponse.json([])
  }))
  const view = section({ money: false, quiet: true, canOrder: false })
  const fold = await open()
  expect(fold).toHaveTextContent('1 работа')
  expect(fold).not.toHaveTextContent('сом')
  expect(within(fold).queryByRole('button', { name: /Заплатить|Другой расход|Работа технику/ })).toBeNull()
  view.unmount()
  backend({ orders: [] })
  section({ money: false, quiet: true })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Техник и лаборатория' })).toBeNull()
  expect(asked).toEqual([])
})

test('раздел «Лаборатория»: работа без лаборатории в списке, отбор «Не указана», долги и расходы без работы', async () => {
  window.location.hash = '/lab'
  const calls = backend({ orders: [{ ...crown, priceSom: 4500 }] })
  const asked: string[] = []
  server.use(
    http.get('*/api/lab-orders', ({ request }) => {
      const url = new URL(request.url)
      asked.push(url.search)
      return HttpResponse.json(url.searchParams.get('fitted') === 'true' ? [] : [{ ...crown, priceSom: 4500 }])
    }),
    http.get('*/api/lab-orders/debts', () => HttpResponse.json({ totalSom: 4500, labs: [{ som: 4500, orders: 1 }] } satisfies Schemas['LabControllerDebts'])),
    http.get('*/api/lab-orders/expenses', () => HttpResponse.json([spent(7, { patient: 'Нурлан Тестов', patientId: 11 })])),
  )
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  const card = within(group).getByRole('button', { name: 'Открыть заказ: Коронка 36' }).closest('li')!
  expect(card).toHaveTextContent('П-0009 · лаборатория не указана · срок 14 нояб')
  expect(within(card).queryByRole('button', { name: /WhatsApp|Ссылка/ })).toBeNull()
  expect(within(card).getByRole('button', { name: 'Указать лабораторию: Коронка 36' })).toBeInTheDocument()
  expect(await screen.findByText(/Должны лабораториям/)).toHaveTextContent('Должны лабораториям: 4 500 сом')
  await choose(screen.getByRole('combobox', { name: 'Лаборатория' }), 'Не указана')
  await waitForSlow(() => expect(asked.some((q) => q.includes('noLab=true') && !q.includes('labId'))).toBe(true))

  const loose = await screen.findByRole('region', { name: 'Расходы на техника без работы' })
  await userEvent.click(within(loose).getByRole('button', { name: /^Расходы на техника без работы/ }))
  expect(loose).toHaveTextContent('1 300 сом Нурлан Тестов · 10 нояб · «16 зуба м.к»')
  await userEvent.click(within(loose).getByRole('button', { name: /^Завести работу/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Работа технику' })
  expect(dialog).toHaveTextContent('Пациент: Нурлан Тестов')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toMatchObject({ patientId: 11, expenseId: 7, kind: 'CROWN', teeth: '16' })
})

test('лабораторию указали потом — наряд можно сразу отправить технику', async () => {
  backend({})
  const sent: Schemas['LabOrderDraft'][] = []
  server.use(http.put('*/api/lab-orders/9', async ({ request }) => {
    const body = (await request.json()) as Schemas['LabOrderDraft']
    sent.push(body)
    return HttpResponse.json({ ...crown, labId: 5, labName: 'Дент-Лаб', labPhone: '996555111225', linkUrl: 'https://tish.kg/l#first' } satisfies Order)
  }))
  show(<LabOrderDialog me={me} order={crown} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ: Коронка 36' })
  expect(within(dialog).getByRole('region', { name: 'От лаборатории' })).toHaveTextContent('Лаборатория не указана')
  expect(within(dialog).queryByRole('button', { name: 'Новая ссылка для лаборатории' })).toBeNull()
  await choose(within(dialog).getByRole('combobox', { name: 'Лаборатория' }), 'Дент-Лаб')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  const done = await screen.findByRole('dialog', { name: 'Лаборатория указана' })
  expect(sent[0]).toMatchObject({ labId: 5, teeth: '36' })
  expect(sent[0]).not.toHaveProperty('status')
  expect(decodeURIComponent(within(done).getByRole('link', { name: 'Отправить технику в WhatsApp' }).getAttribute('href')!)).toContain('https://tish.kg/l#first')
})
