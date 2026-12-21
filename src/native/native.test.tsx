import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { Notifications } from '../pwa/Notifications'
import { launchedAsApp, resetPwa } from '../pwa/pwa'
import { pushSupport } from '../pwa/push'
import { server } from '../test/server'
import { isNativeApp, nativePlatform, sameSitePath, startNative } from './native'

/** Подделка @capacitor/push-notifications: разрешение и токен устройства, как их дал бы телефон. */
const push = vi.hoisted(() => {
  const listeners: Record<string, (event: unknown) => void> = {}
  return {
    listeners,
    state: { receive: 'prompt' as string, answer: 'granted' as string },
    checkPermissions: vi.fn(() => Promise.resolve({ receive: push.state.receive })),
    requestPermissions: vi.fn(() => Promise.resolve({ receive: push.state.answer })),
    register: vi.fn(() => {
      queueMicrotask(() => listeners.registration?.({ value: 'fcm-token-of-test-phone-0123456789' }))
      return Promise.resolve()
    }),
    addListener: vi.fn((name: string, fn: (event: unknown) => void) => {
      listeners[name] = fn
      return Promise.resolve({ remove: () => Promise.resolve() })
    }),
  }
})
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }))
// Нативная часть (@capacitor/core) в jsdom подменила бы window.Capacitor своим «веб»-объектом
const nativeStart = vi.hoisted(() => ({ start: vi.fn() }))
vi.mock('./nativeStart', () => nativeStart)

function nativeApp(platform: 'android' | 'ios') {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => platform }
}

function view(patch: Partial<Schemas['PushControllerPushView']> = {}): Schemas['PushControllerPushView'] {
  return { enabled: true, publicKey: 'web-key', channel: 'TELEGRAM', devices: [], noTelegram: false, nativePush: true, nativePushIos: true, ...patch }
}

function renderBlock() {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}><Notifications /></QueryClientProvider>)
}

beforeEach(() => {
  resetPwa()
  push.state.receive = 'prompt'
  push.state.answer = 'granted'
})
afterEach(() => {
  Reflect.deleteProperty(window, 'Capacitor')
  localStorage.clear()
  document.documentElement.classList.remove('native-app')
  vi.clearAllMocks()
})

test('браузер — не приложение; в приложении — платформа, «установлено», без входа — главная, а не вход', () => {
  expect(isNativeApp()).toBe(false)
  expect(nativePlatform()).toBeNull()
  nativeApp('android')
  expect(isNativeApp()).toBe(true)
  expect(nativePlatform()).toBe('android')
  expect(launchedAsApp('?source=pwa')).toBe(false)
  expect(pushSupport()).toBe('native')
})

test('iPhone-приложение: «В приложение» — токен Apple уходит на сервер с платформой IOS (ключ Apple на сервере есть)', async () => {
  nativeApp('ios')
  expect(pushSupport()).toBe('native')
  const bodies: unknown[] = []
  server.use(
    http.get('*/api/push', () => HttpResponse.json(view({ nativePush: false, nativePushIos: true }))),
    http.post('*/api/push/app-token', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view({ nativePush: false, nativePushIos: true, devices: ['Приложение · iPhone'] }))
    }),
    http.put('*/api/push/channel', async ({ request }) => {
      bodies.push(await request.json())
      push.state.receive = 'granted'
      return HttpResponse.json(view({ nativePush: false, nativePushIos: true, channel: 'APP', devices: ['Приложение · iPhone'] }))
    }),
  )
  renderBlock()
  await userEvent.click(await screen.findByRole('button', { name: 'В приложение' }))
  await waitFor(() => expect(bodies).toEqual([
    { token: 'fcm-token-of-test-phone-0123456789', platform: 'IOS' },
    { channel: 'APP' },
  ]))
})

test('iPhone-приложение: ключа Apple нет (есть только Firebase) — уведомления в Telegram, включить нельзя', async () => {
  nativeApp('ios')
  server.use(http.get('*/api/push', () => HttpResponse.json(view({ nativePush: true, nativePushIos: false }))))
  renderBlock()
  expect(await screen.findByText(/в установленное приложение здесь пока не включены/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'В приложение' })).toBeNull()
})

test('ссылки: свой сайт — путь внутри приложения, чужой — мимо', () => {
  const origin = 'https://tish.kg'
  expect(sameSitePath('https://tish.kg/c/aktish?from=wa#top', origin)).toBe('/c/aktish?from=wa#top')
  expect(sameSitePath('/?appointment=5', origin)).toBe('/?appointment=5')
  expect(sameSitePath('https://wa.me/996555000000', origin)).toBeNull()
  expect(sameSitePath('http://tish.kg/', origin)).toBeNull()
  expect(sameSitePath('https://tish.kg.evil.example/', origin)).toBeNull()
})

test('запуск в приложении: страница между системными полосами (без viewport-fit=cover)', async () => {
  const meta = document.createElement('meta')
  meta.name = 'viewport'
  meta.content = 'width=device-width, initial-scale=1.0, viewport-fit=cover'
  document.head.append(meta)
  try {
    startNative()
    expect(meta.content).toContain('viewport-fit=cover')
    nativeApp('android')
    startNative()
    expect(meta.content).toBe('width=device-width, initial-scale=1.0')
    expect(document.documentElement).toHaveClass('native-app')
    await waitFor(() => expect(nativeStart.start).toHaveBeenCalledOnce())
  } finally {
    meta.remove()
  }
})

test('Android-приложение: «В приложение» — разрешение телефона, токен на сервер, канал APP, «Работает ✓»', async () => {
  nativeApp('android')
  const bodies: unknown[] = []
  server.use(
    http.get('*/api/push', () => HttpResponse.json(view())),
    http.post('*/api/push/app-token', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view({ devices: ['Приложение · Android'] }))
    }),
    http.put('*/api/push/channel', async ({ request }) => {
      bodies.push(await request.json())
      push.state.receive = 'granted'
      return HttpResponse.json(view({ channel: 'APP', devices: ['Приложение · Android'] }))
    }),
  )
  renderBlock()
  await userEvent.click(await screen.findByRole('button', { name: 'В приложение' }))
  await waitFor(() => expect(bodies).toEqual([
    { token: 'fcm-token-of-test-phone-0123456789', platform: 'ANDROID' },
    { channel: 'APP' },
  ]))
  expect(push.requestPermissions).toHaveBeenCalled()
  expect(await screen.findByText(/Работает ✓/)).toBeInTheDocument()
  // Метка «подключено» — не токен и не ПДн
  expect(localStorage.getItem('tish.app.push')).toBe('1')
  expect(JSON.stringify(localStorage)).not.toContain('fcm-token')
})

test('Android-приложение: запретили уведомления — как разрешить в телефоне; токен не уходит', async () => {
  nativeApp('android')
  push.state.answer = 'denied'
  const sent = vi.fn()
  server.use(
    http.get('*/api/push', () => HttpResponse.json(view())),
    http.post('*/api/push/app-token', () => { sent(); return HttpResponse.json(view()) }),
  )
  renderBlock()
  await userEvent.click(await screen.findByRole('button', { name: 'В приложение' }))
  expect(await screen.findByText(/запрещены в телефоне/)).toBeInTheDocument()
  expect(push.register).not.toHaveBeenCalled()
  expect(sent).not.toHaveBeenCalled()
})

test('ключа FCM на сервере нет — в приложении выбора нет, всё в Telegram', async () => {
  nativeApp('android')
  server.use(http.get('*/api/push', () => HttpResponse.json(view({ nativePush: false }))))
  renderBlock()
  expect(await screen.findByText(/пока не включены/)).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Куда присылать уведомления' })).not.toBeInTheDocument()
})
