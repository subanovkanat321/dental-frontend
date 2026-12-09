import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { createQueryClient } from '../../api/queryClient'
import { rememberLaunch } from '../../lib/deepLink'
import { addDays, slotInstant, todayIn } from '../../lib/time'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { Cabinet } from './Cabinet'

/**
 * «Мой кабинет» (/me, ADR 0011 бэкенда, дополнение): ссылка из бота /me#t=… — секрет сразу снят с адреса и обменян на
 * сессию; повторная ссылка — «Ссылка устарела» с кнопкой в бота; в Telegram — сразу кабинет (?screen=cabinet). Люди и
 * клиники вымышленные.
 */
type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd'

const me = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }], services: [],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false,
    ownHours: false, recallMonths: 6, phones: ['996555123456'], whatsappPhone: '996555123456' },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false, patientLogin: true,
  ...extra,
})

const smile = (): Smile => ({
  reminders: false,
  clinics: [
    { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, code: 'test01', phones: ['996555123456'], address: 'Бишкек, Чуй 1',
      upcoming: [{ id: 30, startAt: slotInstant(addDays(todayIn(), 3), 600), serviceName: 'Осмотр', doctorName: 'Айгерим Садыкова', status: 'SCHEDULED',
        patientName: 'Жылдыз Тестова', self: true }],
      visits: [{ id: 21, startAt: '2026-09-30T06:00:00Z', serviceName: 'Лечение кариеса', doctorName: 'Айгерим Садыкова', patientName: 'Айсулуу Тестова',
        self: false, teeth: [{ number: 75, state: 'FILLING' }] }] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: false, upcoming: [],
      visits: [{ id: 11, startAt: '2025-11-30T06:00:00Z', serviceName: 'Пломба', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
        report: 'Не ешьте 2 часа.', teeth: [{ number: 36, state: 'FILLING' }, { number: 16, state: 'CARIES' }] }] },
  ],
  checkups: [{ self: true, lastVisit: '2025-11-30T06:00:00Z', clinicId: 2, clinicName: 'Улыбка Б', months: 6, dueOn: '2026-05-30', state: 'DUE', canBook: false, current: false }],
})

const plan: Schemas['PlanOffersPatientPlan'] = {
  id: 7, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Садыкова', sentAt: '2026-11-20T06:00:00Z', totalSom: 18500,
  stages: [{ stage: 1, totalSom: 6500, items: [{ tooth: 16, title: 'Лечение кариеса', priceSom: 6500 }] },
    { stage: 2, totalSom: 12000, items: [{ tooth: 36, title: 'Коронка', priceSom: 12000 }] }],
}

function patientData() {
  server.use(
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
    http.get('*/api/patient/bonuses', () => HttpResponse.json([{ clinicId: 1, clinicName: 'Стоматология «Тест»', balanceSom: 1200, spendPercent: 20, cardId: 5 }] satisfies Schemas['CashbackBalance'][])),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  rememberLaunch('')
  delete window.Telegram
})

test('ссылка из бота: секрет сразу уходит из адреса и телом POST меняется на сессию — открывается кабинет', async () => {
  window.history.replaceState(null, '', `/me#t=${TOKEN}`)
  let entered = false
  let sent: { token?: string } | null = null
  let header: string | null = null
  patientData()
  server.use(
    http.get('*/api/patient/me', () => (entered ? HttpResponse.json(me()) : HttpResponse.json({ detail: 'Войдите' }, { status: 401 }))),
    http.post('*/web/login/patient/link', async ({ request }) => {
      header = request.headers.get('X-Dental-Web')
      sent = await request.json() as { token?: string }
      entered = true
      return HttpResponse.json({ state: 'done' } satisfies Schemas['CabinetLinkControllerEntered'])
    }),
  )
  renderApp()
  // Секрета в адресе уже нет — ни в истории, ни в закладке
  expect(window.location.hash).toBe('')
  expect(window.location.pathname).toBe('/me')
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Жылдыз' })).toBeInTheDocument()
  expect(sent).toEqual({ token: TOKEN })
  expect(header).toBe('1')

  const next = await screen.findByRole('region', { name: 'Ближайшая запись' })
  expect(within(next).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(next).getByRole('button', { name: 'Перенести' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Написать в WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/996555123456')
  expect(screen.getByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555123456')

  // Где лечился: обе клиники, у первой — сайт /c/<код>
  const clinics = await screen.findByRole('region', { name: 'Где я лечился' })
  expect(within(clinics).getByRole('heading', { name: 'Улыбка Б' })).toBeInTheDocument()
  expect(within(clinics).getByRole('link', { name: 'Сайт клиники' })).toHaveAttribute('href', '/c/test01')

  // Лента: годы, зубы визита, рекомендации — по нажатию
  const history = screen.getByRole('region', { name: 'Лечение по датам' })
  expect(within(history).getByRole('region', { name: '2025' })).toBeInTheDocument()
  expect(within(history).getByTitle('36 — пломба')).toBeInTheDocument()
  expect(within(history).getByTitle('16 — кариес')).toBeInTheDocument()
  expect(within(history).queryByText('Не ешьте 2 часа.')).not.toBeInTheDocument()
  await userEvent.click(within(history).getByRole('button', { name: /Рекомендации после приёма/ }))
  expect(within(history).getByText('Не ешьте 2 часа.')).toBeInTheDocument()

  // План: этапы и итог с сервера; бонусы; профосмотр
  const planBand = await screen.findByRole('region', { name: 'Мой план лечения' })
  expect(within(planBand).getByText('18 500 сом')).toBeInTheDocument()
  expect(within(planBand).getByText('Этап 2')).toBeInTheDocument()
  expect(screen.getByText('Пора на профилактический осмотр')).toBeInTheDocument()
  expect(screen.getAllByText('1 200 сом').length).toBeGreaterThan(0)
})

test('ссылку уже использовали — «Ссылка устарела» и кнопка в бота за новой', async () => {
  window.history.replaceState(null, '', `/me#t=${TOKEN.replace('A', 'Z')}`)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 })),
    http.post('*/web/login/patient/link', () => HttpResponse.json({ detail: 'Ссылка устарела', code: 'link-expired' }, { status: 410 })),
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot', passwordLogin: true, telegramCode: false, telegramLogin: true, mailCode: false })),
  )
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Ссылка устарела' })).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: 'Открыть бота Tish' })).toHaveAttribute('href', 'https://t.me/tish_test_bot?start=cabinet')
  expect(screen.getByRole('link', { name: 'Войти через Telegram' })).toHaveAttribute('href', '/my')
  expect(window.location.hash).toBe('')
})

test('в Telegram (кнопка «🌐 Мой кабинет») — сразу кабинет; семья: выбрать ребёнка — только её визиты', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  window.history.replaceState(null, '', '/?screen=cabinet')
  patientData()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me({ patientLogin: undefined }))))
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Жылдыз' })).toBeInTheDocument()
  const history = await screen.findByRole('region', { name: 'Лечение по датам' })
  expect(within(history).getByText(/Пломба/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: /Айсулуу/ }))
  expect(within(history).queryByText(/Пломба/)).not.toBeInTheDocument()
  expect(within(history).getByText(/Лечение кариеса/)).toBeInTheDocument()
  expect(within(history).getByTitle('75 — пломба')).toBeInTheDocument()
  // Выйти — только у входа на сайте; в Telegram не нужно
  expect(screen.queryByRole('button', { name: 'Выйти из кабинета' })).not.toBeInTheDocument()
})

test('по-кыргызски', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me({ lang: 'ky' }))))
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Саламатсызбы, Жылдыз' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Кайда дарыландым' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Кабинеттен чыгуу' })).toBeInTheDocument()
})

test('/me без входа и без ссылки — подсказка открыть кабинет из бота', async () => {
  window.history.replaceState(null, '', '/me')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 })),
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot', passwordLogin: true, telegramCode: false, telegramLogin: true, mailCode: false })),
  )
  renderApp()
  expect(await screen.findByText(/напишите боту \/cabinet/)).toBeInTheDocument()
})

test('кабинет и экраны Mini App держат «Мою улыбку» под одним ключом кэша: одно чтение, одна инвалидация', async () => {
  patientData()
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><Cabinet me={me()} onOpenApp={() => {}} /></QueryClientProvider>)
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Жылдыз' })).toBeInTheDocument()
  // Тот же ключ, что у SmileScreen, TeethScreen, ForYou («Перенести», «План» из кабинета открывают их без нового запроса)
  await waitFor(() => expect(client.getQueryData(['patient-smile'])).toBeTruthy())
  expect(client.getQueryData(['smile'])).toBeUndefined()
})

test('«Выйти везде»: после подтверждения сервер гасит все входы в кабинет, браузер — на страницу входа', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  let header: string | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.post('*/api/patient/logout-all', ({ request }) => {
      header = request.headers.get('X-Dental-Web')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const assign = vi.fn()
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  renderApp()
  const button = await screen.findByRole('button', { name: /Выйти везде/ })
  expect(screen.getByText(/во всех браузерах и в приложении Tish — если открывали/)).toBeInTheDocument()
  await userEvent.click(button)
  expect(header).toBeNull()
  await userEvent.click(button)
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/me'))
  expect(header).toBe('1')
  expect(confirm).toHaveBeenCalledTimes(2)
  vi.restoreAllMocks()
})

test('«Выйти везде» в Telegram: гаснут входы в браузерах, сам кабинет в Telegram остаётся — «Готово»', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  window.history.replaceState(null, '', '/?screen=cabinet')
  patientData()
  let called = false
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me({ patientLogin: undefined }))),
    http.post('*/api/patient/logout-all', () => { called = true; return new HttpResponse(null, { status: 204 }) }),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Выйти везде/ }))
  expect(await screen.findByText('Готово: кабинет закрыт во всех браузерах и в приложении.')).toBeInTheDocument()
  expect(called).toBe(true)
  vi.restoreAllMocks()
})
