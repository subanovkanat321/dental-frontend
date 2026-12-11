import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { WhatsAppHealth } from './WhatsAppHealth'

type View = Schemas['WhatsAppAdminPlatformView']
type Connection = Schemas['WhatsAppAdminConnectionView']

// Только вымышленные клиники и номера
const clinicB: Connection = {
  clinicId: 7, clinicName: 'Клиника Б', wabaId: '900900900', phoneNumberId: '800800800', displayPhone: '+996 555 000 007',
  enabled: true, tokenOnServer: false, envClinic: false, tokenSet: false, appSecretSet: true, verifyTokenSet: false,
  unreadable: [], webhookReady: false, webhookPath: '/api/whatsapp/webhook/7', webhookErrors: 2,
  lastWebhookErrorAt: '2026-11-25T08:00:00Z', embedded: false, coexistence: false, aiAnswers: false, flowPublished: false, tokenInvalid: false,
}

const view = (connections: Connection[], secretsKey = true): View => ({
  enabled: true, webhookReady: false, graphVersion: 'v23.0', webhookPath: '/api/whatsapp/webhook', secretsKey,
  connections, last24h: {}, failures: [], signupReady: false, appWebhookReady: false, doctorLines: [], costs: [],
})

function renderHealth() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><WhatsAppHealth /></QueryClientProvider>)
}

test('клиника: секреты — только «задан», адрес webhook клиники с копированием, ошибки webhook', async () => {
  server.use(http.get('*/api/platform/whatsapp', () => HttpResponse.json(view([clinicB]))))
  const user = userEvent.setup()
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  renderHealth()

  const card = await screen.findByRole('listitem', { name: 'Клиника Б №7' })
  expect(card).toHaveTextContent('Постоянный токен: не задан')
  expect(card).toHaveTextContent('App Secret: задан')
  expect(card).toHaveTextContent(`${window.location.origin}/api/whatsapp/webhook/7`)
  expect(card).toHaveTextContent('не принимает: нужны App Secret и verify token')
  expect(card).toHaveTextContent('ошибок webhook с запуска: 2')
  expect(screen.getByRole('table', { name: 'WhatsApp на сервере' })).toHaveTextContent('задан — секреты клиник хранятся зашифрованными')

  await user.click(within(card).getByRole('button', { name: 'Скопировать адрес webhook клиники №7' }))
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/api/whatsapp/webhook/7`)
  expect(within(card).getByRole('button', { name: /Скопировать адрес/ })).toHaveTextContent('Скопировано')
})

test('секреты: поля-пароли пустые, уходит только вписанное и «стереть», после сохранения форма закрыта', async () => {
  let sent: Schemas['WhatsAppControllerSecrets'] | undefined
  server.use(
    http.get('*/api/platform/whatsapp', () => HttpResponse.json(view([clinicB]))),
    http.put('*/api/platform/whatsapp/secrets', async ({ request }) => {
      sent = await request.json() as Schemas['WhatsAppControllerSecrets']
      return HttpResponse.json(view([{ ...clinicB, tokenSet: true, appSecretSet: false, tokenOnServer: true }]))
    }),
  )
  const user = userEvent.setup()
  renderHealth()

  const card = await screen.findByRole('listitem', { name: 'Клиника Б №7' })
  await user.click(within(card).getByRole('button', { name: 'Секреты' }))
  const form = screen.getByRole('form', { name: 'Секреты клиники' })
  const token = within(form).getByLabelText(/Постоянный токен/)
  expect(token).toHaveAttribute('type', 'password')
  expect(token).toHaveValue('')
  // Заданный App Secret сервер не отдаёт: поле пустое, можно только заменить или стереть
  const appSecret = within(form).getByLabelText(/^App Secret/)
  expect(appSecret).toHaveAttribute('type', 'password')
  expect(appSecret).toHaveValue('')
  expect(within(form).getByRole('button', { name: 'Сохранить' })).toBeDisabled()

  await user.type(token, '  test-token-вымышленный-0001  ')
  await user.click(within(form).getByRole('checkbox', { name: /Стереть app secret/ }))
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))

  await waitFor(() => expect(screen.getByRole('listitem', { name: 'Клиника Б №7' })).toHaveTextContent('Постоянный токен: задан'))
  expect(sent).toEqual({ clinicId: 7, token: 'test-token-вымышленный-0001', clear: ['APP_SECRET'] })
  expect(screen.queryByRole('form', { name: 'Секреты клиники' })).not.toBeInTheDocument()
  // Значение нигде на экране не осталось
  expect(document.body.textContent).not.toContain('test-token-вымышленный-0001')
})

test('секреты: нет ключа на сервере — предупреждение и текст ошибки 409; ошибка поля — под полем', async () => {
  server.use(
    http.get('*/api/platform/whatsapp', () => HttpResponse.json(view([clinicB], false))),
    http.put('*/api/platform/whatsapp/secrets', () => HttpResponse.json(
      { status: 409, code: 'wa-no-secrets-key', detail: 'На сервере нет ключа WHATSAPP_SECRETS_KEY — секреты клиник не сохранить.' },
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } })),
  )
  const user = userEvent.setup()
  renderHealth()

  expect(await screen.findByText('нет WHATSAPP_SECRETS_KEY — секреты клиник не сохранить')).toBeInTheDocument()
  await user.click(within(await screen.findByRole('listitem', { name: 'Клиника Б №7' })).getByRole('button', { name: 'Секреты' }))
  const form = screen.getByRole('form', { name: 'Секреты клиники' })
  expect(within(form).getAllByRole('alert')[0]).toHaveTextContent('На сервере нет WHATSAPP_SECRETS_KEY')
  await user.type(within(form).getByLabelText(/Verify token/), 'verify-вымышленный')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(form).findByText(/секреты клиник не сохранить\.$/)).toBeInTheDocument()

  server.use(http.put('*/api/platform/whatsapp/secrets', () => HttpResponse.json(
    { status: 422, detail: 'Проверьте поля', errors: [{ field: 'verifyToken', message: 'От 8 до 256 символов, без пробелов' }] },
    { status: 422, headers: { 'Content-Type': 'application/problem+json' } })))
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(form).findByText('От 8 до 256 символов, без пробелов')).toBeInTheDocument()
})

test('«Отключить» клинику: переспросить, отправить id клиники, карточка уходит из списка', async () => {
  const bodies: unknown[] = []
  server.use(
    http.get('*/api/platform/whatsapp', () => HttpResponse.json(view([clinicB]))),
    http.post('*/api/platform/whatsapp/disconnect', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view([]))
    }),
  )
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderHealth()

  const card = await screen.findByRole('listitem', { name: 'Клиника Б №7' })
  await user.click(within(card).getByRole('button', { name: 'Отключить' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Секреты и ID будут стёрты'))
  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Клиника Б №7' })).not.toBeInTheDocument())
  expect(bodies).toEqual([{ clinicId: 7 }])
  confirm.mockRestore()
})

test('Meta сбросила токен клиники — в строке «токен сброшен» и что делать', async () => {
  server.use(http.get('*/api/platform/whatsapp', () => HttpResponse.json(view([
    { ...clinicB, embedded: true, tokenOnServer: true, webhookReady: true, tokenInvalid: true, tokenInvalidAt: '2026-12-10T06:00:00Z' },
    { ...clinicB, clinicId: 8, clinicName: 'Клиника В' },
  ]))))
  renderHealth()
  const card = await screen.findByRole('listitem', { name: 'Клиника Б №7' })
  expect(card).toHaveTextContent('токен сброшен')
  expect(card).toHaveTextContent('«Подключить WhatsApp»')
  expect(screen.getByRole('listitem', { name: 'Клиника В №8' })).not.toHaveTextContent('токен сброшен')
})

test('номера врачей (V436 бэкенда): врач, клиника, состояние и «Отключить»; счёт клиник за месяц', async () => {
  const line: Schemas['WhatsAppAdminPlatformDoctorLine'] = {
    clinicId: 7, clinicName: 'Клиника Б', doctorId: 70, doctorName: 'Бермет Касымова', wabaId: '881100220033', phoneNumberId: '991100220033',
    displayPhone: '+996 555 220 033', enabled: true, active: true, coexistence: false, tokenInvalid: false, approved: 20, total: 24,
  }
  const sent: unknown[] = []
  server.use(
    http.get('*/api/platform/whatsapp', () => HttpResponse.json({ ...view([clinicB]), doctorLines: [line],
      costs: [{ clinicId: 7, clinicName: 'Клиника Б', total: 12, utility: 10, marketing: 2, som: 17 }] })),
    http.post('*/api/platform/whatsapp/doctor-disconnect', async ({ request }) => {
      sent.push(await request.json())
      return HttpResponse.json(view([clinicB]))
    }),
  )
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderHealth()
  const card = await screen.findByRole('listitem', { name: 'Бермет Касымова · Клиника Б №7' })
  expect(card).toHaveTextContent('работает')
  expect(card).toHaveTextContent('утверждено 20 из 24')
  expect(screen.getByRole('table', { name: 'WhatsApp на сервере' })).toHaveTextContent('Клиника Б №7: 12 (служебных 10, рекламных 2) ≈ 17 сом')
  await user.click(within(card).getByRole('button', { name: 'Отключить' }))
  await waitFor(() => expect(sent).toEqual([{ clinicId: 7, doctorId: 70 }]))
  await waitFor(() => expect(screen.queryByRole('list', { name: 'Номера врачей' })).not.toBeInTheDocument())
  confirm.mockRestore()
})
