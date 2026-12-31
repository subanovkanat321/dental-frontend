import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/**
 * Каталог /clinics, этап 3а: акции клиник (V283), «✓ Проверена Tish», рассрочка и «📍 Рядом со мной». Клиники и акции —
 * вымышленные.
 */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const clinic = (name: string, extra: Partial<DirectoryClinic> = {}): DirectoryClinic => ({
  name, pageUrl: `/c/${name.toLowerCase()}`, doctors: [{ fullName: `Врач ${name}` }], ...extra,
})

function backend(list: DirectoryClinic[]) {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(list)),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
  )
}

const cards = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

test('акция: бейдж «🎁 Акция», заголовок, условия, срок и промокод — ссылкой с промокодом; фильтр «🎁 Акции» в адресе', async () => {
  backend([
    clinic('Dent'),
    clinic('Smile', { promos: [{ title: 'Первый осмотр бесплатно', terms: 'Для новых пациентов', validUntil: '2026-12-31', code: 'OSMOTR' }] }),
  ])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  expect(screen.getByText('🎁 Акция')).toBeInTheDocument()
  const promo = screen.getByRole('link', { name: /Первый осмотр бесплатно/ })
  expect(promo).toHaveAttribute('href', '/c/smile?from=tish&promo=OSMOTR')
  expect(promo).toHaveTextContent('Для новых пациентов · до 31.12 · промокод OSMOTR')
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: '🎁 Акции' }))
  expect(cards()).toEqual(['Smile'])
  expect(window.location.search).toContain('promo=1')
})

test('«✓ Проверена Tish»: значок с подсказкой и фильтр «✓ Проверенные»', async () => {
  backend([clinic('Dent'), clinic('Smile', { verified: true })])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  expect(screen.getByText('✓ Проверена Tish')).toHaveAttribute('title', 'Лицензию клиники проверила команда Tish')
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: '✓ Проверенные' }))
  expect(cards()).toEqual(['Smile'])
  expect(window.location.search).toContain('verified=1')
})

test('«📍 Рядом со мной»: ближе — выше, «N км от вас», без точки — в конце; где пациент — не в адресе и не в хранилище', async () => {
  const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({ coords: { latitude: 42.8746, longitude: 74.5698 } } as GeolocationPosition))
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })
  const requests: string[] = []
  server.events.on('request:start', ({ request }) => { requests.push(request.url) })
  backend([
    clinic('Far', { lat: 42.8, lon: 74.6, address: 'Далёкая 1' }),
    clinic('NoPoint', { installments: true }),
    clinic('Near', { lat: 42.875, lon: 74.57, installments: true }),
  ])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Far' })
  expect(cards()).toEqual(['Far', 'NoPoint', 'Near'])
  await user.click(screen.getByRole('button', { name: '📍 Рядом со мной' }))
  expect(await screen.findByText(/Ближе — выше/)).toBeInTheDocument()
  expect(cards()).toEqual(['Near', 'Far', 'NoPoint'])
  expect(screen.getByText('100 м от вас')).toBeInTheDocument()
  expect(screen.getByText('8,7 км от вас')).toBeInTheDocument()
  expect(window.location.search).not.toMatch(/42\.8|74\.5/)
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/42\.8|74\.5/)
  expect(requests.some((u) => /42\.87|74\.56/.test(u))).toBe(false)
  // Рассрочка — чип и фильтр
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Рассрочка' }))
  expect(cards()).toEqual(['Near', 'NoPoint'])
  server.events.removeAllListeners()
})

test('геопозицию не дали — понятная подсказка, порядок прежний', async () => {
  Object.defineProperty(navigator, 'geolocation', { configurable: true,
    value: { getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) => fail({ code: 1 } as GeolocationPositionError) } })
  backend([clinic('Far', { lat: 42.8, lon: 74.6 }), clinic('Near', { lat: 42.875, lon: 74.57 })])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Far' })
  await user.click(screen.getByRole('button', { name: '📍 Рядом со мной' }))
  expect(await screen.findByText(/разрешите доступ к геопозиции/)).toBeInTheDocument()
  expect(cards()).toEqual(['Far', 'Near'])
})

test('карточка каталога ведёт на сайт клиники: название, «Сайт клиники →», строка врача (без своей страницы — к врачам клиники)', async () => {
  backend([
    clinic('Dent', { doctors: [{ fullName: 'Асель Демо' }, { fullName: 'Бакыт Демо', pageUrl: '/c/dent/d/1' }] }),
    clinic('Smile'),
  ])
  window.history.replaceState(null, '', '/clinics')
  render(<Directory />)
  const name = await screen.findByRole('heading', { level: 3, name: 'Dent' })
  expect(within(name).getByRole('link', { name: 'Dent' })).toHaveAttribute('href', '/c/dent?from=tish')
  const card = name.closest('article')!
  expect(within(card).getByRole('link', { name: /Сайт клиники/ })).toHaveAttribute('href', '/c/dent?from=tish')
  expect(within(card).getByRole('link', { name: /Асель Демо/ })).toHaveAttribute('href', '/c/dent?from=tish#vrachi')
  expect(within(card).getByRole('link', { name: /Бакыт Демо/ })).toHaveAttribute('href', '/c/dent/d/1?from=tish')
  // Вход для сотрудников — в шапке, без отдельной полосы
  expect(screen.getByRole('link', { name: /Вход в CRM/ })).toHaveAttribute('href', '/login')
})

test('«Подключите Telegram» в каталоге — одной строкой под списком клиник, а не наверху: «Подобрать клинику» первым', async () => {
  backend([clinic('Dent'), clinic('Smile')])
  window.history.replaceState(null, '', '/clinics')
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  const perks = screen.getByRole('complementary', { name: 'Подключите Telegram — так удобнее' })
  expect(perks).toHaveTextContent('Записывались на сайте? В боте нажмите «📱 Поделиться номером» — запись появится в Telegram.')
  expect(within(perks).getByRole('link', { name: 'Подключить Telegram' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/t\.me\//))
  // После карточек клиник в документе
  const lastCard = screen.getByRole('heading', { name: 'Smile' })
  expect(lastCard.compareDocumentPosition(perks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('«🦷 All-on-4»: чип есть, когда хоть одна клиника делает (методика врача или услуга), фильтр — в адресе', async () => {
  backend([clinic('Dent'), clinic('Jaw', { allOn: true })])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: '🦷 All-on-4' }))
  expect(cards()).toEqual(['Jaw'])
  expect(window.location.search).toContain('allOn=1')
})

test('чипа «All-on-4» нет, если ни одна клиника не делает', async () => {
  backend([clinic('Dent'), clinic('Smile')])
  window.history.replaceState(null, '', '/clinics')
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  expect(screen.queryByRole('button', { name: '🦷 All-on-4' })).not.toBeInTheDocument()
})
