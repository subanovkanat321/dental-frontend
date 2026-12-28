import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { resetPwa } from '../pwa/pwa'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { translator } from './i18n'
import { PatientPushCard } from './PatientPushCard'

type View = Schemas['PatientPushControllerPatientPushView']
type Me = Schemas['BookingViewsMe']

const KEY = 'BGPO-R-ciwlxnqDnJWaznK5snQSloWYBJEpgAE5J7H-N3Xtci0o0TJcaK8I5Z4dDmH3rbvyFmz7YgEG2k3eG9Z4'
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/patient-device'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const view = (patch: Partial<View> = {}): View => ({ enabled: true, publicKey: KEY, nativePush: false, nativePushIos: false, here: false, ...patch })

function subscription() {
  return {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'BPd-key', auth: 'auth-secret' } }),
    unsubscribe: vi.fn(() => Promise.resolve(true)),
  }
}

/** Браузер с push (подделки на время теста): разрешение, service worker и его pushManager. */
function pushBrowser({ answer = 'granted', subscribed = false }: { answer?: NotificationPermission; subscribed?: boolean } = {}) {
  const requestPermission = vi.fn(() => Promise.resolve(answer))
  vi.stubGlobal('Notification', { permission: 'default', requestPermission })
  vi.stubGlobal('PushManager', function PushManager() {})
  let current = subscribed ? subscription() : null
  const subscribe = vi.fn(() => { current = subscription(); return Promise.resolve(current) })
  const pushManager = { subscribe, getSubscription: vi.fn(() => Promise.resolve(current)) }
  const registration = { pushManager }
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve(registration), getRegistration: () => Promise.resolve(registration) },
    configurable: true,
  })
  return { requestPermission, subscribe, current: () => current }
}

/** Фальшивый бэкенд /api/patient/push/*: помнит, подписано ли устройство, и пишет, что пришло. */
function backend(initial: Partial<View> = {}) {
  let here = initial.here ?? false
  const calls: { path: string; body: unknown }[] = []
  const handle = (path: string, next: (body: Record<string, unknown>) => boolean) =>
    http.post(`*/api/patient/push/${path}`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      calls.push({ path, body })
      here = next(body)
      return HttpResponse.json(view({ ...initial, here }))
    })
  server.use(
    handle('status', () => here),
    handle('subscribe', () => true),
    handle('unsubscribe', () => false),
  )
  return calls
}

function renderCard(lang: 'ru' | 'ky' = 'ru', patientLogin = true) {
  return render(<div className="patient"><PatientPushCard t={translator(lang)} patientLogin={patientLogin} /></div>)
}

beforeEach(() => resetPwa())
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete window.Telegram
  Reflect.deleteProperty(navigator, 'serviceWorker')
  window.history.replaceState(null, '', '/')
})

test('выключено: подсказка и «Включить уведомления» — разрешение, подписка ключом сервера, «включены»; «Выключить» — только на сервере', async () => {
  const browser = pushBrowser()
  const calls = backend()
  renderCard()
  const card = await screen.findByRole('region', { name: 'Уведомления о записи' })
  expect(card).toHaveTextContent('запись подтвердили или изменили')
  // Состояние спрашивается POST-ом: адрес подписки — не в URL
  expect(calls[0]).toEqual({ path: 'status', body: {} })

  await userEvent.click(within(card).getByRole('button', { name: 'Включить уведомления' }))
  expect(browser.requestPermission).toHaveBeenCalled()
  expect(browser.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
  expect(await screen.findByRole('status')).toHaveTextContent('Уведомления о записи включены на этом устройстве')
  expect(calls.at(-1)).toEqual({ path: 'subscribe', body: { endpoint: ENDPOINT, p256dh: 'BPd-key', auth: 'auth-secret' } })

  const live = browser.current()
  await userEvent.click(screen.getByRole('button', { name: 'Выключить уведомления' }))
  expect(await screen.findByRole('button', { name: 'Включить уведомления' })).toBeInTheDocument()
  expect(calls.at(-1)).toEqual({ path: 'unsubscribe', body: { endpoint: ENDPOINT } })
  // Подписку у браузера не трогаем: в этом же браузере её может держать CRM сотрудника
  expect(live?.unsubscribe).not.toHaveBeenCalled()
})

test('это устройство уже подписано — сразу «включены»', async () => {
  pushBrowser({ subscribed: true })
  const calls = backend({ here: true })
  renderCard()
  expect(await screen.findByRole('status')).toHaveTextContent('включены')
  expect(calls[0]).toEqual({ path: 'status', body: { endpoint: ENDPOINT } })
})

test('разрешение запрещено — как разрешить; на сервер ничего не уходит', async () => {
  const browser = pushBrowser({ answer: 'denied' })
  const calls = backend()
  renderCard()
  await userEvent.click(await screen.findByRole('button', { name: 'Включить уведомления' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Разрешите их для tish.kg')
  expect(browser.subscribe).not.toHaveBeenCalled()
  expect(calls.map((c) => c.path)).toEqual(['status'])
})

test('на сервере уведомления не включены — карточки нет', async () => {
  pushBrowser()
  const calls = backend({ enabled: false, publicKey: undefined })
  const { container } = renderCard()
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(container.querySelector('.push-card')).toBeNull()
})

test('в Telegram Mini App и без входа на сайте — карточки нет (пишет бот), сервер не спрашиваем', async () => {
  pushBrowser()
  const calls = backend()
  window.Telegram = { WebApp: { initData: 'query_id=1' } } as unknown as typeof window.Telegram
  const { container, unmount } = renderCard()
  expect(container.querySelector('.push-card')).toBeNull()
  unmount()
  delete window.Telegram
  const other = renderCard('ru', false)
  expect(other.container.querySelector('.push-card')).toBeNull()
  await new Promise((r) => setTimeout(r, 20))
  expect(calls).toEqual([])
})

test('iPhone в Safari — как добавить на экран «Домой», iOS 16.4+ (кнопки нет)', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
  renderCard()
  const card = screen.getByRole('region', { name: 'Уведомления о записи' })
  expect(card).toHaveTextContent('«Поделиться» → «На экран Домой»')
  expect(card).toHaveTextContent('iOS 16.4 и новее')
  expect(within(card).queryByRole('button')).not.toBeInTheDocument()
})

test('по-кыргызски', async () => {
  pushBrowser()
  backend()
  renderCard('ky')
  expect(await screen.findByRole('button', { name: 'Билдирмелерди күйгүзүү' })).toBeInTheDocument()
})

const patient = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, category: 'Терапия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек, Шевченко 6', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

test('«Выйти» на сайте сначала отключает уведомления этого устройства, потом гасит сессию', async () => {
  pushBrowser({ subscribed: true })
  const calls = backend({ here: true })
  const order: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.post('*/web/logout', () => { order.push('logout'); return new HttpResponse(null, { status: 204 }) }),
  )
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign, reload: vi.fn() })
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('link', { name: 'Профиль' }))
  await user.click(await screen.findByRole('button', { name: 'Выйти' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Выйти' }))
  await waitForSlow(() => expect(assign).toHaveBeenCalledWith('/my'))
  expect(calls.filter((c) => c.path === 'unsubscribe')).toEqual([{ path: 'unsubscribe', body: { endpoint: ENDPOINT } }])
  expect(order).toEqual(['logout'])
})
