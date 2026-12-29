import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, openItem, openPay, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/**
 * «Бонусы пациентам» (п. 11, V288): в оплате «🎁 Списать бонусы» — не больше остатка и предела клиники, на сервер —
 * скидка «Бонусы» суммой и цена (стоимость считает сервер); регистратуре без права на скидку — тоже можно; настройка
 * клиники. Люди вымышленные.
 */
type Appointment = Schemas['AppointmentView']

const ACCOUNT: Schemas['CashbackAccount'] = {
  enabled: true, balanceSom: 1000, earnPercent: 10, spendPercent: 30,
  entries: [{ id: 1, kind: 'EARN', deltaSom: 1000, appointmentId: 3, at: '2026-11-20T06:00:00Z', by: 'Регистратура' }],
}

function backend(a: Appointment, who: Schemas['BookingViewsMe'], account = ACCOUNT) {
  let current = a
  const sent: Record<string, unknown>[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    // Регистратура без права давать скидки — бонусы всё равно можно
    http.get('*/api/clinic/discounts', () => HttpResponse.json({ who: 'ADMIN', maxPercent: 10, canGive: false, myMaxPercent: 0 } satisfies Schemas['DiscountPoliciesPolicy'])),
    http.get('*/api/patients/:id/cashback', () => HttpResponse.json(account)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.post('*/api/appointments/:id/payment', async ({ request }) => {
      const b = (await request.json()) as Record<string, unknown>
      sent.push(b)
      const d = b.discount as { som: number; reason: Schemas['PaymentDiscount']['reason'] }
      const price = b.priceSom as number
      current = { ...current, paidSom: b.amountSom as number, paymentMethod: 'CASH', chargeSom: price - d.som, debtSom: 0,
        discount: { som: d.som, reason: d.reason, priceSom: price } }
      return HttpResponse.json(current)
    }),
  )
  return sent
}

test('оплата: «Списать бонусы» — до 30 % счёта и не больше остатка; к оплате пересчитано, на сервер — скидка «Бонусы»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 3000, version: 1 }),
    { ...me, admin: false, reception: true })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const form = await openPay(panel)
  const note = await within(form).findByRole('note', { name: 'Бонусы пациента' })
  expect(note).toHaveTextContent(/🎁 Бонусы: 1\s000 сом · Списать 900 сом до 30 % счёта/)
  await userEvent.click(within(note).getByRole('button', { name: 'Списать 900 сом' }))
  expect(within(form).getByRole('note', { name: 'Бонусы пациента' })).toHaveTextContent(/Списываем бонусами: 900 сом/)
  // Скидки и бонусы не суммируются: с оплаты бонусами новые бонусы не начисляются
  expect(within(form).getByRole('note', { name: 'Бонусы пациента' })).toHaveTextContent('С оплаты бонусами новые бонусы не начисляются.')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату · 2\s100 сом/ }))
  await waitForSlow(() => expect(sent).toEqual([{ amountSom: 2100, method: 'CASH', priceSom: 3000, discount: { som: 900, reason: 'BONUS' } }]))
  expect(await within(panel).findByLabelText('Скидка')).toHaveTextContent(/Скидка 900 сом · Бонусы/)
})

test('бонусов меньше предела — списывается весь остаток; «Не списывать» убирает', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 10000, version: 1 }), me, { ...ACCOUNT, balanceSom: 450 })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const form = await openPay(screen.getByRole('complementary', { name: 'Карточка приёма' }))
  const note = await within(form).findByRole('note', { name: 'Бонусы пациента' })
  await userEvent.click(within(note).getByRole('button', { name: 'Списать 450 сом' }))
  expect(within(form).getByRole('button', { name: /^Сохранить оплату · 9\s550 сом/ })).toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: 'Не списывать' }))
  expect(within(form).getByRole('button', { name: /^Сохранить оплату · 10\s000 сом/ })).toBeInTheDocument()
})

test('сертификат от клиники (V576): вычитается не больше цены приёма, остаток виден; на сервер — скидка GIFT, денег 0', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 2000, version: 1 }), me)
  server.use(http.get('*/api/patients/:id/advance', ({ params }) => HttpResponse.json({ patientId: Number(params.id), balanceSom: 0, members: [], entries: [],
    gifts: { leftSom: 5000, items: [{ id: 3, amountSom: 5000, leftSom: 5000, expiresOn: '2027-12-28' }] } } satisfies Schemas['AdvancesView'])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const form = await openPay(screen.getByRole('complementary', { name: 'Карточка приёма' }))
  const note = await within(form).findByRole('note', { name: 'Сертификат клиники' })
  expect(note).toHaveTextContent(/5\s000 сом · до 28\.12\.2027/)
  await userEvent.click(within(note).getByRole('button', { name: /^Вычесть 2\s000 сом/ }))
  expect(within(form).getByRole('note', { name: 'Сертификат клиники' })).toHaveTextContent(/останется 3\s000 сом/)
  expect(within(form).queryByText('Чем заплатил')).not.toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить/ }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ amountSom: 0, priceSom: 2000, discount: { som: 2000, reason: 'GIFT' } })
})

test('«Настройки → Привлечение пациентов → Бонусы»: включить и проценты — сохраняются сразу', async () => {
  const puts: Schemas['CashbackSettings'][] = []
  let state: Schemas['CashbackSettings'] = { enabled: false, earnPercent: 5, spendPercent: 30 }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/cashback', () => HttpResponse.json(state)),
    http.put('*/api/clinic/cashback', async ({ request }) => {
      state = (await request.json()) as Schemas['CashbackSettings']
      puts.push(state)
      return HttpResponse.json(state)
    }),
  )
  renderApp()
  openItem('cashback')
  const box = await screen.findByRole('region', { name: 'Бонусы пациентам' })
  expect(within(box).getByLabelText('Начислять с оплаты')).toBeDisabled()
  await userEvent.click(within(box).getByRole('checkbox', { name: /Начислять бонусы пациентам/ }))
  await waitForSlow(() => expect(puts).toEqual([{ enabled: true, earnPercent: 5, spendPercent: 30 }]))
  expect(within(box).getByRole('note')).toHaveTextContent('оплатили 10 000 сом — пациенту 500 бонусов')
})

test('«Разделы прайса»: ортопедия без бонусов, имплантация — свои 2 %; пациент видит правило словами', async () => {
  const puts: Schemas['CashbackSettings'][] = []
  let state: Schemas['CashbackSettings'] = { enabled: true, earnPercent: 5, spendPercent: 30, groupRules: [] }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/cashback', () => HttpResponse.json(state)),
    http.put('*/api/clinic/cashback', async ({ request }) => {
      state = (await request.json()) as Schemas['CashbackSettings']
      puts.push(state)
      return HttpResponse.json(state)
    }),
  )
  renderApp()
  openItem('cashback')
  const box = await screen.findByRole('region', { name: 'Бонусы пациентам' })
  expect(within(box).getByText(/Зачем: где большая доля техника и материалов/)).toBeInTheDocument()
  const prosthetics = within(box).getByRole('combobox', { name: 'Бонусы за раздел «Ортопедия»' })
  expect(prosthetics).toHaveTextContent('Как все — 5 %')
  await userEvent.click(prosthetics)
  await userEvent.click(await screen.findByRole('option', { name: 'Без бонусов' }))
  await waitForSlow(() => expect(puts.at(-1)?.groupRules).toEqual([{ group: 'PROSTHETICS', earnPercent: 0 }]))
  await userEvent.click(within(box).getByRole('combobox', { name: 'Бонусы за раздел «Имплантация»' }))
  // Свой процент — только меньше общего
  expect(screen.queryByRole('option', { name: 'Свои 5 %' })).not.toBeInTheDocument()
  await userEvent.click(await screen.findByRole('option', { name: 'Свои 2 %' }))
  await waitForSlow(() => expect(puts.at(-1)?.groupRules).toEqual([{ group: 'PROSTHETICS', earnPercent: 0 }, { group: 'IMPLANTS', earnPercent: 2 }]))
  expect(within(box).getByLabelText('Как видит пациент')).toHaveTextContent('5 % от оплаты, кроме: Ортопедия; Имплантация — 2 %')
})

test('«Бонусы сгорают»: по умолчанию не сгорают; срок и напоминание за 14 дней сохраняются сразу', async () => {
  const puts: Schemas['CashbackSettings'][] = []
  let state: Schemas['CashbackSettings'] = { enabled: true, earnPercent: 5, spendPercent: 30, expireMonths: 0, expireRemind: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/cashback', () => HttpResponse.json(state)),
    http.put('*/api/clinic/cashback', async ({ request }) => {
      state = (await request.json()) as Schemas['CashbackSettings']
      puts.push(state)
      return HttpResponse.json(state)
    }),
  )
  renderApp()
  openItem('cashback')
  const box = await screen.findByRole('region', { name: 'Бонусы пациентам' })
  expect(within(box).getByRole('combobox', { name: 'Бонусы сгорают' })).toHaveTextContent('Не сгорают')
  expect(within(box).getByRole('checkbox', { name: /Напоминать пациенту/ })).toBeDisabled()
  await userEvent.click(within(box).getByRole('combobox', { name: 'Бонусы сгорают' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Через 12 мес. после начисления' }))
  await waitForSlow(() => expect(puts.at(-1)).toMatchObject({ expireMonths: 12 }))
  await userEvent.click(within(box).getByRole('checkbox', { name: /Напоминать пациенту/ }))
  await waitForSlow(() => expect(puts.at(-1)).toMatchObject({ expireMonths: 12, expireRemind: true }))
})

test('«Приветственные бонусы за подписку»: включить и сумма, табличка A5 с QR ресепшн и предложением', async () => {
  const puts: Schemas['CashbackSettings'][] = []
  let state: Schemas['CashbackSettings'] = { enabled: true, earnPercent: 5, spendPercent: 30, expireMonths: 0, expireRemind: false, welcomeEnabled: false, welcomeSom: 200 }
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic', () => HttpResponse.json({ legalName: 'ИП Тест', address: 'Бишкек', code: 'test-clinic' })),
    http.get('*/api/clinic/cashback', () => HttpResponse.json(state)),
    http.put('*/api/clinic/cashback', async ({ request }) => {
      state = (await request.json()) as Schemas['CashbackSettings']
      puts.push(state)
      return HttpResponse.json(state)
    }),
  )
  renderApp()
  openItem('cashback')
  const box = await screen.findByRole('region', { name: 'Бонусы пациентам' })
  expect(within(box).getByRole('combobox', { name: 'Приветственных бонусов' })).toHaveTextContent('200 сом')
  await userEvent.click(within(box).getByRole('checkbox', { name: /Начислять за подписку на бота/ }))
  await waitForSlow(() => expect(puts.at(-1)).toMatchObject({ welcomeEnabled: true, welcomeSom: 200 }))
  await userEvent.click(await within(box).findByRole('button', { name: /Распечатать табличку A5/ }))
  const sign = await screen.findByRole('article', { name: 'Табличка на ресепшн' })
  expect(sign).toHaveTextContent('🎁 200 бонусов')
  expect(sign).toHaveTextContent('за подписку на наш Telegram-бот')
  const qr = await within(sign).findByRole('img', { name: 'QR: подписаться на бота клиники' })
  expect(qr.getAttribute('data-link')).toMatch(/\/c\/test-clinic\?from=qr$/)
  await waitForSlow(() => expect(print).toHaveBeenCalled())
  print.mockRestore()
})
