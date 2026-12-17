import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { creationOptions, deviceName, fromBase64Url, requestOptions, toBase64Url, UNSUPPORTED } from '../lib/passkey'
import { PasskeySection } from './PasskeySection'

vi.mock('../lib/confirm', async (original) => ({ ...(await original<typeof import('../lib/confirm')>()), ask: vi.fn(() => Promise.resolve(true)) }))

/** Вымышленный запрос сервера (как его отдаёт Yubico: {"publicKey": …}, двоичное — base64url). */
const CREATE = JSON.stringify({ publicKey: {
  rp: { name: 'Tish', id: 'dental.test' }, user: { name: 'Айпери Тестова', displayName: 'Айпери Тестова', id: 'AQID' },
  challenge: 'BAUG', pubKeyCredParams: [{ alg: -7, type: 'public-key' }], excludeCredentials: [{ type: 'public-key', id: 'BwgJ' }],
  authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, attestation: 'none',
} })
const GET = JSON.stringify({ publicKey: { challenge: 'CgsM', rpId: 'dental.test', userVerification: 'required', allowCredentials: [] } })

const bytes = (b: ArrayBuffer) => Array.from(new Uint8Array(b))

/** Браузер с WebAuthn: navigator.credentials отвечает фальшивым ключом. */
function stubWebAuthn() {
  const buf = (...n: number[]) => new Uint8Array(n).buffer
  const credential = {
    id: 'DQ4P', rawId: buf(13, 14, 15), type: 'public-key',
    response: {
      attestationObject: buf(1), clientDataJSON: buf(2), getTransports: () => ['internal'],
      authenticatorData: buf(3), signature: buf(4), userHandle: buf(1, 2, 3),
    },
  }
  const create = vi.fn(() => Promise.resolve(credential))
  const get = vi.fn(() => Promise.resolve(credential))
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { create, get } })
  return { create, get }
}

function keys(body: Schemas['PasskeyControllerKeys']) {
  server.use(http.get('*/api/me/passkeys', () => HttpResponse.json(body)))
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><PasskeySection /></QueryClientProvider>)
}

afterEach(() => {
  vi.unstubAllGlobals()
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: undefined })
})

test('base64url туда и обратно; запросы сервера превращаются в байты для navigator.credentials', () => {
  expect(bytes(fromBase64Url('AQID'))).toEqual([1, 2, 3])
  expect(toBase64Url(new Uint8Array([251, 255]).buffer)).toBe('-_8')
  const create = creationOptions(CREATE).publicKey!
  expect(bytes(create.challenge as ArrayBuffer)).toEqual([4, 5, 6])
  expect(bytes(create.user.id as ArrayBuffer)).toEqual([1, 2, 3])
  expect(bytes(create.excludeCredentials![0]!.id as ArrayBuffer)).toEqual([7, 8, 9])
  expect(bytes(requestOptions(GET).publicKey!.challenge as ArrayBuffer)).toEqual([10, 11, 12])
  expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iPhone')
})

test('«Мой профиль»: добавить этот телефон — палец, название, ключ в списке; удалить — с вопросом', async () => {
  const { create } = stubWebAuthn()
  const list: Schemas['PasskeyControllerKeyView'][] = []
  server.use(http.get('*/api/me/passkeys', () => HttpResponse.json({ enabled: true, keys: list })))
  server.use(http.post('*/api/me/passkeys/options', () => HttpResponse.json({ requestId: 'r-1', options: CREATE })))
  let sent: Record<string, string> = {}
  server.use(http.post('*/api/me/passkeys', async ({ request }) => {
    sent = await request.json() as Record<string, string>
    const key = { id: 5, name: sent.name!, createdAt: '2026-12-17T04:00:00Z', synced: true }
    list.push(key)
    return HttpResponse.json(key)
  }))
  let deleted = 0
  server.use(http.delete('*/api/me/passkeys/5', () => {
    deleted++
    list.pop()
    return new HttpResponse(null, { status: 204 })
  }))
  renderSection()
  await userEvent.click(await screen.findByRole('button', { name: 'Добавить этот телефон / компьютер' }))
  const nameField = screen.getByLabelText('Как назвать это устройство')
  await userEvent.clear(nameField)
  await userEvent.type(nameField, 'Ноутбук на ресепшене')
  await userEvent.click(screen.getByRole('button', { name: 'Добавить' }))
  expect(await screen.findByText('Ноутбук на ресепшене')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Войти по отпечатку / Face ID')
  expect(create).toHaveBeenCalledTimes(1)
  expect(sent.requestId).toBe('r-1')
  expect(sent.name).toBe('Ноутбук на ресепшене')
  expect(JSON.parse(sent.credential!)).toMatchObject({ id: 'DQ4P', rawId: 'DQ4P', response: { attestationObject: 'AQ', clientDataJSON: 'Ag', transports: ['internal'] } })

  const line = screen.getByText('Ноутбук на ресепшене').closest('li')!
  expect(line).toHaveTextContent('есть на других устройствах')
  await userEvent.click(within(line).getByRole('button', { name: 'Удалить' }))
  await waitForSlow(() => expect(deleted).toBe(1))
  await waitForSlow(() => expect(screen.queryByText('Ноутбук на ресепшене')).not.toBeInTheDocument())
})

test('браузер без passkey (или Telegram): ключи видно, добавить — подсказка; сервер не настроен — блока нет', async () => {
  keys({ enabled: true, keys: [{ id: 1, name: 'iPhone', createdAt: '2026-12-01T04:00:00Z', lastUsedAt: '2026-12-16T05:00:00Z', synced: false }] })
  const { unmount } = renderSection()
  expect(await screen.findByText('iPhone')).toBeInTheDocument()
  expect(screen.getByText(UNSUPPORTED)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Добавить/ })).not.toBeInTheDocument()
  unmount()
  keys({ enabled: false, keys: [] })
  renderSection()
  await waitForSlow(() => expect(screen.queryByRole('heading', { name: 'Вход по отпечатку / Face ID' })).not.toBeInTheDocument())
})

function loginBackend(passkeyLogin: boolean) {
  let session = false
  const posted: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => (session ? HttpResponse.json(me) : HttpResponse.json({ detail: 'Войдите' }, { status: 401 }))),
    http.get('*/web/config', () => HttpResponse.json({
      botUsername: 'tish_test_bot', passwordLogin: true, telegramCode: true, telegramLogin: true, mailCode: false, passkeyLogin,
    } satisfies Schemas['WebAuthControllerConfig'])),
    http.post('*/web/login/passkey/options', ({ request }) => {
      expect(request.headers.get('X-Dental-Web')).toBe('1')
      return HttpResponse.json({ requestId: 'r-2', options: GET } satisfies Schemas['PasskeyControllerStarted'])
    }),
    http.post('*/web/login/passkey', async ({ request }) => {
      posted.push(await request.json())
      session = true
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/appointments', () => HttpResponse.json([])),
  )
  window.history.replaceState(null, '', '/login')
  return posted
}

test('страница входа: «Войти по отпечатку / Face ID» → телефон → вход без логина и пароля', async () => {
  const { get } = stubWebAuthn()
  const posted = loginBackend(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Войти по отпечатку \/ Face ID/ }))
  await waitForSlow(() => expect(posted).toHaveLength(1))
  expect(get).toHaveBeenCalledTimes(1)
  const body = posted[0] as { requestId: string; credential: string }
  expect(body.requestId).toBe('r-2')
  expect(JSON.parse(body.credential)).toMatchObject({ response: { authenticatorData: 'Aw', signature: 'BA', userHandle: 'AQID' } })
  await waitForSlow(() => expect(screen.queryByRole('button', { name: /Войти по отпечатку/ })).not.toBeInTheDocument())
})

test('страница входа: кнопки нет, если сервер не настроен или браузер не умеет passkey', async () => {
  loginBackend(true)
  const { unmount } = renderApp()
  expect(await screen.findByRole('button', { name: 'Войти через Telegram' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Войти по отпечатку/ })).not.toBeInTheDocument()
  unmount()
  stubWebAuthn()
  loginBackend(false)
  renderApp()
  expect(await screen.findByRole('button', { name: 'Войти через Telegram' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Войти по отпечатку/ })).not.toBeInTheDocument()
})
