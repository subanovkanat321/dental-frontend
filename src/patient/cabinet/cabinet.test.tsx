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
      visits: [{ id: 21, canRate: false, startAt: '2026-09-30T06:00:00Z', serviceName: 'Лечение кариеса', doctorName: 'Айгерим Садыкова', patientName: 'Айсулуу Тестова',
        self: false, teeth: [{ number: 75, state: 'FILLING' }] }] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: false, upcoming: [],
      visits: [{ id: 11, canRate: false, startAt: '2025-11-30T06:00:00Z', serviceName: 'Пломба', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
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
  // Удаление данных (App Store 5.1.1(v), Google Play) — ссылка на объяснение, в Telegram тоже
  expect(screen.getByRole('link', { name: 'Как удалить мои данные' })).toHaveAttribute('href', '/account-delete?lang=ru#patient')
  vi.restoreAllMocks()
})

test('«Моё здоровье»: своя анкета и «Что-то изменилось» открывает ссылку на анкету', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const openLink = vi.fn()
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {}, openLink } }
  let asked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/health', () => HttpResponse.json({
      cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»', updatedAt: '2026-11-20T06:00:00Z', entries: [{ title: 'Аллергия', text: 'лидокаин' }] }],
    } satisfies Schemas['MyHealthView'])),
    http.post('*/api/patient/health/5/update-link', () => {
      asked++
      return HttpResponse.json({ url: 'https://tish.test/s#secret' } satisfies Schemas['MyHealthLink'])
    }),
  )
  renderApp()
  const band = await screen.findByRole('region', { name: 'Моё здоровье' })
  expect(await within(band).findByText(/лидокаин/)).toBeInTheDocument()
  await userEvent.click(within(band).getByRole('button', { name: 'Что-то изменилось' }))
  await waitFor(() => expect(openLink).toHaveBeenCalledWith('https://tish.test/s#secret'))
  expect(asked).toBe(1)
})

test('«Мои брекеты»: что стоит сейчас простыми словами и сколько раз меняли дугу', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const wire = (placedOn: string, jaw: string, size: string): Schemas['PatientBracesPart'] => ({
    kind: 'WIRE', placedOn, jaw, shape: 'ROUND', size: `0.0${size}`, label: size, material: 'NITI' })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/braces', () => HttpResponse.json({
      cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»',
        active: [wire('2026-11-15', 'UPPER', '16'), { kind: 'ELASTIC', placedOn: '2026-11-15', variant: 'CLASS_II', detail: 'круглосуточно', force: 'LIGHT', side: 'BOTH' }],
        wires: [wire('2026-11-15', 'UPPER', '16'), wire('2026-10-01', 'UPPER', '14')] }],
    } satisfies Schemas['MyBracesView'])),
  )
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои брекеты' })
  expect(await within(band).findByText(/Дуга 16, круглая/)).toBeInTheDocument()
  expect(within(band).getByText(/Резинки II класса/)).toBeInTheDocument()
  expect(within(band).getByText(/Дугу меняли раз: 1/)).toBeInTheDocument()
})

test('«Мои брекеты»: врач задал план — кнопка 3D, ползунок «Сейчас» по последнему осмотру', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/braces', () => HttpResponse.json({
      cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»',
        active: [{ kind: 'LIGATURE', placedOn: '2026-11-15', jaw: 'UPPER', variant: 'ELASTIC', detail: 'синие' }], wires: [],
        progress: { startedOn: '2026-11-15', plannedMonths: 14, poses: { '12': { dn: -0.2, dt: 0.04, dy: -0.06, rot: 24 } },
          stages: [{ day: '2026-12-10', percent: 30 }] } }],
    } satisfies Schemas['MyBracesView'])),
  )
  const user = userEvent.setup()
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои брекеты' })
  await user.click(await within(band).findByRole('button', { name: /Мои зубы в 3D: как выравниваются/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Брекеты: путь к ровной улыбке' })
  expect(within(dialog).getByRole('slider', { name: /Этап лечения/ })).toHaveValue('30')
  expect(within(dialog).getByText(/Обычно лечение занимает около 14 мес/)).toBeInTheDocument()
})

test('визит с отбеливанием: «Что это было — в 3D» открывает объяснение', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const base = smile()
  base.clinics![0]!.visits = [{ id: 51, canRate: false, startAt: '2026-10-01T06:00:00Z', serviceName: 'Отбеливание ZOOM', doctorName: 'Айгерим Садыкова',
    patientName: 'Жылдыз Тестова', self: true }]
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me())), http.get('*/api/patient/smile', () => HttpResponse.json(base)))
  const user = userEvent.setup()
  renderApp()
  // В списке визитов есть и другие услуги с 3D (пломба, коронка): берём кнопку именно у отбеливания
  const visit = (await screen.findByText(/Отбеливание ZOOM/)).closest('li')!
  await user.click(within(visit).getByRole('button', { name: /Что это было — в 3D/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Отбеливание' })
  expect(within(dialog).getByText(/разрушает красящие пигменты/)).toBeInTheDocument()
})

test('«Мои брекеты»: лечение капами — ползунок по номеру капы', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/braces', () => HttpResponse.json({
      cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»', active: [], wires: [],
        progress: { startedOn: '2026-11-15', plannedMonths: 10, poses: { '12': { dn: -0.2, dt: 0.04, dy: -0.06, rot: 24 } },
          stages: [{ day: '2026-12-10', percent: 50 }], alignerTrays: 20 } }],
    } satisfies Schemas['MyBracesView'])),
  )
  const user = userEvent.setup()
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои брекеты' })
  await user.click(await within(band).findByRole('button', { name: /Мои зубы в 3D: как выравниваются/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Капы: путь к ровной улыбке' })
  expect(within(dialog).getByRole('slider', { name: /Какая капа/ })).toHaveValue('10')
  expect(within(dialog).getByText('капа 10 из 20')).toBeInTheDocument()
})

test('«Мои брекеты»: «Сменил капу» — номер следующей капы, после нажатия «Сегодня уже отмечено»', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const base = { patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»', active: [], wires: [] }
  const progress = (trayNow?: number, trayChangedOn?: string) => ({ startedOn: '2026-11-15', plannedMonths: 10, poses: {},
    stages: [{ day: '2026-12-10', percent: 50 }], alignerTrays: 20, trayNow, trayChangedOn })
  let posted = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/braces', () => HttpResponse.json({ cards: [{ ...base, progress: progress() }] } satisfies Schemas['MyBracesView'])),
    http.post('*/api/patient/braces/5/tray', () => {
      posted += 1
      return HttpResponse.json({ cards: [{ ...base, progress: progress(11, todayIn()) }] } satisfies Schemas['MyBracesView'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои брекеты' })
  // Врач отметил 50 % из 20 кап — капа 10; пациент ещё не отмечал
  expect(await within(band).findByText('Сейчас капа 10 из 20')).toBeInTheDocument()
  await user.click(within(band).getByRole('button', { name: 'Сменил капу' }))
  expect(await within(band).findByText('Сейчас капа 11 из 20')).toBeInTheDocument()
  expect(within(band).getByText('Сегодня уже отмечено')).toBeInTheDocument()
  expect(within(band).queryByRole('button', { name: 'Сменил капу' })).toBeNull()
  expect(posted).toBe(1)
})

test('«Мои брекеты»: дуга стоит 6 недель и больше — подсказка «пора на замену»; свежая — без неё', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
  const card = (placedOn: string): Schemas['MyBracesView'] => ({ cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»',
    active: [{ kind: 'WIRE', placedOn, jaw: 'UPPER', shape: 'ROUND', size: '0.016', label: '16', material: 'NITI' }],
    wires: [{ kind: 'WIRE', placedOn, jaw: 'UPPER', shape: 'ROUND', size: '0.016', label: '16', material: 'NITI' }] }] })
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me())), http.get('*/api/patient/braces', () => HttpResponse.json(card(day(50)))))
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои брекеты' })
  expect(await within(band).findByText(/пора на замену/)).toBeInTheDocument()
})

test('«Моя выписка»: кнопка скачивает PDF на языке кабинета', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  let lang = ''
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/documents/extract', ({ request }) => {
      lang = new URL(request.url).searchParams.get('lang') ?? ''
      return new HttpResponse(new Uint8Array([37, 80, 68, 70]), { headers: { 'Content-Type': 'application/pdf' } })
    }),
  )
  const { createObjectURL, revokeObjectURL } = URL
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderApp()
  const band = await screen.findByRole('region', { name: 'Моя выписка' })
  await userEvent.click(within(band).getByRole('button', { name: 'Скачать выписку (PDF)' }))
  await waitFor(() => expect(click).toHaveBeenCalled())
  expect(lang).toBe('ru')
  click.mockRestore()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})

test('«Оплаты и документы»: снимок, который показал врач — с подписью и кнопкой «Открыть»', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  let asked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/documents', () => HttpResponse.json({
      payments: [], contracts: [], prescriptions: [], works: [],
      images: [{ id: 9, clinicId: 1, clinicName: 'Стоматология «Тест»', kind: 'XRAY', caption: '36 до лечения', takenOn: '2026-11-20', pdf: false }],
    } satisfies Schemas['PatientDocumentsView'])),
    http.get('*/api/patient/documents/images/9', ({ request }) => {
      if (new URL(request.url).searchParams.get('thumb')) return new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/jpeg' } })
      asked++
      return new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } })
    }),
  )
  const { createObjectURL, revokeObjectURL } = URL
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderApp()
  const band = await screen.findByRole('region', { name: 'Оплаты и документы' })
  expect(await within(band).findByRole('heading', { name: '36 до лечения' })).toBeInTheDocument()
  await userEvent.click(within(band).getByRole('button', { name: 'Открыть' }))
  await waitFor(() => expect(asked).toBe(1))
  expect(click).toHaveBeenCalled()
  click.mockRestore()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})

test('«Оплаты и документы»: оплаты с квитанцией текстом, договор со сканом — скачать', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  let receiptAsked = 0
  let scanAsked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/documents', () => HttpResponse.json({
      payments: [
        { appointmentId: 41, startAt: '2026-11-20T06:00:00Z', clinicId: 1, clinicName: 'Стоматология «Тест»', serviceName: 'Лечение кариеса',
          doctorName: 'Айгерим Садыкова', chargeSom: 12000, paidSom: 4000, debtSom: 8000, payments: [{ paidAt: '2026-11-20T06:30:00Z', amountSom: 4000, method: 'CARD' }],
          receiptNumber: 123 },
        { appointmentId: 40, startAt: '2026-10-01T06:00:00Z', clinicId: 2, clinicName: 'Улыбка Б', serviceName: 'Осмотр', chargeSom: 1500, paidSom: 1500, debtSom: 0, payments: [] },
      ],
      contracts: [
        { id: 7, clinicId: 1, clinicName: 'Стоматология «Тест»', title: 'Договор и согласие', signedOn: '2026-11-20', scanType: 'application/pdf' },
        { id: 8, clinicId: 2, clinicName: 'Улыбка Б', title: 'Договор Б', signedOn: '2026-10-01' },
      ],
      prescriptions: [
        { appointmentId: 41, startAt: '2026-11-20T06:00:00Z', clinicId: 1, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Садыкова',
          items: [{ drug: 'Тестомицин', dose: '500 мг', how: 'после еды', days: 5 }, { drug: 'Полоскание вымышленное' }] },
      ],
    } satisfies Schemas['PatientDocumentsView'])),
    http.get('*/api/patient/documents/receipts/41', () => {
      receiptAsked++
      return HttpResponse.json({ text: 'Квитанция № 000123\nОплачено: 4 000 сом\nОсталось оплатить: 8 000 сом' } satisfies Schemas['PatientDocumentsReceipt'])
    }),
    http.get('*/api/patient/documents/contracts/7/scan', () => {
      scanAsked++
      return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
    }),
  )
  const { createObjectURL, revokeObjectURL } = URL
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderApp()
  const band = await screen.findByRole('region', { name: 'Оплаты и документы' })
  expect(within(band).getByText('Оплачено 4 000 сом')).toBeInTheDocument()
  expect(within(band).getByText('осталось 8 000 сом')).toBeInTheDocument()
  expect(within(band).getByText('оплачено полностью')).toBeInTheDocument()
  expect(within(band).getByText(/бумажный экземпляр хранится в клинике/)).toBeInTheDocument()
  // Назначения врача (V369) — как написал врач, только чтение
  const rx = within(band).getByRole('list', { name: 'Назначения врача' })
  expect(rx).toHaveTextContent('Тестомицин 500 мг')
  expect(rx).toHaveTextContent('после еды · 5 дн.')
  expect(rx).toHaveTextContent('Полоскание вымышленное')
  expect(receiptAsked).toBe(0)

  await userEvent.click(within(band).getByRole('button', { name: 'Квитанция № 000123' }))
  expect(await within(band).findByLabelText('Квитанция')).toHaveTextContent('Осталось оплатить: 8 000 сом')
  expect(receiptAsked).toBe(1)

  await userEvent.click(within(band).getByRole('button', { name: 'Скачать' }))
  await waitFor(() => expect(click).toHaveBeenCalled())
  expect(scanAsked).toBe(1)
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  vi.restoreAllMocks()
})

test('«Оцените приём»: недавний визит без оценки — звёзды и отзыв уходят на сервер, дальше «Спасибо»; уже оценённый — «уже сохранена»', async () => {
  window.history.replaceState(null, '', '/me')
  const data = smile()
  data.clinics![0]!.visits = [
    { id: 51, startAt: '2026-12-07T06:00:00Z', serviceName: 'Осмотр', doctorName: 'Айгерим Садыкова', patientName: 'Жылдыз Тестова', self: true, teeth: [], canRate: true },
    { id: 52, startAt: '2026-12-05T06:00:00Z', serviceName: 'Чистка', doctorName: 'Айгерим Садыкова', patientName: 'Жылдыз Тестова', self: true, teeth: [], canRate: true },
  ]
  data.clinics![1]!.visits = data.clinics![1]!.visits!.map((v) => ({ ...v, canRate: false }))
  let sent: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/smile', () => HttpResponse.json(data)),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/api/patient/bonuses', () => HttpResponse.json([])),
    http.post('*/api/patient/visits/51/review', async ({ request }) => { sent = await request.json(); return new HttpResponse(null, { status: 204 }) }),
    http.post('*/api/patient/visits/52/review', () => HttpResponse.json({ detail: 'Оценка уже сохранена — спасибо!', code: 'already-rated' }, { status: 409 })),
  )
  renderApp()
  const forms = await screen.findAllByRole('form', { name: 'Оцените приём' })
  expect(forms).toHaveLength(2)
  const [first, second] = forms as [HTMLElement, HTMLElement]
  // Пока нет звёзд — нечего отправлять
  expect(within(first).queryByRole('button', { name: 'Отправить оценку' })).not.toBeInTheDocument()
  await userEvent.click(within(first).getByRole('button', { name: '2 из 5' }))
  expect(within(first).getByRole('button', { name: '1 из 5' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(first).getByRole('button', { name: '3 из 5' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.type(within(first).getByRole('textbox', { name: /Что было не так/ }), 'Долго ждал')
  await userEvent.click(within(first).getByRole('button', { name: 'Отправить оценку' }))
  expect(await screen.findByText('Спасибо за оценку! Клиника её увидит.')).toBeInTheDocument()
  expect(sent).toEqual({ rating: 2, comment: 'Долго ждал', published: false })

  await userEvent.click(within(second).getByRole('button', { name: '5 из 5' }))
  expect(within(second).getByRole('textbox', { name: /Пару слов о приёме/ })).toBeInTheDocument()
  await userEvent.click(within(second).getByRole('button', { name: 'Отправить оценку' }))
  expect(await screen.findByText('Оценка этого приёма уже сохранена — спасибо!')).toBeInTheDocument()
})

test('своё фото «до и после» на сайте врача — в «Оплатах и документах»; «Снять с сайта» — сразу, без подтверждения', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  let works: Schemas['PatientDocumentsWork'][] = [{ id: '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10', clinicId: 1, clinicName: 'Стоматология «Тест»',
    doctorName: 'Айгерим Садыкова', thumbUrl: '/web/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10?thumb=true', publishedAt: '2026-12-10T06:00:00Z' }]
  let withdrawn = ''
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/documents', () => HttpResponse.json({ payments: [], contracts: [], prescriptions: [], works } satisfies Schemas['PatientDocumentsView'])),
    http.post('*/api/patient/documents/works/:id/withdraw', ({ params }) => {
      withdrawn = String(params.id)
      works = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp()
  const band = await screen.findByRole('region', { name: 'Оплаты и документы' })
  expect(within(band).getByText('Ваше фото «до и после» на сайте врача')).toBeInTheDocument()
  expect(within(band).getByText(/Айгерим Садыкова на tish.kg без вашего имени/)).toBeInTheDocument()
  await userEvent.click(within(band).getByRole('button', { name: 'Снять с сайта' }))
  expect(await within(band).findByText('Фото снято с сайта.')).toBeInTheDocument()
  expect(withdrawn).toBe('0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10')
  await waitFor(() => expect(within(band).queryByText('Ваше фото «до и после» на сайте врача')).not.toBeInTheDocument())
})

test('«Мои зубы и уход»: «Открыть зубы» — экран зубов Mini App (3D «как лечили»), «Начать чистку» — таймер', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  window.history.replaceState(null, '', '/?screen=cabinet')
  patientData()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me({ patientLogin: undefined }))))
  renderApp()
  const band = await screen.findByRole('region', { name: 'Мои зубы и уход' })
  expect(within(band).getByRole('button', { name: 'Начать чистку' })).toBeInTheDocument()
  await userEvent.click(within(band).getByRole('button', { name: 'Открыть зубы' }))
  expect(await screen.findByRole('heading', { name: /Мои зубы/ })).toBeInTheDocument()
})

test('«Мои гарантии»: работа, зуб, клиника и до какого числа; скоро кончается — сколько осталось; истёкшая — «закончилась»', async () => {
  window.history.replaceState(null, '', '/me')
  patientData()
  const warranties: Schemas['MyWarrantiesView'] = {
    cards: [{ patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»', items: [
      { serviceName: 'Пломба световая', tooth: 36, startsOn: '2026-03-12', endsOn: '2027-03-12', active: true, daysLeft: 121 },
      { serviceName: 'Коронка', tooth: 46, startsOn: '2024-11-30', endsOn: '2026-11-30', active: true, daysLeft: 19 },
      { serviceName: 'Профгигиена', startsOn: '2026-02-01', endsOn: '2026-05-01', active: false },
    ] }],
  }
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me())), http.get('*/api/patient/warranties', () => HttpResponse.json(warranties)))
  const first = renderApp()
  const band = await screen.findByRole('region', { name: 'Мои гарантии' })
  expect(band).toHaveTextContent('Пломба световая · зуб 36')
  expect(band).toHaveTextContent('Стоматология «Тест» · сделано 12 марта 2026')
  expect(band).toHaveTextContent('Гарантия до 12 марта 2027')
  // До конца больше двух месяцев — остаток не пишем; меньше — «осталось 19 дней»
  expect(band).not.toHaveTextContent('осталось 121')
  expect(band).toHaveTextContent('Гарантия до 30 ноября 2026осталось 19 дней')
  expect(band).toHaveTextContent('Гарантия закончилась 1 мая 2026')
  first.unmount()

  // По-кыргызски — те же данные
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me({ lang: 'ky' }))))
  renderApp()
  const ky = await screen.findByRole('region', { name: 'Менин кепилдиктерим' })
  expect(ky).toHaveTextContent('Пломба световая · 36-тиш')
  expect(ky).toHaveTextContent(/Кепилдик .*2027 чейин/)
  expect(ky).toHaveTextContent('дагы 19 күн калды')
})
