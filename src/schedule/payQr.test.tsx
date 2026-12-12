import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// Сетка «Все врачи» — как в payment.test
beforeEach(() => { localStorage.setItem('crm.schedule.view.v2', 'all') })

type Appointment = Schemas['AppointmentView']

/** Вымышленная клиника, QR банка — эталон из BankQrTests бэкенда (сумма 5 000 сом уже вписана сервером). */
const QR_5000 = 'https://app.mbank.kg/qr/#00020101021132480012c2b.mbank.kg0102021016103000000000000113021252048021530341754065000005917Test630492A4'

function backend(a: Appointment, bank: Partial<Schemas['PayRequisitesControllerClinicBankQr']> = { link: 'https://app.mbank.kg/qr/#000201' }) {
  const sent: string[] = []
  let current = a
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/clinic/bank-qr', () => HttpResponse.json({ doctorIds: [], ...bank } satisfies Schemas['PayRequisitesControllerClinicBankQr'])),
    http.get('*/api/appointments/:id/pay-qr', () => HttpResponse.json({
      amountSom: 5000, qr: QR_5000, bankName: 'MBank', recipient: 'Стоматология Тест', clinicName: 'Стоматология «Тест»', visitDate: '2026-12-10',
    } satisfies Schemas['PayQrServicePayQrView'])),
    http.post('*/api/appointments/:id/pay-qr/link', () => HttpResponse.json({
      url: 'https://tish.kg/pay/abc', text: 'Стоматология «Тест»: к оплате 5 000 сом за приём 10.12.\nОплатить: https://tish.kg/pay/abc — откроется приложение банка',
      telegram: false,
    } satisfies Schemas['PayQrServicePayQrLink'])),
    http.post('*/api/appointments/:id/payment', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      sent.push(JSON.stringify(body))
      current = { ...current, paidSom: body.amountSom as number, paymentMethod: body.method as Appointment['paymentMethod'] }
      return HttpResponse.json(current)
    }),
  )
  return sent
}

async function card() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

test('«QR на оплату»: QR банка с суммой сервера, «Оплатил — отметить» — обычная оплата сразу «Переводом»', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000 }))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: /QR на оплату/ }))

  const sheet = await screen.findByRole('dialog', { name: 'QR на оплату' })
  expect(within(sheet).getByLabelText('К оплате')).toHaveTextContent(/5\s000 сом/)
  const code = await within(sheet).findByRole('img', { name: /QR на оплату 5\s000 сом/ })
  // Рисуем ровно то, что прислал сервер, — сумму фронт в QR не вписывает
  expect(code).toHaveAttribute('data-link', QR_5000)
  expect(within(sheet).getByText(/Получатель: Стоматология Тест · MBank · приём 10\.12/)).toBeInTheDocument()

  await userEvent.click(within(sheet).getByRole('button', { name: '✅ Оплатил — отметить' }))
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  expect(within(form).getByRole('button', { name: 'Перевод (Mbank и др.)' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(sent.at(-1)).toContain('"method":"TRANSFER"')
})

test('ссылка пациенту — в WhatsApp готовым текстом без медданных', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000 }))
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: /QR на оплату/ }))
  const sheet = await screen.findByRole('dialog', { name: 'QR на оплату' })
  await userEvent.click(within(sheet).getByRole('button', { name: /Отправить ссылку пациенту/ }))
  expect(within(sheet).queryByRole('button', { name: /В Telegram/ })).not.toBeInTheDocument()
  await userEvent.click(await within(sheet).findByRole('button', { name: /В WhatsApp/ }))
  expect(within(sheet).getByRole('status')).toHaveTextContent('Открыли WhatsApp')
  open.mockRestore()
})

test('QR банка не добавлен или нечего платить — кнопки нет', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000 }), { link: undefined })
  renderApp()
  const panel = await card()
  expect(await within(panel).findByRole('button', { name: /Принять оплату/ })).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: /QR на оплату/ })).not.toBeInTheDocument()
})

test('банк подключён: QR создаёт банк, карточка ждёт оплату и сама показывает «Оплата пришла»', async () => {
  backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000 }), {})
  let status: Schemas['AcquiringServiceBankPaymentView']['status'] = 'WAITING'
  server.use(
    http.get('*/api/clinic/bank', () => HttpResponse.json({ connected: true, working: true, provider: 'sandbox', providerName: 'Тестовый банк',
      keyPresent: true, mkassa: false, providers: [] } satisfies Schemas['AcquiringServiceBankView'])),
    http.get('*/api/appointments/:id/pay-qr', () => HttpResponse.json({
      amountSom: 5000, qr: 'https://sandbox.bank.invalid/pay#ab12/5000', bankName: 'Тестовый банк', recipient: 'Стоматология «Тест»',
      clinicName: 'Стоматология «Тест»', visitDate: '2026-12-10', bankPaymentId: 7,
    } satisfies Schemas['PayQrServicePayQrView'])),
    http.get('*/api/appointments/:id/bank-payment', () => HttpResponse.json({
      id: 7, status, amountSom: 5000, paidSom: status === 'PAID' ? 5000 : undefined, createdAt: '2026-12-10T04:00:00Z',
    } satisfies Schemas['AcquiringServiceBankPaymentView'])),
  )
  renderApp()
  const panel = await card()
  // QR клиники не добавлен, но банк подключён — кнопка есть
  await userEvent.click(await within(panel).findByRole('button', { name: /QR на оплату/ }))
  const sheet = await screen.findByRole('dialog', { name: 'QR на оплату' })
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Ждём оплату')
  expect(within(sheet).queryByRole('button', { name: '✅ Оплатил — отметить' })).not.toBeInTheDocument()
  status = 'PAID'
  expect(await within(sheet).findByText(/Оплата пришла/, {}, { timeout: 6000 })).toBeInTheDocument()
}, 15_000)

test('«У нас MKassa»: «MKassa (QR)» в оплате — перевод с пометкой MKassa', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000 }))
  server.use(http.get('*/api/clinic/bank', () => HttpResponse.json({ connected: false, working: false, keyPresent: true, mkassa: true,
    providers: [] } satisfies Schemas['AcquiringServiceBankView'])))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: /QR на оплату/ }))
  const sheet = await screen.findByRole('dialog', { name: 'QR на оплату' })
  await userEvent.click(within(sheet).getByRole('button', { name: '✅ Оплатил — отметить' }))
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  expect(within(form).getByRole('button', { name: 'Карта (MKassa)' })).toBeInTheDocument()
  expect(within(form).getByRole('button', { name: 'Карта (терминал)' })).toBeInTheDocument()
  await userEvent.click(await within(form).findByRole('button', { name: 'MKassa (QR)' }))
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(sent.at(-1)).toContain('"method":"TRANSFER"')
  expect(sent.at(-1)).toContain('"via":"MKASSA"')
})

test('«Пациент сообщил об оплате»: «✅ Подтвердить» — обычная оплата «Переводом», «Не пришло» снимает метку', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', version: 1, servicesTotalSom: 5000, payReportSom: 5000 }))
  let dismissed = 0
  server.use(http.delete('*/api/appointments/:id/pay-report', () => { dismissed++; return new HttpResponse(null, { status: 204 }) }))
  renderApp()
  const panel = await card()
  const note = await within(panel).findByText(/Пациент сообщил об оплате/)
  expect(note).toHaveTextContent(/5\s000 сом/)
  await userEvent.click(within(panel).getByRole('button', { name: 'Не пришло' }))
  expect(dismissed).toBe(1)

  await userEvent.click(within(panel).getByRole('button', { name: '✅ Подтвердить' }))
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  expect(within(form).getByRole('button', { name: 'Перевод (Mbank и др.)' })).toHaveAttribute('aria-pressed', 'true')
  // Пока форма открыта, метки нет — «Сохранить» и есть подтверждение
  expect(within(panel).queryByText(/Пациент сообщил об оплате/)).not.toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  expect(sent.at(-1)).toContain('"method":"TRANSFER"')
})
