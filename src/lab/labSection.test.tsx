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
import { LabSection } from './LabSection'

type Order = Schemas['LabOrderView']
type Expense = Schemas['ExpensesExpense']

/**
 * «Лаборатория» в карточке приёма (2026-12-28, владелец: «только заказ в лабораторию, с выбором лаба, и цену сразу в расходы в кассе»).
 * «Сейчас» — 2026-11-11 12:00. Пациенты, врачи, лаборатории — вымышленные.
 */
const lab = (id: number, name: string, extra: Partial<Schemas['LabView']> = {}): Schemas['LabView'] =>
  ({ id, name, phone: `99655511122${id}`, archived: false, boardLink: false, notified: false, ...extra })
const crown: Order = {
  id: 9, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', kind: 'CROWN', teeth: '36', work: 'Коронка 36',
  sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'SENT', reworkCount: 0, unread: 0, overdue: false, paid: false, canMoney: true, canDelete: true,
  createdAt: '2026-11-04T05:00:00Z', number: 9, patientCode: 'П-0009', works: [{ kind: 'CROWN', teeth: '36', quantity: 1, work: 'Коронка 36' }],
}
const spent = (id: number, extra: Partial<Expense> = {}): Expense => ({
  id, spentOn: '2026-11-10', amountSom: 2700, category: 'Зуботехническая лаборатория', comment: '24 зуба м.к', doctorId: 1, patientId: 10,
  patient: 'Бакыт Тестов', repeatMonthly: false, fromCash: false, ...extra,
})

/** Коронка в прайсе одна, виниров — два */
const priceList: Schemas['LabSitesSite'] = { code: 'dent', name: 'Дент-Лаб', phone: '996555000111', photos: [], prices: [{ name: 'Коронка циркониевая', priceSom: 4500, days: 5, per: 'UNIT' },
  { name: 'Винир E-max', priceSom: 9000, per: 'UNIT' }, { name: 'Винир керамический', priceSom: 7000, per: 'UNIT' }] }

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
      const o: Order = { ...crown, id: 50 + calls.length, appointmentId: body.appointmentId, teeth: body.teeth, work: `Коронка ${body.teeth}`, status: body.status ?? 'SENT',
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
const section = (props: Partial<React.ComponentProps<typeof LabSection>> = {}) =>
  show(<LabSection me={me} patient={visit.patient} appointment={visit} doctorId={1} money {...props} />)
const open = async () => {
  const fold = await screen.findByRole('region', { name: 'Лаборатория' })
  await userEvent.click(within(fold).getByRole('button', { name: /^Лаборатория/ }))
  return fold
}
const pressed = (name: string) => within(screen.getByRole('group', { name })).getAllByRole('button', { pressed: true }).map((b) => b.textContent)

beforeEach(() => localStorage.clear())
afterEach(() => { window.location.hash = '' })

test('«＋ Заказ в лабораторию»: только главное, зуб приёма подставлен; цена — сразу расход в кассе, одним запросом', async () => {
  const calls = backend({ recent: [6] })
  section()
  const fold = await open()
  await waitForSlow(() => expect(fold).toHaveTextContent('Лабораториянет'))
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  // Последняя лаборатория врача — выбрана; можно и не указывать, и завести новую
  await waitForSlow(() => expect(within(dialog).getByRole('combobox', { name: 'Лаборатория' })).toHaveTextContent('Лаб-Плюс'))
  expect(within(dialog).getByRole('button', { name: '＋ Новая' })).toBeInTheDocument()
  expect(within(dialog).getByLabelText('Зубы')).toHaveValue('16')
  expect(pressed('Вид работы')).toEqual(['Коронка'])
  for (const extra of ['Цвет (шкала VITA)', 'Врач', 'Статья']) expect(within(dialog).queryByLabelText(extra)).toBeNull()
  expect(within(dialog).queryByRole('group', { name: 'Где работа сейчас' })).toBeNull()
  // Цены нет — о деньгах не спрашиваем
  expect(within(dialog).queryByRole('checkbox', { name: 'Заплатим позже' })).toBeNull()
  await userEvent.type(within(dialog).getByLabelText('Цена, сом'), '2700')
  expect(within(dialog).getByRole('checkbox', { name: 'Заплатим позже' })).not.toBeChecked()
  expect(dialog).toHaveTextContent('Расход сразу запишется в кассу')
  await choose(within(dialog).getByRole('combobox', { name: 'Лаборатория' }), 'Лаборатория не указана')
  // Отправлять некому — «Сохранить» и «Отмена» рядом
  expect(within(dialog).queryByRole('button', { name: 'Сохранить и отправить' })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'create', body: {
    patientId: 10, doctorId: 1, kind: 'CROWN', teeth: '16', quantity: 1, sentOn: todayIn(), dueOn: addDays(todayIn(), 7), status: 'SENT',
    paid: true, priceSom: 2700, more: [], appointmentId: 10,
  } }])
  const row = await within(fold).findByRole('button', { name: 'Открыть заказ: Коронка 16' })
  expect(row).toHaveTextContent('лаборатория не указана')
  expect(row.closest('li')).toHaveTextContent(/2 700 сом · оплачено/)
})

test('«Заплатим позже» — расхода нет, сумма видна как неоплаченная; без цены — только заказ', async () => {
  const calls = backend({ recent: [6] })
  section()
  const fold = await open()
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  let dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await waitForSlow(() => expect(within(dialog).getByRole('button', { name: 'Сохранить и отправить' })).toBeEnabled())
  await userEvent.type(within(dialog).getByLabelText('Цена, сом'), '2000')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Заплатим позже' }))
  expect(dialog).toHaveTextContent('Расхода пока нет: сумма — в «Должны лабораториям»')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toMatchObject({ labId: 6, priceSom: 2000, paid: false })
  await waitForSlow(() => expect(fold).toHaveTextContent('не оплачено 2 000 сом'))
  expect(within(fold).getByRole('button', { name: 'Заплатить технику: Коронка 16' })).toBeInTheDocument()

  // В следующий раз галочка снова снята; цену не вписали — ни цены, ни оплаты
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(2))
  expect(calls[1]!.body).not.toHaveProperty('priceSom')
  expect(calls[1]!.body).not.toHaveProperty('paid')
})

test('«Ещё» открывает цвет, комментарий и вторую работу; введённое остаётся', async () => {
  backend({})
  section()
  await userEvent.click(within(await open()).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await userEvent.type(within(dialog).getByLabelText('Цена, сом'), '900')
  await userEvent.click(within(dialog).getByRole('button', { name: /^Ещё: цвет/ }))
  expect(within(dialog).getByLabelText('Цена, сом')).toHaveValue('900')
  expect(within(dialog).getByLabelText('Цвет (шкала VITA)')).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: '＋ Ещё работа' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: /^Комментарий для лаборатории/ })).toBeInTheDocument()
})

test('цена сама — из прайса лаборатории: такая работа там одна; своя цена главнее', async () => {
  backend({ labs: [lab(5, 'Дент-Лаб', { page: 'dent' })], recent: [5] })
  server.use(http.get('*/web/labs/dent', () => HttpResponse.json(priceList)))
  section()
  await userEvent.click(within(await open()).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await waitForSlow(() => expect(within(dialog).getByLabelText('Цена, сом')).toHaveValue('4500'))
  expect(dialog).toHaveTextContent('По прайсу лаборатории')
  // Виниров в прайсе два — не угадываем
  await userEvent.click(within(dialog).getByRole('button', { name: 'Винир' }))
  expect(within(dialog).getByLabelText('Цена, сом')).toHaveValue('')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Коронка' }))
  await userEvent.clear(within(dialog).getByLabelText('Цена, сом'))
  await userEvent.type(within(dialog).getByLabelText('Цена, сом'), '4000')
  expect(within(dialog).getByLabelText('Цена, сом')).toHaveValue('4000')
})

test('расход, записанный раньше, → «Сделать заказом»: зуб и материал из комментария, сумма — из расхода, второго расхода нет', async () => {
  const calls = backend({ expenses: [spent(7), spent(8, { category: 'Доставка', amountSom: 300, comment: 'Алматы' })] })
  section()
  const fold = await open()
  const before = await within(fold).findByRole('list', { name: 'Расходы, записанные раньше' })
  expect(before).toHaveTextContent('2 700 сом Зуботехническая лаборатория10 нояб · «24 зуба м.к»')
  // Другие статьи — только строкой: править их в «Кассе»
  const other = within(before).getAllByRole('listitem')[1]!
  expect(other).toHaveTextContent('300 сом Доставка10 нояб · «Алматы»')
  expect(within(other).queryByRole('button')).toBeNull()
  await userEvent.click(within(before).getByRole('button', { name: /^Сделать заказом/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(within(dialog).getByRole('region', { name: 'Расход на техника' })).toHaveTextContent('2 700 сом — расход 10 нояб, «24 зуба м.к»')
  expect(within(dialog).getByLabelText('Зубы')).toHaveValue('24')
  expect(within(dialog).getByLabelText('Материал')).toHaveValue('металлокерамика')
  // Сумма уже есть — ни поля, ни галочки
  expect(within(dialog).queryByLabelText('Цена, сом')).toBeNull()
  expect(within(dialog).queryByRole('checkbox', { name: 'Заплатим позже' })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'create', body: {
    patientId: 10, doctorId: 1, kind: 'CROWN', kindNote: 'металлокерамика', teeth: '24', quantity: 1, sentOn: '2026-11-10', dueOn: '2026-11-18',
    status: 'SENT', expenseId: 7, note: '24 зуба м.к', more: [],
  } }])
  // Заказ есть — строки этого расхода больше нет, «Доставка» осталась
  await waitForSlow(() => expect(within(fold).getByRole('list', { name: 'Расходы, записанные раньше' })).not.toHaveTextContent('2 700'))
  expect(within(fold).getByRole('list', { name: 'Расходы, записанные раньше' })).toHaveTextContent('Доставка')
})

test('комментарий не поняли — вид не выбран, и сказано почему нельзя сохранить; давний расход — работа уже стоит', async () => {
  const calls = backend({ expenses: [spent(7, { comment: 'Азамату', spentOn: '2026-10-01' })] })
  section()
  const fold = await open()
  await userEvent.click(await within(fold).findByRole('button', { name: /^Сделать заказом/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(within(within(dialog).getByRole('group', { name: 'Вид работы' })).queryAllByRole('button', { pressed: true })).toEqual([])
  expect(dialog).toHaveTextContent('Выберите, что делает техник')
  expect(within(dialog).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  expect(pressed('Где работа сейчас')).toEqual(['Стоит у пациента'])
  await userEvent.click(within(dialog).getByRole('button', { name: 'Протез съёмный' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual({ patientId: 10, doctorId: 1, kind: 'DENTURE', quantity: 1, status: 'FITTED', expenseId: 7, note: 'Азамату', more: [] })
})

test('заказ по этому расходу уже есть без оплаты — предложить связать, а не заводить второй', async () => {
  const calls = backend({ orders: [{ ...crown, priceSom: 2700 }], expenses: [spent(7)] })
  section()
  const fold = await open()
  await userEvent.click(await within(fold).findByRole('button', { name: /^Сделать заказом/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(await within(dialog).findByText(/этот заказ уже есть/)).toHaveTextContent('Коронка 36')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Связать расход с ним' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'pay 9', body: { expenseId: 7 } }])
})

test('в приёме — его заказы: сделанные из него и примерка на нём; остальные заказы пациента — по нажатию', async () => {
  const other = (id: number, work: string, extra: Partial<Order> = {}): Order => ({ ...crown, id, work, works: [{ kind: 'CROWN', quantity: 1, work }], ...extra })
  backend({ orders: [other(1, 'Коронка 11', { appointmentId: 10 }), other(2, 'Коронка 12', { fittingAppointmentId: 10, status: 'READY' }),
    other(3, 'Коронка 13'), other(4, 'Коронка 14', { status: 'FITTED' })] })
  section()
  const fold = await open()
  const names = () => within(within(fold).getByRole('list', { name: 'Заказы в лабораторию' })).getAllByRole('button', { name: /^Открыть заказ/ })
    .map((b) => b.getAttribute('aria-label')!.replace('Открыть заказ: ', ''))
  await waitForSlow(() => expect(names()).toEqual(['Коронка 11', 'Коронка 12']))
  await userEvent.click(within(fold).getByRole('button', { name: 'Другие заказы пациента: 2' }))
  expect(names()).toEqual(['Коронка 11', 'Коронка 12', 'Коронка 13', 'Коронка 14'])
})

test('оплаченный заказ: цену меняют вместе с расходом; удалить — с расходом или без него', async () => {
  const calls = backend({ orders: [{ ...crown, appointmentId: 10, priceSom: 2700, paid: true, expenseId: 99 }] })
  server.use(
    http.put('*/api/lab-orders/9', async ({ request }) => {
      calls.push({ path: 'put', body: ((await request.json()) as Schemas['LabOrderDraft']).priceSom })
      return HttpResponse.json({ ...crown, priceSom: 3000, paid: true, expenseId: 99 })
    }),
    http.delete('*/api/lab-orders/9', ({ request }) => {
      calls.push({ path: `delete${new URL(request.url).search}` })
      return new HttpResponse(null, { status: 204 })
    }),
  )
  section()
  const fold = await open()
  await userEvent.click(await within(fold).findByRole('button', { name: 'Открыть заказ: Коронка 36' }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ: Коронка 36' })
  const price = within(dialog).getByLabelText('Цена, сом')
  expect(dialog).toHaveTextContent('Расход в кассе изменится вместе с ценой.')
  await userEvent.clear(price)
  expect(dialog).toHaveTextContent('Без цены расход в кассе удалится.')
  await userEvent.type(price, '3000')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  for (const name of ['Удалить и расход', 'Расход оставить']) {
    await userEvent.click(within(fold).getByRole('button', { name: 'Ещё: Коронка 36' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Удалить' }))
    const ask = await screen.findByRole('dialog', { name: 'Удалить заказ' })
    expect(ask).toHaveTextContent('В кассе записан расход 2 700 сом')
    await userEvent.click(within(ask).getByRole('button', { name }))
    await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  expect(calls).toEqual([{ path: 'put', body: 3000 }, { path: 'delete?keepExpense=false' }, { path: 'delete?keepExpense=true' }])
})

test('ассистент заказывает, но денег не видит: ни цены, ни цен прайса, ни расходов; без права заказывать и без заказов раздела нет', async () => {
  const asked: string[] = []
  const assistant = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }
  backend({ orders: [{ ...crown, appointmentId: 10, canMoney: false, canDelete: false }], labs: [lab(5, 'Дент-Лаб', { page: 'dent' })], recent: [5] })
  server.use(http.get('*/web/labs/dent', () => HttpResponse.json(priceList)), http.get('*/api/patients/:id/expenses', ({ request }) => {
    asked.push(request.url)
    return HttpResponse.json([])
  }))
  const view = section({ me: assistant, money: false })
  const fold = await open()
  await waitForSlow(() => expect(fold).toHaveTextContent('1 заказ'))
  expect(within(fold).queryByRole('button', { name: /Заплатить/ })).toBeNull()
  await userEvent.click(within(fold).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(await within(dialog).findByRole('button', { name: 'Коронка циркониевая' })).toBeInTheDocument()
  expect(within(dialog).queryByLabelText('Цена, сом')).toBeNull()
  expect(document.body).not.toHaveTextContent(/\d\sсом/)
  view.unmount()
  backend({ orders: [] })
  section({ money: false, canOrder: false })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Лаборатория' })).toBeNull()
  expect(asked).toEqual([])
})

test('раздел «Лаборатория»: работа без лаборатории в списке, отбор «Не указана», долги и расходы без заказа', async () => {
  window.location.hash = '/lab'
  const calls = backend({ orders: [{ ...crown, priceSom: 4500 }] })
  const asked: string[] = []
  server.use(
    http.get('*/api/lab-orders', ({ request }) => {
      const url = new URL(request.url)
      asked.push(url.search)
      return HttpResponse.json(url.searchParams.get('fitted') === 'true' ? [] : [{ ...crown, priceSom: 4500 }])
    }),
    http.get('*/api/lab-orders/debts', () => HttpResponse.json({ totalSom: 4500, labs: [{ som: 4500, orders: 1 }], comingSom: 1200 } satisfies Schemas['LabControllerDebts'])),
    http.get('*/api/lab-orders/expenses', () => HttpResponse.json([spent(7, { patient: 'Нурлан Тестов', patientId: 11 })])),
  )
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  const card = within(group).getByRole('button', { name: 'Открыть заказ: Коронка 36' }).closest('li')!
  expect(card).toHaveTextContent('П-0009 · лаборатория не указана · срок 14 нояб')
  expect(within(card).queryByRole('button', { name: /WhatsApp|Ссылка/ })).toBeNull()
  expect(within(card).getByRole('button', { name: 'Указать лабораторию: Коронка 36' })).toBeInTheDocument()
  expect(await screen.findByText(/Должны лабораториям/)).toHaveTextContent('Должны лабораториям: 4 500 сом · ещё 1 200 сом за работы, которые у техника')
  await choose(screen.getByRole('combobox', { name: 'Лаборатория' }), 'Не указана')
  await waitForSlow(() => expect(asked.some((q) => q.includes('noLab=true') && !q.includes('labId'))).toBe(true))

  const loose = await screen.findByRole('region', { name: 'Расходы на техника без заказа' })
  await userEvent.click(within(loose).getByRole('button', { name: /^Расходы на техника без заказа/ }))
  expect(loose).toHaveTextContent('2 700 сом Зуботехническая лабораторияНурлан Тестов · 10 нояб · «24 зуба м.к»')
  await userEvent.click(within(loose).getByRole('button', { name: /^Сделать заказом/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(dialog).toHaveTextContent('Пациент: Нурлан Тестов')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toMatchObject({ patientId: 11, expenseId: 7, kind: 'CROWN', teeth: '24' })
})

test('«Не на техника»: строка уходит, расход остаётся; ошиблись — «Вернуть»', async () => {
  window.location.hash = '/lab'
  backend({ orders: [] })
  let not = false
  const sent: unknown[] = []
  server.use(
    http.get('*/api/lab-orders/expenses', () => HttpResponse.json(not ? [] : [spent(7, { patient: 'Нурлан Тестов', patientId: 11 })])),
    http.put('*/api/lab-orders/expenses/7/not-technician', async ({ request }) => {
      const body = (await request.json()) as Schemas['LabControllerNotTechnician']
      sent.push(body)
      not = body.not
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp()
  const title = { name: 'Расходы на техника без заказа' }
  const loose = await screen.findByRole('region', title)
  await userEvent.click(within(loose).getByRole('button', { name: /^Расходы на техника без заказа/ }))
  await userEvent.click(within(loose).getByRole('button', { name: /^Не на техника/ }))
  await waitForSlow(() => expect(screen.queryByRole('region', title)).toBeNull())
  const back = screen.getByText(/Расход остался в «Расходах»/)
  await userEvent.click(within(back).getByRole('button', { name: 'Вернуть' }))
  expect(await screen.findByRole('region', title)).toBeInTheDocument()
  expect(screen.queryByText(/Расход остался в «Расходах»/)).toBeNull()
  expect(sent).toEqual([{ not: true }, { not: false }])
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
