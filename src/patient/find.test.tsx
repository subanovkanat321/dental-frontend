import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/**
 * «🔎 Найти врача» в Mini App (этап 2а, п. 6): «Свободно сегодня» с записью внутри Telegram, поиск по услуге и цене,
 * фильтры, нижние вкладки. Клиники, врачи и цены — вымышленные.
 */
type Me = Schemas['BookingViewsMe']

// Рисунок карты (canvas) в тестах пустой: проверяем метки и карточки
vi.mock('protomaps-leaflet', async (original) => {
  const L = await import('leaflet')
  return { ...(await original<object>()), leafletLayer: () => L.layerGroup() }
})

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

const TOMORROW = addDays(todayIn(), 1)
/** Завтра 10:00 по Бишкеку (UTC+6) */
const AT = `${TOMORROW}T04:00:00Z`

const me = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Бакыт Маматов', active: true, telegramLinked: false }, { id: 2, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Первичная консультация', durationMinutes: 30, priceSom: 500, active: true },
    { id: 6, name: 'Чистка', durationMinutes: 60, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', code: 'test01', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

const CHOICES: Schemas['ClinicLinksChoice'][] = [
  { id: 1, name: 'Стоматология «Тест»', address: 'ул. Тестовая 1', city: 'Бишкек', code: 'test01' },
  { id: 3, name: 'Улыбка', address: 'ул. Ленина 1', city: 'Ош', code: 'smile3' },
  { id: 4, name: 'Ак-Тиш', address: 'Манаса 2', city: 'Бишкек', code: 'aktish' },
]

const CATALOG: Schemas['DirectoryControllerClinic'][] = [
  { name: 'Стоматология «Тест»', pageUrl: '/c/test01', doctors: [{ fullName: 'Бакыт Маматов' }],
    services: [{ name: 'Удаление зуба', priceSom: 3000, group: 'SURGERY', topics: [] }], openNow: true, weekends: false, kids: false },
  { name: 'Улыбка', pageUrl: '/c/smile3', doctors: [{ fullName: 'Айгерим Садыкова' }, { fullName: 'Нурлан Т.' }, { fullName: 'Эрмек А.' }],
    services: [{ name: 'Удаление зуба мудрости', priceSom: 1500, group: 'SURGERY', topics: [] }, { name: 'Осмотр ребёнка', group: 'KIDS', topics: [] }],
    openNow: false, weekends: true, kids: true },
  { name: 'Ак-Тиш', pageUrl: '/c/aktish', doctors: [], services: [{ name: 'Установка импланта', priceSom: 40000, group: 'IMPLANTS', topics: [] }],
    openNow: true, weekends: false, kids: false },
]

const WINDOW: Schemas['FreeTodayWindow'] = {
  startAt: AT, clinicName: 'Улыбка', address: 'ул. Ленина 1', city: 'Ош', doctorName: 'Айгерим Садыкова', serviceName: 'Первичная консультация',
  durationMinutes: 30, priceSom: 500, pageUrl: '/c/smile3', bookingUrl: `/c/smile3?service=5&doctor=2&at=${AT}#book`,
  clinicCode: 'smile3', doctorId: 2, serviceTypeId: 5,
}

function backend(start: Me, windows: Schemas['FreeTodayWindow'][] = [WINDOW]) {
  const chosen: unknown[] = []
  let current = start
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(current)),
    http.get('*/api/patient/clinics', () => HttpResponse.json(CHOICES)),
    http.get('*/web/clinics', () => HttpResponse.json(CATALOG)),
    http.get('*/web/free-today', () => HttpResponse.json(windows)),
    http.put('*/api/patient/clinic', async ({ request }) => {
      const body = await request.json() as { clinicId: number }
      chosen.push(body)
      const c = CHOICES.find((x) => x.id === body.clinicId)!
      current = { ...current, clinicChoices: [], clinic: { ...current.clinic!, brandName: c.name, code: c.code } }
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/patient/free-days', () => HttpResponse.json([TOMORROW])),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [AT], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  return chosen
}

test('кнопка бота ?screen=find: «Свободно сегодня» — запись внутри Mini App сразу на шаге «Контакты» в той клинике', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  const chosen = backend(me())
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  const free = await screen.findByRole('region', { name: /Болит зуб\? Свободно сегодня/ })
  expect(within(free).getByText('Завтра')).toBeInTheDocument()
  expect(within(free).getByText('10:00')).toBeInTheDocument()
  await user.click(within(free).getByRole('button', { name: 'Записаться: Завтра 10:00, Улыбка' }))
  await waitForSlow(() => expect(chosen).toEqual([{ clinicId: 3 }]))
  // Мастер — сразу «Контакты»: услуга, врач и время уже выбраны
  const summary = await screen.findByRole('region', { name: 'Ваша запись' })
  expect(within(summary).getByText('Первичная консультация')).toBeInTheDocument()
  expect(within(summary).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(summary).getByText('10:00')).toBeInTheDocument()
})

test('поиск по услуге: цена «от», дешевле — выше, «до 2 000 сом» и «Детский врач»; «Записаться» выбирает клинику', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  const chosen = backend(me(), [])
  const user = userEvent.setup()
  renderApp()
  await user.type(await screen.findByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'удаление')
  const cards = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  // Ак-Тиш без удаления — не подходит; Улыбка дешевле — первой
  expect(cards()).toEqual(['Улыбка', 'Стоматология «Тест»'])
  expect(screen.getByText(/^от 1\s500 сом$/)).toBeInTheDocument()
  await user.click(within(screen.getByRole('group', { name: 'Цена' })).getByRole('button', { name: /до 2\s000 сом/ }))
  expect(cards()).toEqual(['Улыбка'])
  await user.click(within(screen.getByRole('group', { name: 'Цена' })).getByRole('button', { name: 'Любая' }))
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Детский врач' }))
  expect(cards()).toEqual(['Улыбка'])
  // Врачи — два имени и «ещё»
  expect(screen.getByText('Айгерим Садыкова, Нурлан Т. + ещё 1')).toBeInTheDocument()
  // Текущая клиника — отмечена
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Детский врач' }))
  expect(screen.getByText('вы записываетесь сюда')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Записаться: Улыбка' }))
  await waitForSlow(() => expect(chosen).toEqual([{ clinicId: 3 }]))
  // Запись с нуля — первый шаг «Что вас беспокоит?» (консультация и чистка есть в прайсе)
  expect(await screen.findByRole('heading', { name: 'Что вас беспокоит?' })).toBeInTheDocument()
})

test('пришёл в бот без ссылки клиники — сразу поиск; «Главная», «Приёмы» и «＋» тоже ведут искать, а не записывают куда попало', async () => {
  fakeTelegram()
  backend(me({ clinicChoices: CHOICES }), [])
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  const tabs = screen.getByRole('navigation', { name: 'Разделы' })
  await user.click(within(tabs).getByRole('link', { name: 'Главная' }))
  await user.click(within(await screen.findByRole('region', { name: 'Записей пока нет' })).getByRole('button', { name: 'Найти стоматолога' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  await user.click(within(tabs).getByRole('link', { name: 'Приёмы' }))
  await user.click(await screen.findByRole('button', { name: 'Найти стоматолога' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  await user.click(within(tabs).getByRole('link', { name: 'Главная' }))
  await user.click(within(tabs).getByRole('link', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
})

test('поиск из «Клиник и врачей»: «Назад» — туда же; раздел подсвечен', async () => {
  fakeTelegram()
  const booking = { id: 9, startAt: AT, status: 'SCHEDULED', doctorId: 1, serviceName: 'Чистка', patientId: 0, self: true, waiting: false } satisfies Schemas['BookingViewsBooking']
  backend(me({ booking, bookings: [booking] }), [])
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Ваш ближайший приём' })).toBeInTheDocument()
  const tabs = screen.getByRole('navigation', { name: 'Разделы' })
  await user.click(within(tabs).getByRole('link', { name: 'Ещё' }))
  await user.click(await screen.findByRole('link', { name: /^Клиники и врачи/ }))
  await user.click(await screen.findByRole('button', { name: /^Найти врача/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  expect(within(tabs).getByRole('link', { name: 'Ещё' })).toHaveAttribute('aria-current', 'page')
  await user.click(screen.getByRole('button', { name: 'Назад' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Клиники и врачи' })).toBeInTheDocument()
})

test('кыргызча: вкладки, «Свободно сегодня» и поиск', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  backend(me({ lang: 'ky' }))
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Тиш дарыгерин табуу' })).toBeInTheDocument()
  const tabs = screen.getByRole('navigation', { name: 'Бөлүмдөр' })
  expect(within(tabs).getAllByRole('link').map((a) => a.getAttribute('aria-label') ?? a.textContent)).toEqual(['Башкы бет', 'Кабылдоо', 'Жазылуу', 'Үй-бүлө', 'Дагы'])
  const free = await screen.findByRole('region', { name: /Тиш ооруйбу\? Бүгүн бош убакыт/ })
  expect(within(free).getByText('Эртең')).toBeInTheDocument()
  expect(within(free).getByText(/500 сомдон баштап/)).toBeInTheDocument()
  expect(screen.getByRole('searchbox', { name: 'Клиника, дарыгер, дарек же кызмат' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Жазылуу: Улыбка' })).toBeInTheDocument()
})

test('этап 3а: акция клиники — бейдж и строка, фильтр «Акции»', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  backend(me(), [])
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CATALOG.map((c) => (c.pageUrl === '/c/aktish'
    ? { ...c, promos: [{ title: 'Детский осмотр перед школой −20%', validUntil: '2026-12-31', code: 'SCHOOL' }] } : c)))))
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('heading', { name: 'Ак-Тиш' })
  expect(screen.getByText('Детский осмотр перед школой −20%', { exact: false })).toBeInTheDocument()
  expect(screen.getByText('до 31.12 · промокод SCHOOL')).toBeInTheDocument()
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Акции' }))
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Ак-Тиш'])
})

test('этап 3а: «Рядом со мной» — геопозиция Telegram, ближе — выше; чип «Рассрочка»', async () => {
  fakeTelegram()
  const lm = { isInited: false, init: (cb?: () => void) => { lm.isInited = true; cb?.() },
    getLocation: (cb: (d: { latitude: number; longitude: number } | null) => void) => cb({ latitude: 40.53, longitude: 72.8 }) }
  window.Telegram!.WebApp!.LocationManager = lm
  window.history.replaceState(null, '', '/?screen=find')
  backend(me(), [])
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CATALOG.map((c) => c.pageUrl === '/c/smile3'
    ? { ...c, lat: 40.528, lon: 72.798, installments: true } : c.pageUrl === '/c/test01' ? { ...c, lat: 42.87, lon: 74.6 } : c))))
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('heading', { name: 'Ак-Тиш' })
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Рядом со мной' }))
  await waitForSlow(() => expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Улыбка', 'Стоматология «Тест»', 'Ак-Тиш']))
  expect(screen.getByText('300 м от вас')).toBeInTheDocument()
  expect(screen.getAllByText('Рассрочка')).toHaveLength(2)
})

test('«На карте»: метка клиники открывает её карточку с записью; без точки клиники на карте нет', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(380)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
  const chosen = backend(me(), [])
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CATALOG.map((c) => (c.pageUrl === '/c/smile3' ? { ...c, lat: 40.528, lon: 72.798 } : c)))))
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('heading', { name: 'Ак-Тиш' })
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'На карте' }))
  const map = await screen.findByRole('region', { name: 'Карта' })
  await waitForSlow(() => {
    fireEvent.click(within(map).getByRole('button', { name: 'Улыбка' }), { detail: 2 })
    expect(within(map).getByRole('region', { name: 'Улыбка' })).toBeInTheDocument()
  })
  expect(within(map).queryByRole('button', { name: 'Ак-Тиш' })).not.toBeInTheDocument()
  await user.click(within(map).getByRole('button', { name: 'Записаться: Улыбка' }))
  await waitForSlow(() => expect(chosen).toEqual([{ clinicId: 3 }]))
  vi.restoreAllMocks()
})

test('«О клинике» в поиске раскрывается и сворачивается', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  backend(me())
  server.use(http.get('*/web/clinic', () => HttpResponse.json({ name: 'Улыбка', instagram: '@ulybka_test', doctors: [], services: [], photos: [], reviews: [], works: [], awards: [] })))
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })
  const buttons = await screen.findAllByRole('button', { name: 'О клинике' })
  await user.click(buttons[0]!)
  expect(await screen.findByRole('button', { name: 'Свернуть' })).toHaveAttribute('aria-expanded', 'true')
  // Настоящие ссылки: откроются, даже если Telegram не слышит команд страницы (владелец 2026-12-28)
  expect(await screen.findByRole('link', { name: 'Сайт клиники' })).toHaveAttribute('href', `${window.location.origin}/c/test01`)
  expect(screen.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/ulybka_test')
  await user.click(screen.getByRole('button', { name: 'Свернуть' }))
  expect(screen.queryByRole('button', { name: 'Свернуть' })).toBeNull()
})
