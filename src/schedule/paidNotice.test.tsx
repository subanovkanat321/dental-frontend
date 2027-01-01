import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, openPay, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// Сетка «Все врачи» на компьютере: с 2026-11-25 по умолчанию открывается свой врач — выбор «Все врачи» запомнен
beforeEach(() => { localStorage.setItem('crm.schedule.view.v2', 'all') })

type Appointment = Schemas['AppointmentView']
type Debt = Schemas['PaymentQueryDebt']

/** Один приём на сервере: оплата и доплата меняют его и возвращают свежим (как на сервере, версия от денег не растёт). */
function backend(a: Appointment, after: (path: string, body: Record<string, unknown>, now: Appointment) => Partial<Appointment>,
  extra: { debts?: () => Debt[] } = {}) {
  let current = a
  const sent: { path: string; body: unknown }[] = []
  const reply = async (path: string, request: Request) => {
    const body = (await request.json()) as Record<string, unknown>
    sent.push({ path, body })
    current = { ...current, ...after(path, body, current) }
    return HttpResponse.json(current)
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/debts', () => HttpResponse.json(extra.debts?.() ?? [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.post('*/api/appointments/:id/payment', ({ request }) => reply('payment', request)),
    http.post('*/api/appointments/:id/payment/:kind', ({ request, params }) => reply(String(params.kind), request)),
  )
  return sent
}

async function card() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

const notice = (panel: HTMLElement) => within(panel).findByRole('status', { name: 'Оплата принята' })

test('оплатил всё: крупно «Оплата принята» — сумма, способ, «Оплачено полностью»; «Изменить оплату» убирает подтверждение', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 4000, version: 1 }),
    (_, b) => ({ paidSom: b.amountSom as number, paymentMethod: b.method as Appointment['paymentMethod'], chargeSom: 4000, debtSom: 0 }))
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату · 4\s000 сом/ }))

  const box = await notice(panel)
  expect(box).toHaveTextContent(/Оплата принята\s*4\s000 сом\s*Наличные\s*Оплачено полностью/)
  // «Изменить оплату» — тут же, в блоке: ошиблись суммой или способом
  expect(within(box).getByRole('button', { name: 'Изменить оплату' })).toBeInTheDocument()
  // Обычной строки рядом нет: то же самое дважды не пишем
  expect(within(panel).queryByText(/✅ Оплачено 4\s000 сом/)).not.toBeInTheDocument()

  // Ошиблись — «Изменить оплату» рядом; открыли форму — подтверждение больше не к месту, после «Отмены» — обычная строка
  await userEvent.click(within(panel).getByRole('button', { name: 'Изменить оплату' }))
  expect(within(panel).queryByRole('status', { name: 'Оплата принята' })).not.toBeInTheDocument()
  await userEvent.click(within(await within(panel).findByRole('form', { name: 'Оплата' })).getByRole('button', { name: 'Отмена' }))
  expect(await within(panel).findByText(/✅ Оплачено 4\s000 сом · наличные/)).toBeInTheDocument()
  expect(within(panel).queryByRole('status', { name: 'Оплата принята' })).not.toBeInTheDocument()
})

test('часть разными способами: принято — по способам, осталось — долг со сроком; строки «2 500 из 5 000» нет', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 5000, version: 1 }),
    (_, b) => ({ paidSom: b.amountSom as number, paymentMethod: 'CASH', chargeSom: 5000, debtSom: 5000 - (b.amountSom as number) }))
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  await userEvent.type(within(form).getByLabelText('Заплатил сейчас, сом'), '2500')
  await userEvent.click(within(form).getByRole('button', { name: 'Разными способами' }))
  await userEvent.type(within(form).getByLabelText('Наличными, сом'), '1000')
  await userEvent.type(within(form).getByLabelText('Переводом, сом'), '1500')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату · 2\s500 сом/ }))

  const box = await notice(panel)
  expect(box).toHaveTextContent(/Оплата принята\s*2\s500 сом\s*наличные 1\s000 сом \+ перевод 1\s500 сом\s*Долг 2\s500 сом/)
  expect(within(panel).queryByText(/2\s500 сом из 5\s000 сом/)).not.toBeInTheDocument()
  // Главное дальше — «Принять доплату», как и без подтверждения
  expect(within(panel).getByRole('button', { name: 'Принять доплату' })).toBeInTheDocument()
})

test('доплата: принято столько, на сколько выросла оплата приёма; долг по другим визитам — отдельной строкой', async () => {
  const other: Debt = {
    appointmentId: 77, patientId: 10, patient: 'Бакыт М.', doctorId: 1, startAt: '2026-10-01T05:00:00Z',
    chargeSom: 1200, paidSom: 0, debtSom: 1200, unpaidAtDesk: false,
  }
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 2000, paymentMethod: 'CASH', chargeSom: 5000, debtSom: 3000, version: 1,
  }), (_, b, now) => ({ paidSom: (now.paidSom ?? 0) + (b.amountSom as number), debtSom: now.debtSom - (b.amountSom as number) }),
  { debts: () => [other] })
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Принять доплату' }))
  const form = within(panel).getByRole('form', { name: 'Доплата' })
  const sum = within(form).getByLabelText('Доплата, сом')
  await userEvent.clear(sum)
  await userEvent.type(sum, '1000')
  await userEvent.click(within(form).getByRole('button', { name: 'Перевод (Mbank и др.)' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить доплату' }))

  const box = await notice(panel)
  expect(sent).toEqual([{ path: 'extra', body: { amountSom: 1000, method: 'TRANSFER' } }])
  expect(box).toHaveTextContent(/Оплата принята\s*1\s000 сом\s*Перевод\s*Долг 2\s000 сом/)
  expect(await within(box).findByText(/Ещё долг по другим визитам:/)).toHaveTextContent(/1\s200 сом/)
})

test('«всё в долг» — без «Оплата принята»: денег сейчас не принимали', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 3000, version: 1 }),
    (_, b) => ({ paidSom: b.amountSom as number, chargeSom: 3000, debtSom: 3000 - (b.amountSom as number) }))
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  await userEvent.click(within(form).getByRole('button', { name: 'Часть, остальное потом' }))
  await userEvent.click(within(form).getByRole('button', { name: /Сейчас ничего/ }))
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить/ }))
  expect(await within(panel).findByText(/Всё в долг · 3\s000 сом/)).toBeInTheDocument()
  expect(within(panel).queryByRole('status', { name: 'Оплата принята' })).not.toBeInTheDocument()
})

test('«Изменить» уже принятую оплату — без «Оплата принята»: обычная строка «✅ Оплачено»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', {
    status: 'DONE', paidSom: 4000, paymentMethod: 'CASH', chargeSom: 4000, servicePriceSom: 4000, version: 1,
  }), (_, b) => ({ paidSom: b.amountSom as number, paymentMethod: b.method as Appointment['paymentMethod'] }))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Изменить оплату' }))
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  await userEvent.click(within(form).getByRole('button', { name: 'Перевод (Mbank и др.)' }))
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(await within(panel).findByText(/✅ Оплачено 4\s000 сом · перевод/)).toBeInTheDocument()
  expect(sent).toHaveLength(1)
  expect(within(panel).queryByRole('status', { name: 'Оплата принята' })).not.toBeInTheDocument()
})
