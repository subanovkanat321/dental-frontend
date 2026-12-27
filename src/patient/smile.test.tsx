import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Моя улыбка»: визиты во всех клиниках, профосмотр семьи, напоминание по согласию, запись в другую клинику.
 * Люди и клиники вымышленные.
 */
type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
})

const me = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова', phone: '996700112233',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false,
  ...extra,
})

const smile = (extra: Partial<Smile> = {}): Smile => ({
  reminders: false,
  clinics: [
    { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true,
      upcoming: [{ id: 30, startAt: slotInstant(addDays(todayIn(), 3), 600), serviceName: 'Осмотр', doctorName: 'Айгерим Садыкова',
        status: 'SCHEDULED', patientName: 'Айсулуу Тестова', self: false }],
      visits: [{ id: 21, canRate: false, startAt: '2026-09-30T06:00:00Z', serviceName: 'Осмотр', doctorName: 'Айгерим Садыкова', patientName: 'Айсулуу Тестова', self: false }] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: true, upcoming: [],
      visits: [{ id: 11, canRate: false, startAt: '2025-11-30T06:00:00Z', serviceName: 'Чистка', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
        report: 'Сделали профессиональную чистку. Чистите зубы дважды в день.' }] },
  ],
  checkups: [
    { self: true, lastVisit: '2025-11-30T06:00:00Z', clinicId: 2, clinicName: 'Улыбка Б', months: 6, dueOn: '2026-05-30', state: 'DUE', canBook: true, current: false },
    { name: 'Айсулуу Тестова', self: false, lastVisit: '2026-09-30T06:00:00Z', clinicId: 1, clinicName: 'Стоматология «Тест»', months: 6,
      dueOn: '2027-03-30', state: 'BOOKED', bookedAt: slotInstant(addDays(todayIn(), 3), 600), canBook: true, current: true },
  ],
  ...extra,
})

async function openSmile() {
  window.history.replaceState(null, '', '/?screen=smile')
  renderApp()
  return screen.findByRole('heading', { name: 'Моя улыбка' })
}

test('визиты по клиникам, сообщение врача, профосмотр себя и ребёнка', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
  )
  const user = userEvent.setup()
  await openSmile()

  expect(await screen.findByText('🏥 Улыбка Б')).toBeInTheDocument()
  expect(screen.getByText(/Стоматология «Тест»$/, { selector: 'p.big' })).toBeInTheDocument()
  expect(screen.getByText('· выбрана в боте')).toBeInTheDocument()
  // Профосмотр: мне — пора (срок прошёл), ребёнок — уже записан
  expect(screen.getByText('🦷 Пора на профосмотр (срок — 30 мая 2026)')).toBeInTheDocument()
  expect(screen.getByText('Последний визит: 30 ноября 2025 · Улыбка Б')).toBeInTheDocument()
  expect(screen.getByText(/^📅 Записаны: /)).toBeInTheDocument()
  // Сообщение «После приёма» — свёрнуто, раскрывается
  await user.click(screen.getByText('Сообщение врача после приёма'))
  expect(screen.getByText(/Сделали профессиональную чистку/)).toBeVisible()
  expect(screen.getByText('🔒 Это видите только вы. Клиники не видят визиты друг у друга.')).toBeInTheDocument()
})

test('напоминание о профосмотре — только когда пациент сам включил, выключить — тем же переключателем', async () => {
  fakeTelegram()
  const sent: boolean[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
    http.put('*/api/patient/smile/reminders', async ({ request }) => {
      sent.push(((await request.json()) as Schemas['MySmileReminders']).enabled)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  await openSmile()
  const box = await screen.findByRole('checkbox', { name: /Напоминать о профосмотре в боте/ })
  expect(box).not.toBeChecked()
  expect(screen.getByText('Напоминание выключено')).toBeInTheDocument()

  await user.click(box)
  expect(await screen.findByText('🔔 Напоминание включено')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /Напоминать о профосмотре в боте/ }))
  expect(await screen.findByText('Напоминание выключено')).toBeInTheDocument()
  expect(sent).toEqual([true, false])
})

test('«Записаться» на осмотр в другую клинику: сначала выбрать её в боте, потом запись', async () => {
  fakeTelegram()
  let chosen: number | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me(chosen === 2 ? { clinic: { ...me().clinic!, brandName: 'Улыбка Б' } } : {}))),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
    http.get('*/api/patient/free-days', () => HttpResponse.json([])),
    http.put('*/api/patient/clinic', async ({ request }) => {
      chosen = ((await request.json()) as Schemas['PatientBookingControllerClinicChoice']).clinicId ?? null
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  await openSmile()
  const mine = (await screen.findByText('Вы')).closest('.smile-card') as HTMLElement
  await user.click(within(mine).getByRole('button', { name: 'Записаться' }))

  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  expect(chosen).toBe(2)
})

test('визитов нет — «Найти стоматолога» открывает поиск в Mini App, а не каталог в браузере', async () => {
  fakeTelegram()
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile({ clinics: [], checkups: [] }))),
    http.get('*/api/patient/clinics', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  await openSmile()
  expect(await screen.findByText('Пока нет визитов в Tish')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Найти стоматолога' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Найти врача' })).toHaveAttribute('aria-current', 'page')
  expect(opened).toEqual([])
})

test('кыргызча: «Менин жылмаюум»', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me({ lang: 'ky' }))),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
  )
  window.history.replaceState(null, '', '/?screen=smile')
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Менин жылмаюум' })).toBeInTheDocument()
  expect(await screen.findByText('🦷 Профилактикалык кароого убакыт келди (мөөнөтү — 30-май, 2026)')).toBeInTheDocument()
  expect(screen.getByText('Сиз')).toBeInTheDocument()
})

test('«🎁 Бонусы» клиник: остаток в сомах и до скольких процентов счёта', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
    http.get('*/api/patient/bonuses', () => HttpResponse.json([
      { clinicId: 1, clinicName: 'Стоматология «Тест»', balanceSom: 450, spendPercent: 30, cardId: 77 },
    ] satisfies Schemas['CashbackBalance'][])),
  )
  await openSmile()
  expect(await screen.findByText(/🎁 Бонусы: 450 сом в «Стоматология «Тест»»/)).toBeInTheDocument()
  expect(screen.getByText(/Спишутся при оплате в этой клинике — до 30\s% счёта/)).toBeInTheDocument()
})

test('«🎁 Карта бонусов»: остаток, как это работает, история и QR для кассы с токеном, а не телефоном', async () => {
  fakeTelegram()
  let qrAsked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
    http.get('*/api/patient/bonuses', () => HttpResponse.json([
      { clinicId: 1, clinicName: 'Стоматология «Тест»', balanceSom: 450, spendPercent: 30, cardId: 77 },
    ] satisfies Schemas['CashbackBalance'][])),
    http.get('*/api/patient/bonuses/77', () => HttpResponse.json({
      cardId: 77, clinicId: 1, clinicName: 'Стоматология «Тест»', balanceSom: 450, earnPercent: 5, spendPercent: 30, expireMonths: 12,
      entries: [
        { id: 3, kind: 'SPEND', deltaSom: -100, at: '2026-11-20T06:00:00Z' },
        { id: 2, kind: 'EARN', deltaSom: 350, at: '2026-11-01T06:00:00Z' },
        { id: 1, kind: 'WELCOME', deltaSom: 200, at: '2026-10-01T06:00:00Z' },
      ],
    } satisfies Schemas['CashbackCard'])),
    http.post('*/api/patient/bonuses/77/qr', () => {
      qrAsked++
      return HttpResponse.json({ token: 'AbCdEfGhIjKlMnOpQrStUvWx', expiresAt: '2026-12-02T10:15:00Z' } satisfies Schemas['CashbackCardQr'])
    }),
  )
  const user = userEvent.setup()
  await openSmile()
  await user.click(await screen.findByRole('button', { name: 'Открыть карту бонусов' }))
  const card = await screen.findByRole('region', { name: '🎁 Карта бонусов' })
  // Остаток — крупным числом сверху, как счёт в банке: «сом» внутри того же числа мельче
  expect(within(card).getByText(/^450/)).toHaveTextContent('450 сом')
  expect(within(card).getByText(/За оплату приёма — 5\s% бонусами/)).toBeInTheDocument()
  expect(within(card).getByText(/сгорают через 12\s?мес/)).toBeInTheDocument()
  expect(within(card).getByText('Приветственные бонусы')).toBeInTheDocument()
  expect(within(card).getByText('−100 сом')).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: /Показать QR на кассе/ }))
  const qr = await within(card).findByRole('img', { name: '🎁 Карта бонусов' })
  expect(qrAsked).toBe(1)
  expect(qr.getAttribute('data-link')).toMatch(/\?bonus=AbCdEfGhIjKlMnOpQrStUvWx$/)
  expect(qr.getAttribute('data-link')).not.toContain('996')
})

test('нет визитов, а карточка осталась на прежнем Telegram: «Подтянуть мои визиты» переносит её', async () => {
  fakeTelegram()
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json({ clinics: [], checkups: [], reminders: false })),
    http.post('*/api/patient/link-by-phone', () => {
      calls.push('link')
      return HttpResponse.json({ linked: 1, phoneKnown: true })
    }),
  )
  const user = userEvent.setup()
  await openSmile()
  await user.click(await screen.findByRole('button', { name: 'Подтянуть мои визиты' }))
  expect(await screen.findByText('Нашли ваши визиты — они уже здесь.')).toBeInTheDocument()
  expect(calls).toEqual(['link'])
})

test('клиник две: чипы «Все клиники» / по клинике фильтруют визиты, осмотры и записи; с одной клиникой чипов нет', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile())),
  )
  const user = userEvent.setup()
  await openSmile()
  const chips = await screen.findByRole('group', { name: 'Визиты по клиникам' })
  expect(within(chips).getByRole('button', { name: 'Все клиники', pressed: true })).toBeInTheDocument()
  expect(screen.getAllByText(/Чистка · Бакыт Б\./).length).toBeGreaterThan(0)
  await user.click(within(chips).getByRole('button', { name: 'Стоматология «Тест»' }))
  expect(screen.queryByText(/Чистка · Бакыт Б\./)).not.toBeInTheDocument()
  expect(screen.getAllByText('Осмотр', { exact: false }).length).toBeGreaterThan(0)
  await user.click(within(chips).getByRole('button', { name: 'Улыбка Б' }))
  expect((await screen.findAllByText(/Чистка · Бакыт Б\./)).length).toBeGreaterThan(0)
})

test('клиника одна: чипов нет', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile({ clinics: smile().clinics!.slice(0, 1), checkups: [] }))),
  )
  await openSmile()
  expect(await screen.findByText('Были на приёме')).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Визиты по клиникам' })).not.toBeInTheDocument()
})
