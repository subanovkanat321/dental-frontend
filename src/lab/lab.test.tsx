import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { readDeepLink } from '../lib/deepLink'
import { addDays, todayIn } from '../lib/time'
import { appointment, findSubs, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { talkHandlers, talkMessage } from '../test/lab'
import { waitForSlow } from '../test/wait'
import { choose } from '../test/select'
import { LabOrderDialog } from './LabOrderDialog'
import { PatientLab } from './PatientLab'
import { visitWorks } from './fromVisit'
import { groupOrders, labKindOf, orderText, shortName, technicianText, tishInvite } from './text'

type Order = Schemas['LabOrderView']

afterEach(() => {
  window.location.hash = ''
})

// «Сейчас» в тестах — 2026-11-11 12:00 по Бишкеку (test/now.ts). Пациенты, врачи и лаборатории вымышленные
const lab: Schemas['LabView'] = { id: 5, name: 'Дент-Лаб', phone: '996555111222', archived: false, boardLink: false, notified: false }
const base = {
  patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Лаб', labPhone: '996555111222',
  kind: 'CROWN', teeth: '36', work: 'Коронка 36', sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'SENT', reworkCount: 0, unread: 0, overdue: false,
  priceSom: 4500, paid: false, canMoney: true, canDelete: true, createdAt: '2026-11-04T05:00:00Z', number: 7, patientCode: 'П-0007',
  works: [] as Order['works'],
} as const satisfies Partial<Order>
const late: Order = { ...base, id: 1, dueOn: '2026-11-09', overdue: true }
const soon: Order = { ...base, id: 2, kind: 'BRIDGE', teeth: '34, 35, 36', work: 'Мост 34, 35, 36', patientId: 11, patientName: 'Нурлан Тестов' }
const ready: Order = { ...base, id: 3, status: 'READY', work: 'Винир 11', kind: 'VENEER', teeth: '11', fittingAppointmentId: 77, fittingAt: '2026-11-12T04:00:00Z', fittingStatus: 'SCHEDULED' }
const fitted: Order = { ...base, id: 4, status: 'FITTED', work: 'Капа', kind: 'SPLINT', teeth: undefined, paid: true }

function backend(start: Order[]) {
  let orders = [...start]
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/labs', () => HttpResponse.json([lab])),
    http.get('*/api/lab-orders/debts', () => HttpResponse.json({ totalSom: 9000, labs: [{ labId: 5, name: 'Дент-Лаб', som: 9000, orders: 2 }], comingSom: 0 } satisfies Schemas['LabControllerDebts'])),
    http.get('*/api/lab-orders/visits', () => HttpResponse.json([] satisfies Schemas['LabControllerVisit'][])),
    http.get('*/api/lab-orders', ({ request }) => {
      const q = new URL(request.url).searchParams
      const fittedOnly = q.get('fitted')
      return HttpResponse.json(orders.filter((o) => (fittedOnly == null || (o.status === 'FITTED') === (fittedOnly === 'true'))
        && (!q.get('patientId') || o.patientId === Number(q.get('patientId')))
        && (!q.get('doctorId') || o.doctorId === Number(q.get('doctorId')))))
    }),
    http.post('*/api/lab-orders/:id/status', async ({ params, request }) => {
      const body = (await request.json()) as Schemas['LabControllerStatusChange']
      calls.push({ path: `status ${params.id}`, body })
      orders = orders.map((o) => (o.id === Number(params.id) ? { ...o, status: body.status, overdue: false } : o))
      return HttpResponse.json(orders.find((o) => o.id === Number(params.id)))
    }),
    http.post('*/api/lab-orders/:id/pay', async ({ params, request }) => {
      calls.push({ path: `pay ${params.id}`, body: await request.json() })
      orders = orders.map((o) => (o.id === Number(params.id) ? { ...o, paid: true } : o))
      return HttpResponse.json(orders.find((o) => o.id === Number(params.id)))
    }),
    http.post('*/api/lab-orders/:id/link', ({ params }) => {
      calls.push({ path: `link ${params.id}` })
      return HttpResponse.json({ url: 'https://tish.kg/l#fresh', expiresAt: '2027-01-10T00:00:00Z' } satisfies Schemas['LabControllerLabLink'])
    }),
    http.post('*/api/lab-orders', async ({ request }) => {
      const body = (await request.json()) as Schemas['LabOrderDraft']
      calls.push({ path: 'create', body })
      const o: Order = { ...base, id: 50, patientId: body.patientId, teeth: body.teeth, dueOn: body.dueOn ?? base.dueOn, fittingAppointmentId: body.fittingAppointmentId }
      orders = [...orders, o]
      return HttpResponse.json(o, { status: 201 })
    }),
  )
  return calls
}

test('группы, имя технику коротко, вид работы из плана, ссылка бота', () => {
  const groups = groupOrders([ready, late, soon])
  expect(groups.waiting.map((o) => o.id)).toEqual([1, 2])
  expect(groups.ready.map((o) => o.id)).toEqual([3])
  expect(shortName('Бакыт Тестов')).toBe('Бакыт Т.')
  expect(technicianText(ready)).toBe('Здравствуйте! Наряд № 7 (П-0007), винир 11 — готова? Примерка завтра в 10:00.')
  expect(labKindOf('Коронка металлокерамика')).toBe('CROWN')
  expect(labKindOf('Капа для отбеливания')).toBe('SPLINT')
  expect(labKindOf('Лечение каналов')).toBeNull()
  expect(['Снятие коронки', 'Фиксация коронки', 'Хирургическое удлинение коронки зуба', 'Замена винтов протеза на имплантах'].map(labKindOf)).toEqual([null, null, null, null])
  expect(visitWorks(1, [], [], 'Ночная капа от скрежета зубами')).toEqual([{ kind: 'SPLINT', kindNote: 'ночная, от скрежета', teeth: '' }])
  expect(visitWorks(1, [], [], 'Мостовидный протез, посещение')).toEqual([{ kind: 'BRIDGE', teeth: '' }])
  expect(visitWorks(1, [], [], 'Починка протеза')).toEqual([{ kind: 'DENTURE', kindNote: 'починка', teeth: '' }])
  expect(readDeepLink('?screen=lab&order=7')).toEqual({ page: 'lab', labOrderId: 7 })
})

test('раздел «Лаборатория» из меню: «Ждём» с просроченной красным, «Готово», свёрнутое «Установлено», долги; «Пришла»', async () => {
  const calls = backend([late, soon, ready, fitted])
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Разделы' })
  // Свой пункт меню, сразу после «Склада»; число — просроченные работы, красным
  const item = within(nav).getByRole('button', { name: /^Лаборатория/ })
  const order = within(nav).getAllByRole('button').map((b) => b.getAttribute('data-section')).filter(Boolean)
  expect(order.indexOf('lab')).toBe(order.indexOf('stock') + 1)
  await waitForSlow(() => expect(item).toHaveTextContent('1'))
  await userEvent.click(item)
  expect(window.location.hash).toBe('#/lab')
  const waitingGroup = await screen.findByRole('region', { name: 'Ждём' })
  // Карточка наряда: код пациента, лаборатория и срок в шапке, пациент (для клиники), работы строками
  const lateCard = within(waitingGroup).getByRole('button', { name: 'Открыть заказ: Коронка 36' }).closest('li')!
  expect(lateCard).toHaveTextContent('П-0007 · Дент-Лаб · срок 9 нояб')
  expect(lateCard).toHaveTextContent('Бакыт Тестов')
  expect(lateCard).toHaveClass('late')
  expect(within(lateCard).getByRole('button', { name: /Отправить в WhatsApp/ })).toHaveAttribute('data-tone', 'wa')
  expect(within(lateCard).getByRole('button', { name: 'Ссылка лаборатории' })).toBeInTheDocument()
  expect(within(waitingGroup).getByText('просрочено 2 дн.')).toHaveClass('overdue')
  expect(waitingGroup).toHaveTextContent('Мост 34, 35, 36')
  const readyGroup = screen.getByRole('region', { name: 'Готово — ждёт установки' })
  expect(readyGroup).toHaveTextContent('примерка завтра 10:00')
  expect(await screen.findByRole('button', { name: /Установлено пациентам/ })).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('Капа')).toBeNull()
  expect(await screen.findByText(/Должны лабораториям/)).toHaveTextContent('Должны лабораториям: 9 000 сом')

  await userEvent.click(within(waitingGroup).getByRole('button', { name: 'Пришла: Коронка 36' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'status 1', body: { status: 'READY' } }))
  // Примерки нет и будущих приёмов нет — предложить записать на примерку
  const prompt = await screen.findByRole('dialog', { name: 'Работа пришла' })
  expect(prompt).toHaveTextContent('Работа пришла — записать пациента на примерку?')
  await userEvent.click(within(prompt).getByRole('button', { name: 'Не сейчас' }))
  expect(await screen.findByRole('region', { name: 'Готово — ждёт установки' })).toHaveTextContent('Коронка 36')
})

test('выбор врача — как «Чьё расписание»: свой по умолчанию, у врачей сколько работ ждём и готово, «Все врачи» — все', async () => {
  window.location.hash = '/lab'
  backend([late, ready, { ...soon, doctorId: 2, doctorName: 'Дастан Т.' }, fitted])
  renderApp()
  const waitingGroup = await screen.findByRole('region', { name: 'Ждём' })
  expect(waitingGroup).toHaveTextContent('Коронка 36')
  expect(waitingGroup).not.toHaveTextContent('Мост 34, 35, 36')
  const button = screen.getByRole('button', { name: 'Врач: Айгерим Садыкова (я)' })
  await userEvent.click(button)
  const options = within(screen.getByRole('listbox', { name: 'Врач' })).getAllByRole('option')
  await waitForSlow(() => expect(options.map((o) => o.textContent)).toEqual([
    'Айгерим Садыкова (я)ждём 1 · готово 1✓', 'Дастан Т.ждём 1', '👥Все врачиждём 2 · готово 1',
  ]))
  expect(options[0]).toHaveAttribute('aria-selected', 'true')
  await userEvent.click(options[2]!)
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(await screen.findByRole('region', { name: 'Ждём' })).toHaveTextContent('Мост 34, 35, 36')
  expect(screen.getByRole('button', { name: 'Врач: Все врачи' })).toHaveTextContent('Все врачи')
})

test('оплата технику: «⋯ → Оплатить технику…», галочка «Записать в расходы»', async () => {
  window.location.hash = '/lab'
  const calls = backend([ready])
  renderApp()
  const group = await screen.findByRole('region', { name: 'Готово — ждёт установки' })
  await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Винир 11' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Оплатить технику…' }))
  const dialog = await screen.findByRole('dialog', { name: 'Оплатить технику' })
  expect(dialog).toHaveTextContent('4 500 сом')
  expect(within(dialog).getByRole('checkbox', { name: /Записать в «Расходы»/ })).toBeChecked()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Оплачено' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toContainEqual({ path: 'pay 3', body: { expense: true } })
  expect(await within(group).findByText(/оплачено/)).toBeInTheDocument()
})

test('оплата технику: расход уже записан без работы — предложить связать с ним; та же сумма — он и выбран, второго не будет', async () => {
  window.location.hash = '/lab'
  const calls = backend([ready])
  const expenses = [
    { id: 8, spentOn: '2026-11-02', amountSom: 4500, category: 'Доставка', fromCash: false, repeatMonthly: false },
    { id: 9, spentOn: '2026-11-03', amountSom: 10000, category: 'Техник', comment: 'за месяц', fromCash: false, repeatMonthly: false },
  ] satisfies Schemas['ExpensesExpense'][]
  server.use(http.get('*/api/patients/:id/expenses', () => HttpResponse.json(expenses)))
  renderApp()
  const open = async () => {
    const group = await screen.findByRole('region', { name: 'Готово — ждёт установки' })
    await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Винир 11' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Оплатить технику…' }))
    return screen.findByRole('dialog', { name: 'Оплатить технику' })
  }
  // Сумма другая — по умолчанию новый расход; «Доставка» — не про техника, её здесь нет
  const first = await open()
  const ways = await within(first).findByRole('group', { name: 'Расход' })
  expect(within(ways).getAllByRole('radio').map((r) => r.closest('label')!.textContent!.replaceAll('\u00a0', ' '))).toEqual([
    'Уже записан: 10 000 сом, 3 нояб · «за месяц»', 'Записать новый — статья «Зуботехническая лаборатория», врач Айгерим Садыкова', 'Не записывать в «Расходы»',
  ])
  expect(within(ways).getByRole('radio', { name: /^Записать новый/ })).toBeChecked()
  expect(first).toHaveTextContent('4 500 сом')
  await userEvent.click(within(ways).getByRole('radio', { name: /^Уже записан/ }))
  // Цена работы станет суммой расхода
  expect(first).toHaveTextContent('Винир 11, Бакыт Тестов: 10 000 сом')
  await userEvent.click(within(first).getByRole('button', { name: 'Отмена' }))

  expenses.push({ id: 10, spentOn: '2026-11-04', amountSom: 4500, category: 'Зуботехническая лаборатория', comment: '11 зуб', fromCash: false, repeatMonthly: false })
  cleanup()
  renderApp()
  const again = await open()
  expect(await within(again).findByRole('radio', { name: /^Уже записан: 4\s500\sсом, 4 нояб/ })).toBeChecked()
  await userEvent.click(within(again).getByRole('button', { name: 'Оплачено' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'pay 3', body: { expenseId: 10 } }])
})

test('отменить оплату: у работы есть расход — удалить и его или оставить', async () => {
  window.location.hash = '/lab'
  backend([{ ...ready, paid: true, expenseId: 31 }])
  const urls: string[] = []
  server.use(http.delete('*/api/lab-orders/:id/pay', ({ request }) => {
    urls.push(new URL(request.url).search)
    return HttpResponse.json({ ...ready, paid: false })
  }))
  renderApp()
  const unpay = async (button: string) => {
    const group = await screen.findByRole('region', { name: 'Готово — ждёт установки' })
    await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Винир 11' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Отменить оплату' }))
    const dialog = await screen.findByRole('dialog', { name: 'Отменить оплату' })
    expect(dialog).toHaveTextContent('снова не оплачена. Что сделать с расходом 4 500 сом?')
    await userEvent.click(within(dialog).getByRole('button', { name: button }))
    await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  await unpay('Расход оставить')
  await unpay('Удалить и расход')
  expect(urls).toEqual(['?keepExpense=true', '?keepExpense=false'])
})

test('карточка приёма: «⋯ → Заказ в лабораторию» ещё до прихода, строки «Лаборатория» нет — пациент, врач и примерка (этот приём впереди) уже выбраны', async () => {
  const visit = appointment(10, 1, '15:00', 'Бакыт Тестов')
  const calls = backend([])
  server.use(
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])),
    http.get('*/api/lab-orders/visits', () => HttpResponse.json([{ appointmentId: 10, startAt: visit.startAt, doctorId: 1, doctorName: 'Айгерим Садыкова' }])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт Тестов/ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  expect(within(panel).queryByRole('region', { name: 'Лаборатория' })).toBeNull()
  await userEvent.click(await within(panel).findByRole('button', { name: /^Ещё/ }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Заказ в лабораторию/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(dialog).toHaveTextContent('Пациент: Бакыт Тестов')
  // Приём сегодня: работу только отдают — примеркой он сам не ставится
  expect(dialog).not.toHaveTextContent('Примерка — на этом приёме')
  await userEvent.type(within(dialog).getByLabelText('Зубы'), '36')
  // Врач никому ещё не отдавал — лабораторию сами не подставляем: наряд ушёл бы не туда
  const labs = within(dialog).getByRole('combobox', { name: 'Лаборатория' })
  expect(labs).toHaveTextContent('Лаборатория не указана')
  await choose(labs, 'Дент-Лаб')
  // «Сохранить» — наряд сохранён, форма закрылась (отправить — «Сохранить и отправить»)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  // Цену не шлём, если не вписали (и об оплате не спрашиваем); срок — неделя от сегодня; количество — по зубам
  expect(calls).toContainEqual({ path: 'create', body: {
    patientId: 10, doctorId: 1, labId: 5, kind: 'CROWN', teeth: '36', quantity: 1, sentOn: todayIn(), dueOn: addDays(todayIn(), 7),
    status: 'SENT', more: [], appointmentId: 10,
  } })
})

test('карточка приёма на другой день: заказ из неё — примерка на этом приёме', async () => {
  const visit = appointment(10, 1, '15:00', 'Бакыт Тестов')
  const tomorrow = { ...visit, startAt: visit.startAt.replace(/^[\d-]+/, addDays(todayIn(), 1)), endAt: visit.endAt.replace(/^[\d-]+/, addDays(todayIn(), 1)) }
  backend([])
  server.use(
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [tomorrow] : [])),
    http.get('*/api/lab-orders/visits', () => HttpResponse.json([{ appointmentId: 10, startAt: tomorrow.startAt, doctorId: 1, doctorName: 'Айгерим Садыкова' }])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт Тестов/ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await userEvent.click(await within(panel).findByRole('button', { name: /^Ещё/ }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Заказ в лабораторию/ }))
  expect(await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })).toHaveTextContent('Примерка — на этом приёме, завтра 15:00')
})

test('карточка приёма: приём уже отметили состоявшимся до его времени — он не примерка (сервер ответил бы 422)', async () => {
  const visit = appointment(10, 1, '15:00', 'Бакыт Тестов', { status: 'DONE' })
  const calls = backend([])
  server.use(
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])),
    http.get('*/api/lab-orders/visits', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт Тестов/ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await userEvent.click(await within(panel).findByRole('button', { name: /^Лаборатория/ }))
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  const short = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  expect(short).not.toHaveTextContent('Примерка — на этом приёме')
  // «Ещё» — тот же заказ целиком; лабораторию и он сам не выбирает
  await userEvent.click(within(short).getByRole('button', { name: /^Ещё: цвет/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  // Будущих записей нет — не список из одного варианта, а подсказка, как назначить примерку
  expect(await within(dialog).findByText(/У пациента нет будущих записей/)).toBeInTheDocument()
  expect(within(dialog).queryByRole('combobox', { name: /Примерка/ })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toContainEqual({ path: 'create', body: {
    patientId: 10, doctorId: 1, kind: 'CROWN', quantity: 1, sentOn: todayIn(), dueOn: addDays(todayIn(), 7), status: 'SENT', more: [], appointmentId: 10,
  } })
})

test('карточка приёма: на примерку работа ещё не пришла — предупреждение и WhatsApp технику с кодом наряда, без имени пациента', async () => {
  const visit = appointment(10, 1, '15:00', 'Бакыт Тестов')
  const calls = backend([{ ...base, id: 9, patientId: 10, fittingAppointmentId: 10, fittingAt: visit.startAt, fittingStatus: 'SCHEDULED' }])
  server.use(http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт Тестов/ }))
  const block = await screen.findByRole('region', { name: 'Лаборатория на этот приём' })
  expect(block).toHaveTextContent('🦷 Коронка 36 — Отправлено')
  expect(within(block).getByRole('alert')).toHaveTextContent('Работа ещё не пришла из «Дент-Лаб». Позвоните технику.')
  const wa = within(block).getByRole('link', { name: '💬 WhatsApp технику' })
  expect(decodeURIComponent(wa.getAttribute('href')!)).toContain('Наряд № 7 (П-0007), коронка 36 — готова? Примерка сегодня в 15:00.')
  expect(decodeURIComponent(wa.getAttribute('href')!)).not.toContain('Бакыт')
  await userEvent.click(within(block).getByRole('button', { name: 'Пришла' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'status 9', body: { status: 'READY' } }))
  // Пришла — предупреждения нет; что с работой, видно в строке «Лаборатория» и без раскрытия
  await waitForSlow(() => expect(screen.queryByRole('region', { name: 'Лаборатория на этот приём' })).toBeNull())
  expect(screen.getByRole('region', { name: 'Лаборатория' })).toHaveTextContent('Коронка 36 — пришла')
})

test('работ нет — только «Работ в лаборатории нет», без пустой строки «Установлено»', async () => {
  window.location.hash = '/lab'
  backend([])
  renderApp()
  expect(await screen.findByText('Работ в лаборатории нет')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Установлено/ })).toBeNull()
})

test('«Лаборатории»: новая — как у поставщика: «Телефон / WhatsApp», WhatsApp на другом номере по ссылке, заметка', async () => {
  window.location.hash = '/lab'
  backend([])
  const saved: unknown[] = []
  server.use(
    http.post('*/api/labs', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json({ id: 6, name: 'Лаб-Тест', phone: '996700000002', whatsapp: '996700000003', archived: false, boardLink: false, notified: false } satisfies Schemas['LabView'], { status: 201 })
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Лаборатории' }))
  const dialog = await screen.findByRole('dialog', { name: 'Лаборатории' })
  expect(await within(dialog).findByText('+996 555 111 222')).toBeInTheDocument()
  // Подсказка вверху — всегда, как у поставщиков
  expect(within(dialog).getByText('Зуботехнические лаборатории: номер — для заказа технику в WhatsApp и звонка.')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: '＋ Лаборатория' }))
  // Закрыть — ✕ в шапке листа (вместо «Готово»)
  expect(within(dialog).getByRole('button', { name: 'Закрыть' })).toHaveClass('x-btn')
  const form = within(dialog).getByRole('group', { name: 'Новая лаборатория' })
  await userEvent.type(within(form).getByLabelText('Название'), 'Лаб-Тест')
  // Как у поставщика: по умолчанию одно поле, второе — по ссылке
  expect(within(form).queryByLabelText('WhatsApp')).toBeNull()
  await userEvent.type(within(form).getByLabelText('Телефон / WhatsApp'), '700 000 002')
  await userEvent.click(within(form).getByRole('button', { name: '＋ WhatsApp на другом номере' }))
  expect(within(form).queryByRole('button', { name: '＋ WhatsApp на другом номере' })).toBeNull()
  await userEvent.type(within(form).getByLabelText('WhatsApp'), '0700 000 003')
  await userEvent.type(within(form).getByLabelText(/Заметка/), 'Техник Азамат')
  expect(within(form).getAllByRole('button').map((b) => b.textContent)).toEqual(['Отмена', 'Добавить лабораторию'])
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить лабораторию' }))
  await waitForSlow(() => expect(saved).toEqual([{ name: 'Лаб-Тест', phone: '+996700000002', whatsapp: '0700000003', note: 'Техник Азамат' }]))
  expect(within(dialog).queryByRole('button', { name: 'Готово' })).toBeNull()
})

test('«Лаборатории»: «Изменить» — номер в поле без +996, Enter в поле сохраняет', async () => {
  window.location.hash = '/lab'
  backend([])
  const saved: unknown[] = []
  server.use(http.put('*/api/labs/5', async ({ request }) => {
    saved.push(await request.json())
    return HttpResponse.json(lab)
  }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Лаборатории' }))
  const dialog = await screen.findByRole('dialog', { name: 'Лаборатории' })
  await userEvent.click(await within(dialog).findByRole('button', { name: 'Изменить' }))
  const form = within(dialog).getByRole('group', { name: 'Лаборатория Дент-Лаб' })
  expect(within(form).getByLabelText('Телефон / WhatsApp')).toHaveValue('555 111 222')
  // WhatsApp на том же номере — второго поля нет
  expect(within(form).queryByLabelText('WhatsApp')).toBeNull()
  await userEvent.type(within(form).getByLabelText('Название'), '-2{Enter}')
  await waitForSlow(() => expect(saved).toEqual([{ name: 'Дент-Лаб-2', phone: '+996555111222' }]))
})

test('«Лаборатории»: WhatsApp на другом номере и заметка — в списке, как у поставщика, и в форме при «Изменить»', async () => {
  window.location.hash = '/lab'
  backend([])
  server.use(http.get('*/api/labs', () => HttpResponse.json([{ ...lab, whatsapp: '996700000003', note: 'техник Азамат' }] satisfies Schemas['LabView'][])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Лаборатории' }))
  const dialog = await screen.findByRole('dialog', { name: 'Лаборатории' })
  await waitForSlow(() => expect(dialog).toHaveTextContent('+996 555 111 222 · WhatsApp +996 700 000 003 · техник Азамат'))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Изменить' }))
  const form = within(dialog).getByRole('group', { name: 'Лаборатория Дент-Лаб' })
  expect(within(form).getByLabelText('WhatsApp')).toHaveValue('700 000 003')
  expect(within(form).getByLabelText(/Заметка/)).toHaveValue('техник Азамат')
  expect(within(form).queryByRole('button', { name: '＋ WhatsApp на другом номере' })).toBeNull()
})

test('карточка приёма: заказы пациента с других приёмов — по нажатию в «Лаборатории»; нажали на работу — открылся её заказ', async () => {
  const visit = appointment(10, 1, '15:00', 'Бакыт Тестов', { status: 'DONE' })
  backend([{ ...base, id: 9, patientId: 10, fittingAppointmentId: 99, fittingAt: '2026-11-20T04:00:00Z', fittingStatus: 'SCHEDULED' }])
  server.use(http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт Тестов/ }))
  const block = await screen.findByRole('region', { name: 'Лаборатория' })
  await waitForSlow(() => expect(block).toHaveTextContent('другие заказы: Коронка 36 — у техника, срок 14 нояб'))
  // Примерка у неё на другом приёме — тревоги нет
  expect(screen.queryByRole('region', { name: 'Лаборатория на этот приём' })).toBeNull()
  await userEvent.click(within(block).getByRole('button', { name: /^Лаборатория/ }))
  await userEvent.click(within(block).getByRole('button', { name: 'Другие заказы пациента: 1' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Открыть заказ: Коронка 36' }))
  expect(await screen.findByRole('dialog', { name: 'Заказ: Коронка 36' })).toBeInTheDocument()
})

function renderDialog(ui: React.ReactElement) {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const patientCard = (upcoming: Schemas['AppointmentView'][], past: Schemas['AppointmentView'][]) => ({
  patient: { id: 10, fullName: 'Бакыт Тестов' }, done: past.length, noShow: 0, cancelled: 0, upcoming, past, paidSom: 0,
}) as unknown as Schemas['PatientCard']

test('новый заказ: лаборатория не добавлена — «Создать заказ» сохраняет её сама; врач — из ближайшего приёма пациента', async () => {
  const calls = backend([])
  server.use(
    http.get('*/api/labs', () => HttpResponse.json([] satisfies Schemas['LabView'][])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json(patientCard(
      [appointment(21, 2, '15:00', 'Бакыт Тестов', { startAt: '2026-11-20T09:00:00Z' })],
      [appointment(20, 1, '10:00', 'Бакыт Тестов', { status: 'DONE', startAt: '2026-11-01T04:00:00Z' })],
    ))),
    http.post('*/api/labs', async ({ request }) => {
      calls.push({ path: 'lab', body: await request.json() })
      return HttpResponse.json({ id: 7, name: 'Лаб-Тест', archived: false, boardLink: false, notified: false } satisfies Schemas['LabView'], { status: 201 })
    }),
  )
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  // Ближайший приём — у Дастана: он и подставлен, хотя «я» — Айгерим
  await waitForSlow(() => expect(within(dialog).getByLabelText('Врач')).toHaveTextContent('Дастан Т.'))
  // Две заметки — разные подписи
  expect(within(dialog).getByLabelText(/Заметка о лаборатории/)).toBeInTheDocument()
  expect(within(dialog).getByLabelText(/Заметка к заказу/)).toBeInTheDocument()
  // Без лаборатории сохранить можно, отправить — некому
  expect(within(dialog).getByRole('button', { name: 'Сохранить' })).toBeEnabled()
  expect(within(dialog).queryByRole('button', { name: 'Сохранить и отправить' })).toBeNull()
  expect(dialog).toHaveTextContent('Лаборатория не указана — отправить наряд можно будет, когда её выберете')
  await userEvent.type(within(dialog).getByLabelText('Название'), 'Лаб-Тест')
  expect(within(dialog).getByRole('button', { name: 'Сохранить и отправить' })).toBeEnabled()
  await userEvent.type(within(dialog).getByLabelText('Зубы'), '36')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls.map((c) => c.path)).toEqual(['lab', 'create']))
  expect(calls[0]!.body).toEqual({ name: 'Лаб-Тест' })
  expect(calls[1]!.body).toMatchObject({ patientId: 10, doctorId: 2, labId: 7, teeth: '36' })
})

test('новый заказ: будущих приёмов нет — врач последнего приёма', async () => {
  backend([])
  server.use(http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json(patientCard([],
    [appointment(20, 2, '10:00', 'Бакыт Тестов', { status: 'DONE', startAt: '2026-11-01T04:00:00Z' })]))))
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await waitForSlow(() => expect(within(dialog).getByLabelText('Врач')).toHaveTextContent('Дастан Т.'))
})

test('оплата технику без цены: пункт есть, окно сначала спрашивает цену — она уходит вместе с оплатой и станет ценой', async () => {
  window.location.hash = '/lab'
  const calls = backend([{ ...ready, priceSom: undefined }])
  renderApp()
  const group = await screen.findByRole('region', { name: 'Готово — ждёт установки' })
  await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Винир 11' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Оплатить технику…' }))
  const dialog = await screen.findByRole('dialog', { name: 'Оплатить технику' })
  expect(within(dialog).getByRole('button', { name: 'Оплачено' })).toBeDisabled()
  await userEvent.type(within(dialog).getByLabelText('Цена, сом'), '3000')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Оплачено' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toEqual([{ path: 'pay 3', body: { expense: true, priceSom: 3000 } }])
})

test('старый адрес «Склад → Лаборатория» открывает раздел «Лаборатория»; в «Складе» её больше нет', async () => {
  window.location.hash = '/stock/lab'
  backend([late])
  renderApp()
  expect(await screen.findByRole('region', { name: 'Ждём' })).toHaveTextContent('Коронка 36')
  expect(window.location.hash).toBe('#/lab')
  window.location.hash = '/stock'
  const stock = await findSubs('Склад')
  expect(stock.query('Лаборатория')).toBeNull()
})

test('заказ-наряд технику: клиника, врач, пациент — только код наряда, работа, зубы, цвет, срок, примерка, номер и ссылка', () => {
  const text = orderText({ ...ready, shade: 'A2', kindNote: 'цирконий', labNote: 'Прикус в воске' }, 'Улыбка', new Date(), 'https://tish.kg/l#abc')
  expect(text).toBe([
    'Здравствуйте! Заказ-наряд № 7', 'Клиника: Улыбка', 'Врач: Айгерим Садыкова', 'Пациент: П-0007', 'Работа: Винир',
    'Зубы (FDI): 11', 'Цвет (VITA): A2', 'Уточнение: цирконий', 'Срок готовности: 14 нояб', 'Примерка: завтра 10:00',
    'Комментарий: Прикус в воске', '', 'Наряд № 7 — посмотреть и отметить: https://tish.kg/l#abc',
  ].join('\n'))
  // Ни имени, ни фамилии пациента — даже «Имя Ф.»
  expect(text).not.toContain('Бакыт')
  expect(text).not.toContain('Тестов')
  // Пол и возраст — только если клиника вписала
  expect(orderText({ ...ready, patientHint: 'Ж, 40–50' }, 'Улыбка')).toContain('Пациент: П-0007 (Ж, 40–50)')
  expect(text).not.toMatch(/996|\+?\d{9,}/)
  // «Другое» — что именно вместо вида; без примерки и цвета — без этих строк
  expect(orderText({ ...late, kind: 'OTHER', kindNote: 'Временная коронка' }, undefined)).toBe([
    'Здравствуйте! Заказ-наряд № 7', 'Врач: Айгерим Садыкова', 'Пациент: П-0007', 'Работа: Временная коронка', 'Зубы (FDI): 36',
    'Срок готовности: 9 нояб',
  ].join('\n'))
})

test('лаборатории ещё нет в Tish — в конце письма два слова о кабинете и регистрация; уже там — только «посмотреть и отметить»', () => {
  const invite = tishInvite({ ...lab, whatsapp: '996700000003' })
  expect(invite).toBe([
    'Tish — бесплатный кабинет для лаборатории: все заказы, сроки, техники и оплаты в одном месте.',
    `Зарегистрируйтесь по номеру +996 700 000 003 — наши заказы уже там: ${window.location.origin}/l?new=1`,
  ].join('\n'))
  const link = 'https://tish.kg/l#abc'
  expect(orderText(ready, 'Улыбка', new Date(), link, invite).endsWith(`посмотреть и отметить: ${link}\n\n${invite}`)).toBe(true)
  expect(tishInvite({ ...lab, inTish: true })).toBe('')
  // Номера нет — по какому регистрироваться, не знаем; лабораторию не выбрали — тоже
  expect(tishInvite({ inTish: undefined })).toMatch(/\nРегистрация: .+\/l\?new=1$/)
  expect(tishInvite(undefined)).toContain('бесплатный кабинет')
})

test('письмо из списка: лаборатория уже в Tish — без приглашения и подсказки о нём', async () => {
  window.location.hash = '/lab'
  backend([late])
  server.use(http.get('*/api/labs', () => HttpResponse.json([{ ...lab, inTish: true }] satisfies Schemas['LabView'][])))
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  await userEvent.click(within(group).getByRole('button', { name: /Отправить в WhatsApp/ }))
  const text = await within(await screen.findByRole('dialog', { name: 'Технику: Коронка 36' })).findByLabelText('Текст заказа технику')
  await new Promise((r) => setTimeout(r, 50))
  expect(text.textContent!.endsWith('посмотреть и отметить: https://tish.kg/l#fresh')).toBe(true)
  expect(screen.queryByText(/ещё нет в Tish/)).toBeNull()
})

test('«Сохранить и отправить» — сразу WhatsApp техника с заказ-нарядом, окно «Заказ создан» с той же кнопкой; цвет VITA кнопкой', async () => {
  const calls = backend([])
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
  server.use(http.post('*/api/lab-orders', async ({ request }) => {
    const body = (await request.json()) as Schemas['LabOrderDraft']
    calls.push({ path: 'create', body })
    return HttpResponse.json({ ...base, id: 51, number: 12, patientCode: 'П-0012', teeth: body.teeth, shade: body.shade,
      linkUrl: 'https://tish.kg/l#secret' } satisfies Order, { status: 201 })
  }))
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await userEvent.type(within(dialog).getByLabelText('Зубы'), '36')
  await userEvent.click(within(dialog).getByRole('button', { name: 'A2' }))
  expect(within(dialog).getByLabelText('Цвет (шкала VITA)')).toHaveValue('A2')
  await waitForSlow(() => expect(within(dialog).getByRole('button', { name: 'Сохранить и отправить' })).toBeEnabled())
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить и отправить' }))
  const done = await screen.findByRole('dialog', { name: 'Заказ создан' })
  // WhatsApp техника открыт сразу — тем же текстом
  expect(opened).toHaveBeenCalledTimes(1)
  const sent = decodeURIComponent(String(opened.mock.calls[0]![0]))
  expect(sent).toContain('Наряд № 12 — посмотреть и отметить: https://tish.kg/l#secret')
  // Этой лаборатории в Tish нет — приглашение и в самом письме, и на виду в окне
  expect(sent).toContain('Зарегистрируйтесь по номеру +996 555 111 222 — наши заказы уже там')
  expect(await within(done).findByText(/ещё нет в Tish/)).toBeInTheDocument()
  expect(within(done).getByLabelText('Текст заказа технику')).toHaveTextContent('/l?new=1')
  opened.mockRestore()
  expect(calls.find((c) => c.path === 'create')!.body).toMatchObject({ teeth: '36', shade: 'A2' })
  const wa = within(done).getByRole('link', { name: 'Отправить технику в WhatsApp' })
  const href = decodeURIComponent(wa.getAttribute('href')!)
  expect(href).toContain('996555111222')
  expect(href).toContain('Заказ-наряд № 12')
  expect(href).toContain('Пациент: П-0012')
  expect(href).toContain('Наряд № 12 — посмотреть и отметить: https://tish.kg/l#secret')
  expect(href).not.toContain('Бакыт')
  expect(href).toContain('Цвет (VITA): A2')
  expect(href).not.toContain('Тестов')
  expect(within(done).getByLabelText('Текст заказа технику')).toHaveTextContent('Зубы (FDI): 36')
})

test('у лаборатории нет номера — вместо WhatsApp «Скопировать текст»; из «⋯» строки — тот же заказ-наряд', async () => {
  window.location.hash = '/lab'
  backend([{ ...late, labPhone: undefined }])
  const writeText = vi.fn(() => Promise.resolve())
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  await userEvent.click(within(group).getByRole('button', { name: /Отправить в WhatsApp/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Технику: Коронка 36' })
  expect(within(dialog).queryByRole('link', { name: /WhatsApp/ })).toBeNull()
  expect(await within(dialog).findByText(/нет номера WhatsApp/)).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Скопировать текст' }))
  await waitForSlow(() => expect(writeText).toHaveBeenCalled())
  // Из «⋯» — новая ссылка (прежняя перестаёт открываться) уже в тексте
  expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain('Наряд № 7 — посмотреть и отметить: https://tish.kg/l#fresh')
  expect(dialog).toHaveTextContent('прежняя больше не открывается')
  expect(await within(dialog).findByRole('button', { name: 'Скопировано' })).toBeInTheDocument()
})

test('«Пришла»: у пациента есть будущий приём — «Сделать примеркой приём …» привязывает его к заказу', async () => {
  window.location.hash = '/lab'
  const calls = backend([late])
  server.use(
    http.get('*/api/lab-orders/visits', () => HttpResponse.json([{ appointmentId: 88, startAt: '2026-11-20T09:00:00Z', doctorId: 1, doctorName: 'Айгерим Садыкова' }])),
    http.put('*/api/lab-orders/:id', async ({ params, request }) => {
      const body = (await request.json()) as Schemas['LabOrderDraft']
      calls.push({ path: `put ${params.id}`, body })
      return HttpResponse.json({ ...late, status: 'READY', fittingAppointmentId: body.fittingAppointmentId } satisfies Order)
    }),
  )
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  await userEvent.click(within(group).getByRole('button', { name: 'Пришла: Коронка 36' }))
  const prompt = await screen.findByRole('dialog', { name: 'Работа пришла' })
  await userEvent.click(await within(prompt).findByRole('button', { name: 'Сделать примеркой приём 20 нояб, 15:00' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls.find((c) => c.path === 'put 1')!.body).toMatchObject({ patientId: 10, kind: 'CROWN', teeth: '36', fittingAppointmentId: 88 })
})

test('«Пришла»: приёмов нет — «Записать на примерку» открывает новую запись с пациентом и врачом', async () => {
  window.location.hash = '/lab'
  backend([late])
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  await userEvent.click(within(group).getByRole('button', { name: 'Пришла: Коронка 36' }))
  const prompt = await screen.findByRole('dialog', { name: 'Работа пришла' })
  await userEvent.click(await within(prompt).findByRole('button', { name: 'Записать на примерку' }))
  await waitForSlow(() => expect(window.location.hash).toBe('#/schedule'))
})

test('примерка уже впереди — после «Пришла» окна нет', async () => {
  window.location.hash = '/lab'
  const calls = backend([{ ...late, fittingAppointmentId: 77, fittingAt: '2026-11-12T04:00:00Z', fittingStatus: 'SCHEDULED' }])
  renderApp()
  const group = await screen.findByRole('region', { name: 'Ждём' })
  await userEvent.click(within(group).getByRole('button', { name: 'Пришла: Коронка 36' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'status 1', body: { status: 'READY' } }))
  expect(await screen.findByRole('region', { name: 'Готово — ждёт установки' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Работа пришла' })).toBeNull()
})

test('карточка пациента: у блока «Лаборатория» — «＋ Заказ в лабораторию» с этим пациентом', async () => {
  backend([late])
  renderDialog(<PatientLab me={me} patient={{ id: 10, fullName: 'Бакыт Тестов' }} canOrder />)
  const block = await screen.findByRole('region', { name: 'Лаборатория пациента' })
  await within(block).findByText('Коронка 36')
  await userEvent.click(within(block).getByRole('button', { name: '＋ Заказ в лабораторию' }))
  expect(await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })).toHaveTextContent('Пациент: Бакыт Тестов')
})

test('карточка наряда: отметки лаборатории и «Записать расход» — сумма подставлена, её можно поправить, уходит с оплатой', async () => {
  const calls = backend([])
  const marked: Order = { ...late, labStatus: 'DONE', labDueOn: '2026-11-13', labPriceSom: 4300,
    labAt: '2026-11-11T05:20:00Z', linkExpiresAt: '2027-01-10T00:00:00Z' }
  renderDialog(<LabOrderDialog me={me} order={marked} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ: Коронка 36' })
  const marks = within(dialog).getByRole('region', { name: 'От лаборатории' })
  expect(marks).toHaveTextContent('Наряд № 7 · П-0007')
  expect(marks).toHaveTextContent('Лаборатория: Готово · готово к 13 нояб · 4 300 сом')
  await userEvent.click(within(marks).getByRole('button', { name: /^Записать расход/ }))
  const pay = await screen.findByRole('dialog', { name: 'Записать расход' })
  const sum = within(pay).getByLabelText('Сумма за работу, сом')
  expect(sum).toHaveValue('4300')
  expect(pay).toHaveTextContent('в заказе было 4 500 сом')
  await userEvent.clear(sum)
  await userEvent.type(sum, '4200')
  await userEvent.click(within(pay).getByRole('button', { name: 'Записать' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'pay 1', body: { expense: true, priceSom: 4200 } }))
  // Заказ не пересохранялся: «Записать» не всплыло в форму наряда
  expect(calls.find((c) => c.path === 'create')).toBeUndefined()
})

test('карточка наряда: лаборатория написала — переписка открыта сразу; отвечаем здесь же, заказ при этом не сохраняется', async () => {
  const calls = backend([])
  const state = { talk: { messages: [talkMessage(1, 'Цвет точно A2?')], told: false }, sent: [] as { what: string; body: unknown }[] }
  server.use(...talkHandlers('*/api/lab-orders/:id/messages', state))
  renderDialog(<LabOrderDialog me={me} order={{ ...late, unread: 1 }} onClose={() => {}} />)
  const talk = within(await screen.findByRole('region', { name: 'Переписка с лабораторией' }))
  expect(await talk.findByText('Цвет точно A2?')).toBeInTheDocument()
  await userEvent.type(talk.getByLabelText('Сообщение'), 'Да, A2')
  await userEvent.click(talk.getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(state.sent).toEqual([{ what: 'POST /api/lab-orders/1/messages', body: { text: 'Да, A2' } }]))
  // У лаборатории бот не подключён
  expect(await talk.findByRole('link', { name: 'Сообщить в WhatsApp' })).toHaveAttribute('href', expect.stringContaining('996555111222'))
  expect(calls.filter((c) => c.path !== 'pay 1')).toEqual([])
})

test('новый наряд: комментарий для лаборатории, пол/возраст и телефон врача уходят в заказ; по умолчанию о пациенте — ничего', async () => {
  const calls = backend([])
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await userEvent.type(within(dialog).getByLabelText('Зубы'), '36')
  // Комментарий для лаборатории свёрнут, пока пуст
  expect(within(dialog).queryByLabelText(/Пол, возраст/)).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: /Комментарий для лаборатории/ }))
  expect(within(dialog).getByLabelText(/Пол, возраст/)).toHaveValue('')
  await userEvent.type(within(dialog).getByLabelText('Комментарий для лаборатории'), 'Прикус в воске')
  await userEvent.type(within(dialog).getByLabelText(/Пол, возраст/), 'Ж, 40–50')
  await userEvent.type(within(dialog).getByLabelText(/Телефон врача для связи/), '0555 123 456')
  await waitForSlow(() => expect(within(dialog).getByRole('button', { name: 'Сохранить' })).toBeEnabled())
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(calls.find((c) => c.path === 'create')).toBeDefined())
  expect(calls.find((c) => c.path === 'create')!.body).toMatchObject({ labNote: 'Прикус в воске', patientHint: 'Ж, 40–50', contactPhone: '0555123456' })
})

test('«Установлено» → «Добавить в оплату»: услуга под работу и сумма от сервера, выбор материала, строки уходят в приём', async () => {
  window.location.hash = '/lab'
  const readyCrown: Order = { ...ready, id: 3, work: 'Коронка 36, 46', kind: 'CROWN', teeth: '36, 46' }
  const calls = backend([readyCrown])
  server.use(
    http.get('*/api/lab-orders/:id/bill', () => HttpResponse.json({
      appointmentId: 77, appointmentAt: '2026-11-11T04:00:00Z', doctorName: 'Айгерим Садыкова',
      lines: [{ work: 'Коронка 36, 46', qty: 2, teeth: [36, 46], options: [
        { serviceTypeId: 21, name: 'Коронка цирконий', priceSom: 20000 },
        { serviceTypeId: 22, name: 'Коронка металлокерамика', priceSom: 12000 },
      ] }],
    } satisfies Schemas['LabBillingOffer'])),
    http.post('*/api/lab-orders/:id/bill', async ({ params, request }) => {
      calls.push({ path: `bill ${params.id}`, body: await request.json() })
      return HttpResponse.json({ appointmentId: 77, added: 1 } satisfies Schemas['LabBillingBilled'])
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Установлено: Коронка 36, 46' }))
  const prompt = await screen.findByRole('dialog', { name: 'Работа установлена' })
  expect(prompt).toHaveTextContent('Добавить в оплату: Коронка цирконий × 2 — 40 000 сом?')
  await choose(within(prompt).getByLabelText('Услуга: Коронка 36, 46'), 'Коронка металлокерамика — 12 000 сом')
  expect(prompt).toHaveTextContent('Коронка металлокерамика × 2 — 24 000 сом')
  await userEvent.click(within(prompt).getByRole('button', { name: /^Добавить в оплату · 24.000 сом$/ }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls.find((c) => c.path === 'bill 3')!.body).toEqual({ appointmentId: 77, lines: [{ serviceTypeId: 22, qty: 2, teeth: [36, 46] }] })
})

test('«Установлено»: серверу нечего предложить — окна «Добавить в оплату» нет', async () => {
  window.location.hash = '/lab'
  const calls = backend([ready])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Установлено: Винир 11' }))
  await waitForSlow(() => expect(calls.some((c) => c.path === 'status 3')).toBe(true))
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('dialog', { name: 'Работа установлена' })).toBeNull()
})

test('«Лаборатории → Ссылка на наряды»: у лаборатории ссылка уже есть — новую делаем только по кнопке, потом WhatsApp', async () => {
  window.location.hash = '/lab'
  backend([late])
  const asked: string[] = []
  server.use(
    http.get('*/api/labs', () => HttpResponse.json([{ ...lab, boardLink: true, notified: true, inTish: true }])),
    http.post('*/api/labs/:id/link', ({ params }) => {
      asked.push(String(params.id))
      return HttpResponse.json({ url: 'https://tish.kg/l#all.fresh' } satisfies Schemas['LabControllerBoardLink'])
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Лаборатории' }))
  expect(await screen.findByText('Наряды приходят в Telegram')).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: 'Ссылка на наряды' }))
  const sheet = await screen.findByRole('dialog', { name: 'Ссылка на наряды: Дент-Лаб' })
  expect(sheet).toHaveTextContent('прежняя перестанет открываться')
  expect(asked).toEqual([])
  await userEvent.click(within(sheet).getByRole('button', { name: 'Сделать новую ссылку' }))
  expect(await within(sheet).findByLabelText('Ссылка на все наряды')).toHaveValue('https://tish.kg/l#all.fresh')
  const wa = decodeURIComponent(within(sheet).getByRole('link', { name: 'Отправить в WhatsApp' }).getAttribute('href')!)
  expect(wa).toContain('996555111222')
  expect(wa.endsWith('https://tish.kg/l#all.fresh')).toBe(true)
  expect(asked).toEqual(['5'])
})
