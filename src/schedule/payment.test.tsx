import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, expand, me, renderApp, openPay } from '../test/fixtures'
import { addDays, todayIn } from '../lib/time'
import { pickDate } from '../test/date'
import { choose } from '../test/select'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

// Сетка «Все врачи» на компьютере: с 2026-11-25 по умолчанию открывается свой врач — выбор «Все врачи» запомнен
beforeEach(() => { localStorage.setItem('crm.schedule.view.v2', 'all') })

type Appointment = Schemas['AppointmentView']

/** Один приём на сервере; любое действие с оплатой запоминается и возвращает приём с правками. */
function backend(a: Appointment, after: (path: string, body: Record<string, unknown>) => Partial<Appointment>,
  extra: { payments?: Schemas['PaymentQueryEntry'][]; who?: Schemas['BookingViewsMe'] } = {}) {
  let current = a
  const sent: { path: string; body: unknown }[] = []
  const reply = async (path: string, request: Request) => {
    const body = (await request.json()) as Record<string, unknown>
    sent.push({ path, body })
    // Как на сервере: деньги версию приёма не меняют
    current = { ...current, ...after(path, body) }
    return HttpResponse.json(current)
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(extra.who ?? me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json(extra.payments ?? [])),
    http.get('*/api/service-types', () => HttpResponse.json([
      { id: 1, name: 'Пломба', active: true, priceSom: 3000 },
      { id: 2, name: 'Чистка', active: true, priceSom: 2000 },
      { id: 3, name: 'Старое', active: false, priceSom: 100 },
    ])),
    http.post('*/api/appointments/:id/payment', ({ request }) => reply('payment', request)),
    http.post('*/api/appointments/:id/payment/:kind', ({ request, params }) => reply(String(params.kind), request)),
  )
  return sent
}

async function card() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

test('оплата по шагам: стоимость из цен услуг, «часть, остальное потом» — долг и срок, «разными способами»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }),
    (_, b) => ({ paidSom: b.amountSom as number, chargeSom: b.chargeSom as number, debtSom: (b.chargeSom as number) - (b.amountSom as number), dueOn: b.dueOn as string }))
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  // 1. Стоимость: цены услуг складываются
  // Прайс — одним списком, а не кнопками на полэкрана
  const price = await within(form).findByRole('combobox', { name: 'Цена из прайса' })
  await choose(price, 'Пломба · 3 000 сом')
  await choose(within(form).getByRole('combobox', { name: 'Цена из прайса' }), 'Чистка · 2 000 сом')
  expect(within(form).getByLabelText('Сумма, сом')).toHaveValue(5000)
  expect(within(form).getByText('Из прайса: Пломба + Чистка')).toBeInTheDocument()
  expect(within(form).getByRole('button', { name: /Всё сразу · 5\s000 сом/ })).toHaveAttribute('aria-pressed', 'true')

  // 2. Часть сейчас — остальное видно сразу, срок по желанию
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  await userEvent.type(within(form).getByLabelText('Заплатил сейчас, сом'), '2500')
  expect(within(form).getByText(/Остальное потом:/)).toHaveTextContent(/2\s500 сом/)
  const due = addDays(todayIn(), 40)
  await pickDate(within(form).getByLabelText(/Доплатит до/), due)

  // 3. Разными способами — сумма по каждому, пока не сойдётся
  await userEvent.click(within(form).getByRole('button', { name: 'Разными способами' }))
  await userEvent.type(within(form).getByLabelText('Наличными, сом'), '1000')
  expect(within(form).getByText(/Распределено 1\s000 сом из 2\s500 сом/)).toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(within(form).getByRole('alert')).toHaveTextContent('поправьте суммы')
  await userEvent.type(within(form).getByLabelText('Переводом, сом'), '1500')
  expect(within(form).getByText(/Сходится/)).toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату · 2\s500 сом/ }))

  expect(await within(panel).findByText(/Долг 2\s500 сом · доплатит до/)).toBeInTheDocument()
  expect(sent).toEqual([{ path: 'payment', body: {
    amountSom: 2500, method: 'CASH', chargeSom: 5000, dueOn: due,
    parts: [{ amountSom: 1000, method: 'CASH' }, { amountSom: 1500, method: 'TRANSFER' }],
  } }])
  expect(within(panel).getByRole('button', { name: 'Принять доплату' })).toBeInTheDocument()
})

test('«часть»: заплатил не меньше стоимости — подсказка «выберите Всё сразу», запрос не уходит', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 2000, version: 1 }), () => ({}))
  renderApp()
  const form = await openPay(await card())
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  await userEvent.type(within(form).getByLabelText('Заплатил сейчас, сом'), '2000')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(within(form).getByRole('alert')).toHaveTextContent('выберите «Всё сразу»')
  expect(sent).toEqual([])
})

test('«Сейчас ничего — всё в долг»: 0 сом, без способа, долг и срок; в карточке — долг, а не «Бесплатно»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 2000, version: 1 }),
    (_, b) => ({ paidSom: b.amountSom as number, paymentMethod: 'CASH', chargeSom: b.chargeSom as number,
      debtSom: (b.chargeSom as number) - (b.amountSom as number), dueOn: b.dueOn as string }),
    { payments: [{ id: 1, amountSom: 0, method: 'CASH', paidAt: '2099-06-01T05:00:00Z' }] })
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  expect(within(form).getByRole('group', { name: 'Как заплатили' })).toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: 'Сейчас ничего — всё в долг' }))
  expect(within(form).getByLabelText('Заплатил сейчас, сом')).toHaveValue(0)
  // Денег не было — «Чем заплатил» не спрашиваем; остаток и срок видны
  expect(within(form).queryByRole('group', { name: 'Как заплатили' })).not.toBeInTheDocument()
  expect(within(form).getByText(/Остальное потом:/)).toHaveTextContent(/2\s000 сом/)
  const due = addDays(todayIn(), 10)
  await pickDate(within(form).getByLabelText(/Доплатит до/), due)
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить — всё в долг · 2\s000 сом/ }))

  expect(await within(panel).findByText(/^Всё в долг · 2\s000 сом$/)).toBeInTheDocument()
  expect(within(panel).getByText(/Долг 2\s000 сом · доплатит до/)).toBeInTheDocument()
  expect(within(panel).queryByText(/Бесплатно|наличные|0 сом из/)).not.toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Принять доплату' })).toBeInTheDocument()
  expect(sent).toEqual([{ path: 'payment', body: { amountSom: 0, chargeSom: 2000, dueOn: due } }])
})

test('«часть»: 0 вписали руками — тоже всё в долг; пусто — подсказка, запрос не уходит', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 2000, version: 1 }), () => ({}))
  renderApp()
  const form = await openPay(await card())
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(within(form).getByRole('alert')).toHaveTextContent('Впишите, сколько заплатил сейчас')
  expect(sent).toEqual([])
  await userEvent.type(within(form).getByLabelText('Заплатил сейчас, сом'), '0')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить — всё в долг/ }))
  expect(sent).toEqual([{ path: 'payment', body: { amountSom: 0, chargeSom: 2000 } }])
})

test('всё в долг, потом доплата: история без записи 0 сом, «Изменить» уже нельзя', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 500, paymentMethod: 'TRANSFER', chargeSom: 2000, debtSom: 1500, version: 1,
  }), () => ({}), { payments: [
    { id: 1, amountSom: 0, method: 'CASH', paidAt: '2099-06-01T05:00:00Z' },
    { id: 2, amountSom: 500, method: 'TRANSFER', paidAt: '2099-06-03T05:00:00Z' },
  ] })
  renderApp()
  const panel = await card()
  expect(await within(panel).findByText(/500 сом из 2\s000 сом/)).toBeInTheDocument()
  expect(await within(panel).findByText(/Есть доплаты/)).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Изменить оплату' })).not.toBeInTheDocument()
  expect(within(panel).queryByText(/0 сом, наличные/)).not.toBeInTheDocument()
})

test('доплата долга: «Весь долг» и «Половина» (вверх до сома) подставляют сумму, «Перевод (Mbank и др.)»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 500, paymentMethod: 'CASH', chargeSom: 2001, debtSom: 1501, version: 1,
  }), (_, b) => ({ paidSom: 500 + (b.amountSom as number), debtSom: 1501 - (b.amountSom as number) }))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Принять доплату' }))
  const form = within(panel).getByRole('form', { name: 'Доплата' })
  const sum = within(form).getByLabelText('Доплата, сом')
  // По умолчанию — весь долг, и кнопка «Весь долг» уже нажата, но видна: поправили сумму — вернуть одним нажатием
  expect(sum).toHaveValue(1501)
  const whole = within(form).getByRole('button', { name: /^Весь долг · 1\s501 сом$/ })
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(form).getByRole('button', { name: /^Половина · 751 сом$/ }))
  expect(sum).toHaveValue(751)
  expect(whole).toHaveAttribute('aria-pressed', 'false')
  await userEvent.clear(sum)
  await userEvent.type(sum, '300')
  await userEvent.click(whole)
  expect(sum).toHaveValue(1501)
  await userEvent.click(within(form).getByRole('button', { name: /^Половина/ }))
  await userEvent.click(within(form).getByRole('button', { name: 'Перевод (Mbank и др.)' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить доплату' }))
  await waitForSlow(() => expect(sent).toEqual([{ path: 'extra', body: { amountSom: 751, method: 'TRANSFER' } }]))
})

test('оплачено разными способами: история, «Изменить» открывает форму с суммами по способам', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', paidSom: 5000, paymentMethod: 'CASH', version: 2 }), () => ({}), {
    payments: [{ id: 1, amountSom: 3000, method: 'CASH' }, { id: 2, amountSom: 2000, method: 'TRANSFER' }],
  })
  renderApp()
  const panel = await card()
  expect(await within(panel).findByText(/^наличные 3\s000 сом \+ перевод 2\s000 сом$/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Изменить оплату' }))
  const form = await openPay(panel)
  expect(within(form).getByLabelText('Сумма, сом')).toHaveValue(5000)
  expect(within(form).getByRole('button', { name: 'Разными способами' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(form).getByLabelText('Наличными, сом')).toHaveValue(3000)
  expect(within(form).getByLabelText('Переводом, сом')).toHaveValue(2000)
  await userEvent.click(within(form).getByRole('button', { name: 'Отмена' }))
  expect(within(panel).queryByRole('form', { name: 'Оплата' })).not.toBeInTheDocument()
})

test('после предоплаты — указать стоимость, остаток становится долгом', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 1000, paymentMethod: 'TRANSFER', depositStatus: 'RECEIVED', depositSom: 1000, servicePriceSom: 4000, version: 1,
  }), (_, b) => ({ chargeSom: b.chargeSom as number, debtSom: (b.chargeSom as number) - 1000 }))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Указать стоимость и принять остаток' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Дальше — остаток' }))
  expect(await within(panel).findByText(/1\s000 сом из 4\s000 сом/)).toBeInTheDocument()
  expect(sent).toEqual([{ path: 'charge', body: { chargeSom: 4000 } }])
  expect(within(panel).getByText(/^Долг 3\s000 сом$/)).toBeInTheDocument()
})

test('оплачено полностью — одной строкой «✅ Оплачено 4 000 сом · наличные» и «изменить», без «из»', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', paidSom: 4000, chargeSom: 4000, debtSom: 0, paymentMethod: 'CASH', version: 1 }), () => ({}))
  renderApp()
  const panel = await card()
  expect(await within(panel).findByText(/^✅ Оплачено 4\s000 сом · наличные$/)).toBeInTheDocument()
  expect(within(panel).queryByText(/из 4\s000 сом/)).not.toBeInTheDocument()
  expect(within(panel).queryByText(/Оплачено полностью/)).not.toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Изменить оплату' })).toBeInTheDocument()
})

test('на кассе: врач меняет сумму счёта', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', chargeSom: 4000, version: 1 }),
    (_, b) => ({ chargeSom: b.chargeSom as number }), { who: { ...me, admin: false, hasReception: true } })
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Изменить сумму' }))
  const form = within(panel).getByRole('form', { name: 'Сумма на кассу' })
  await userEvent.clear(within(form).getByLabelText('Сумма, сом'))
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '4500')
  await userEvent.click(within(form).getByRole('button', { name: /На кассу/ }))
  expect(await within(panel).findByText(/К оплате на кассе: 4\s500 сом/)).toBeInTheDocument()
  expect(sent).toEqual([{ path: 'bill', body: { chargeSom: 4500 } }])
})

test('«Оплату принимает только регистратор»: врач пишет сумму и передаёт на кассу, оплаты у него нет', async () => {
  const doctor = { ...me, admin: false, hasReception: true, clinic: { ...me.clinic!, cashierOnly: true } }
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }),
    (_, b) => ({ chargeSom: b.chargeSom as number }), { who: doctor })
  renderApp()
  const panel = await card()
  expect(within(panel).queryByRole('button', { name: /Принять оплату/ })).not.toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Бесплатно' })).not.toBeInTheDocument()
  const form = await within(panel).findByRole('form', { name: 'Сумма на кассу' })
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '3500')
  await userEvent.click(within(form).getByRole('button', { name: 'Передать на кассу' }))
  expect(await within(panel).findByText(/К оплате на кассе: 3\s500 сом/)).toBeInTheDocument()
  expect(sent).toEqual([{ path: 'bill', body: { chargeSom: 3500 } }])
  expect(within(panel).queryByRole('button', { name: /Принять оплату/ })).not.toBeInTheDocument()
})

test('«Снять отметку оплаты» — отдельной кнопкой и только после вопроса', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, paidSom: 1500, paymentMethod: 'CASH' }),
    (_, b) => ({ paidSom: b.amountSom as number | undefined }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  renderApp()
  const panel = await card()
  await userEvent.click(within(panel).getByRole('button', { name: 'Изменить оплату' }))
  const form = await openPay(panel)
  await userEvent.click(within(form).getByRole('button', { name: 'Снять отметку оплаты' }))
  expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/Снять отметку оплаты 1\s500 сом/))
  expect(sent).toEqual([])
  await userEvent.click(within(form).getByRole('button', { name: 'Снять отметку оплаты' }))
  await waitForSlow(() => expect(sent).toEqual([{ path: 'payment', body: { method: 'CASH' } }]))
  confirm.mockRestore()
})

test('карточка приёма: «Другой расход по пациенту» — не на техника: на врача приёма, статьи техника здесь нет', async () => {
  backend(appointment(10, 2, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }), () => ({}))
  let expense: Record<string, unknown> | null = null
  server.use(
    http.get('*/api/patients/:id/expenses', () => HttpResponse.json(expense ? [{ id: 1, ...expense }] : [])),
    http.get('*/api/expenses/categories', () => HttpResponse.json({ standard: ['Зуботехническая лаборатория', 'Доставка'], own: [] })),
    http.post('*/api/expenses', async ({ request }) => {
      expense = (await request.json()) as Record<string, unknown>
      return HttpResponse.json({ id: 1, ...expense }, { status: 201 })
    }),
  )
  renderApp()
  const panel = await card()
  // Руководитель на чужом приёме (врач — Дастан): «Приём» свёрнут строкой — раскрываем
  await expand(await within(panel).findByRole('region', { name: 'Приём' }))
  await expand(await within(panel).findByRole('region', { name: 'Техник и лаборатория' }))
  await userEvent.click(await within(panel).findByRole('button', { name: 'Другой расход по пациенту' }))
  const form = within(panel).getByRole('form', { name: 'Другой расход по пациенту' })
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '4500')
  await userEvent.type(within(form).getByLabelText(/Комментарий/), 'срочно')
  // Статью выбирают: на техника — это «＋ Работа технику», второго пути к ней нет
  expect(within(form).getByRole('button', { name: 'Добавить расход' })).toBeDisabled()
  await userEvent.click(within(form).getByRole('combobox', { name: 'Статья' }))
  const names = within(screen.getByRole('listbox', { name: 'Статья' })).getAllByRole('option').map((o) => o.textContent)
  expect(names).toContain('Доставка')
  expect(names).not.toContain('Зуботехническая лаборатория')
  await userEvent.click(screen.getByRole('option', { name: 'Доставка' }))
  // Чей расход — видно: по умолчанию врач приёма
  expect(within(form).getByRole('combobox', { name: 'Чей расход' })).toHaveTextContent('Дастан Т.')
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить расход' }))
  expect(await within(panel).findByText(/Другие расходы по пациенту:/)).toHaveTextContent(/4\s500 сом/)
  expect(expense).toMatchObject({ amountSom: 4500, category: 'Доставка', comment: 'срочно', doctorId: 2 })
})

test('карточка приёма: расход техника отметили ошибочно — «изменить»: сумма и статья; «Удалить расход»', async () => {
  backend(appointment(10, 2, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }), () => ({}))
  let list = [{ id: 7, spentOn: '2026-11-04', amountSom: 45000, category: 'Зуботехническая лаборатория', comment: 'коронка', doctorId: 2, patientId: 10 }]
  let sent: Record<string, unknown> | null = null
  server.use(
    http.get('*/api/patients/:id/expenses', () => HttpResponse.json(list)),
    http.put('*/api/expenses/:id', async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>
      list = [{ ...list[0]!, ...(sent as object) }]
      return HttpResponse.json(list[0])
    }),
    http.delete('*/api/expenses/:id', () => {
      list = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  const panel = await card()
  await expand(await within(panel).findByRole('region', { name: 'Приём' }))
  await expand(await within(panel).findByRole('region', { name: 'Техник и лаборатория' }))
  const expenses = await within(panel).findByRole('list', { name: 'Расходы на техника без работы' })
  expect(expenses).toHaveTextContent(/45\s000 сом/)
  await userEvent.click(within(expenses).getByRole('button', { name: /^Изменить расход/ }))
  const form = within(panel).getByRole('form', { name: 'Исправить расход' })
  await userEvent.clear(within(form).getByLabelText('Сумма, сом'))
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '4500')
  await userEvent.clear(within(form).getByLabelText('Статья'))
  await userEvent.type(within(form).getByLabelText('Статья'), 'Техник')
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(within(panel).getByRole('list', { name: 'Расходы на техника без работы' })).toHaveTextContent('4 500 сом'))
  expect(sent).toMatchObject({ amountSom: 4500, category: 'Техник', comment: 'коронка' })

  await userEvent.click(within(within(panel).getByRole('list', { name: 'Расходы на техника без работы' })).getByRole('button', { name: /^Изменить расход/ }))
  await userEvent.click(within(within(panel).getByRole('form', { name: 'Исправить расход' })).getByRole('button', { name: 'Удалить расход' }))
  await waitForSlow(() => expect(within(panel).queryByRole('list', { name: 'Расходы на техника без работы' })).not.toBeInTheDocument())
  vi.restoreAllMocks()
})

test('не оплачено — одна строка: «Бесплатно» отмечает приём с суммой 0 после вопроса', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }),
    () => ({ paidSom: 0, chargeSom: 0, paymentMethod: 'CASH' }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  const panel = await card()
  // Формы на полэкрана нет — только строка с кнопками
  expect(within(panel).queryByRole('form', { name: 'Оплата' })).not.toBeInTheDocument()
  expect(within(panel).getByText('Оплата не отмечена')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Бесплатно' }))
  await waitForSlow(() => expect(sent).toContainEqual(expect.objectContaining({ body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'FREE' } })))
  expect(await within(panel).findByText('🎁 Бесплатно')).toBeInTheDocument()
  vi.restoreAllMocks()
})

test('«Оплачено заранее»: 0 сом в кассу, с комментарием после вопроса — приём оплачен, а не бесплатный', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }),
    (_, b) => ({ paidSom: 0, chargeSom: 0, paymentMethod: 'CASH', freeReason: b.freeReason as 'PREPAID', freeComment: b.freeComment as string }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  renderApp()
  const panel = await card()
  await userEvent.click(within(panel).getByRole('button', { name: 'Оплачено заранее' }))
  const form = within(panel).getByRole('form', { name: 'Оплачено заранее' })
  await userEvent.type(within(form).getByLabelText('Комментарий (можно не писать)'), '  оплатил 12.10 вместе с лечением ')
  // Передумал в вопросе — ничего не ушло
  await userEvent.click(within(form).getByRole('button', { name: 'Отметить «Оплачено заранее»' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('В кассу сегодня ничего не добавится'))
  expect(sent).toHaveLength(0)
  confirm.mockReturnValue(true)
  await userEvent.click(within(form).getByRole('button', { name: 'Отметить «Оплачено заранее»' }))
  await waitForSlow(() => expect(sent).toContainEqual({ path: 'payment',
    body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'PREPAID', freeComment: 'оплатил 12.10 вместе с лечением' } }))
  expect(await within(panel).findByText('✅ Оплачено заранее')).toBeInTheDocument()
  expect(within(panel).getByText('оплатил 12.10 вместе с лечением')).toBeInTheDocument()
  expect(within(panel).queryByText('🎁 Бесплатно')).not.toBeInTheDocument()
  vi.restoreAllMocks()
})

test('«Оплачено заранее» без комментария; «Отмена» возвращает кнопки', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }), () => ({}))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  const panel = await card()
  await userEvent.click(within(panel).getByRole('button', { name: 'Оплачено заранее' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Отмена' }))
  expect(within(panel).queryByRole('form', { name: 'Оплачено заранее' })).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Оплачено заранее' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Отметить «Оплачено заранее»' }))
  await waitForSlow(() => expect(sent).toContainEqual({ path: 'payment', body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'PREPAID' } }))
  vi.restoreAllMocks()
})

test('оплачено заранее — «Изменить» открывает обычную форму оплаты, как у бесплатного', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, paidSom: 0, chargeSom: 0, paymentMethod: 'CASH',
    freeReason: 'PREPAID', freeComment: 'вместе с лечением' }),
  (_, b) => ({ paidSom: b.amountSom as number, chargeSom: undefined, paymentMethod: b.method as 'CASH', freeReason: undefined, freeComment: undefined }),
  { payments: [{ id: 1, amountSom: 0, method: 'CASH', paidAt: '2026-10-12T05:00:00Z' }] })
  renderApp()
  const panel = await card()
  expect(await within(panel).findByText('✅ Оплачено заранее')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Изменить оплату' }))
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  await userEvent.clear(within(form).getByLabelText('Сумма, сом'))
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '1500')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  await waitForSlow(() => expect(sent).toContainEqual(expect.objectContaining({ body: expect.objectContaining({ amountSom: 1500 }) })))
  expect(await within(panel).findByText(/1\s500 сом · наличные/)).toBeInTheDocument()
  expect(within(panel).queryByText('✅ Оплачено заранее')).not.toBeInTheDocument()
})

test('«Выбрать из прайса…»: длинный прайс — «Часто» сверху, дальше разделы, поиск', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1 }), () => ({}))
  const list: [string, Schemas['ServiceTypeView']['group']][] = [
    ['Консультация', 'EXAM'], ['Чистка', 'HYGIENE'], ['Фторирование', 'HYGIENE'], ['Пломба', 'THERAPY'], ['Лечение каналов', 'THERAPY'],
    ['Удаление', 'SURGERY'], ['Коронка', 'PROSTHETICS'], ['Брекеты', 'ORTHODONTICS'], ['Отбеливание', 'AESTHETICS'], ['Снимок', 'XRAY'],
  ]
  server.use(
    http.get('*/api/service-types', () => HttpResponse.json(list.map(([name, group], i) => ({
      id: i + 1, name, group, active: true, priceSom: (i + 1) * 1000, durationMinutes: 30,
    })) satisfies Schemas['ServiceTypeView'][])),
    http.get('*/api/service-types/popular', () => HttpResponse.json({ ids: [4] } satisfies Schemas['ServiceTypeControllerPopular'])),
  )
  renderApp()
  const form = await openPay(await card())
  await userEvent.click(await within(form).findByRole('combobox', { name: 'Цена из прайса' }))
  const box = screen.getByRole('listbox')
  // Разделы свёрнуты: только заголовки; «Часто» раскрыли — внутри частая услуга
  expect(within(box).getAllByRole('button').map((b) => b.textContent?.replace(/\s*\d+\s*[▸▾]$/, ''))).toEqual([
    'Часто', 'Осмотр и консультация', 'Профилактика и гигиена', 'Терапия', 'Хирургия', 'Ортопедия', 'Ортодонтия', 'Эстетика',
    'Рентген и диагностика',
  ])
  await userEvent.click(within(box).getByRole('button', { name: /^Часто/ }))
  expect(within(screen.getByRole('group', { name: 'Часто' })).getByRole('option')).toHaveTextContent('Пломба · 4 000 сом')
  await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск в списке' }), 'КОРОН')
  await userEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Коронка/ }))
  expect(within(form).getByLabelText('Сумма, сом')).toHaveValue(7000)
})

test('услуги изменились после оплаты — «Услуги изменились: теперь 3 500 сом, в оплате 1 700 · Пересчитать» открывает форму с новой суммой', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 1700, chargeSom: 1700, debtSom: 0, paymentMethod: 'CASH', version: 1, servicesTotalSom: 3500,
    services: [{ id: 1, serviceTypeId: 1, name: 'Пломба', qty: 1, teeth: [], priceSom: 3000, amountSom: 3000 },
      { id: 2, serviceTypeId: 2, name: 'Снимок', qty: 1, teeth: [], priceSom: 500, amountSom: 500 }],
  }), () => ({}), { payments: [{ id: 1, amountSom: 1700, method: 'CASH', paidAt: '2099-06-01T05:00:00Z' }] })
  renderApp()
  const panel = await card()
  const note = await within(panel).findByText(/Услуги изменились/)
  expect(note).toHaveTextContent(/^Услуги изменились: теперь 3\s500 сом, в оплате 1\s700 сом — Пересчитать$/)
  await userEvent.click(within(note).getByRole('button', { name: 'Пересчитать' }))
  const form = await openPay(panel)
  expect(within(form).getByLabelText('Сумма, сом')).toHaveValue(3500)
})

test('сумма услуг совпадает с оплатой — подсказки «Услуги изменились» нет', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 3000, chargeSom: 3000, debtSom: 0, paymentMethod: 'CASH', version: 1, servicesTotalSom: 3000,
  }), () => ({}))
  renderApp()
  const panel = await card()
  expect(await within(panel).findByText(/Оплачено 3\s000 сом/)).toBeInTheDocument()
  expect(within(panel).queryByText(/Услуги изменились/)).not.toBeInTheDocument()
})

test('«Вернуть деньги» (руководитель): сумма до оплаченного, способ, причина — оплата меньше, возврат в истории', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const paid = appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, paidSom: 10000, paymentMethod: 'CASH' })
  const sent = backend(paid, (_, b) => ({ paidSom: 10000 - (b.amountSom as number), chargeSom: 10000 - (b.amountSom as number),
    refundedSom: b.amountSom as number }),
  { payments: [{ id: 1, amountSom: 10000, method: 'CASH', paidAt: new Date().toISOString() }] })
  server.use(http.get('*/api/appointments/:id/refunds', () => HttpResponse.json([
    { id: 1, amountSom: 4000, method: 'CASH', reason: 'Отказался от коронки', at: new Date().toISOString(), by: 'Руководитель' },
  ])))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Вернуть деньги' }))
  const form = within(panel).getByRole('form', { name: 'Вернуть деньги' })
  expect(within(form).getByLabelText('Сумма возврата, сом')).toHaveValue(10000)
  await userEvent.clear(within(form).getByLabelText('Сумма возврата, сом'))
  await userEvent.type(within(form).getByLabelText('Сумма возврата, сом'), '4000')
  // Без причины не отправить
  expect(within(form).getByRole('button', { name: 'Вернуть деньги' })).toBeDisabled()
  await userEvent.type(within(form).getByLabelText('Причина'), 'Отказался от коронки')
  await userEvent.click(within(form).getByRole('button', { name: 'Вернуть деньги' }))
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Вернуть пациенту 4\s000 сом\?/))
  await waitForSlow(() => expect(sent).toEqual([{ path: 'refund', body: { amountSom: 4000, method: 'CASH', reason: 'Отказался от коронки' } }]))
  const list = await within(panel).findByRole('list', { name: 'Возвраты' })
  expect(list).toHaveTextContent(/вернули 4\s000 сом, наличные · Отказался от коронки · Руководитель/)
  // После возврата оплату заново не меняют
  expect(within(panel).queryByRole('button', { name: 'Изменить оплату' })).not.toBeInTheDocument()
})

test('«Вернуть деньги» — только руководителю', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, paidSom: 3000, paymentMethod: 'CASH' }), () => ({}),
    { payments: [{ id: 1, amountSom: 3000, method: 'CASH', paidAt: new Date().toISOString() }], who: { ...me, admin: false, reception: true } })
  renderApp()
  const panel = await card()
  await within(panel).findByRole('button', { name: 'Изменить оплату' })
  expect(within(panel).queryByRole('button', { name: 'Вернуть деньги' })).not.toBeInTheDocument()
})
