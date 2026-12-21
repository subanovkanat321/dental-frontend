import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { googleCalendarUrl } from './calendarLink'
import { translator } from './i18n'

/*
 * Доработки приложения пациента (бэклог 2026-12-14, «Приложение пациента — что доработать»): «В календарь» и «Как
 * добраться» на карточке записи, «Прошедшие визиты», вкладка во время записи, пустые состояния, «Профиль»,
 * «Записаться снова» с прошлого визита. Все люди — вымышленные.
 */

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']

const at = slotInstant(addDays(todayIn(), 2), 600)
const later = slotInstant(addDays(todayIn(), 5), 660)
const booking: Booking = { id: 9, startAt: at, endAt: slotInstant(addDays(todayIn(), 2), 660), status: 'SCHEDULED', doctorId: 1,
  doctorName: 'Айгерим Садыкова', serviceName: 'Лечение кариеса', patientId: 1, self: true, waiting: false }
const child: Booking = { id: 10, startAt: later, status: 'REQUESTED', doctorId: 1, doctorName: 'Айгерим Садыкова', serviceName: 'Осмотр',
  patientId: 2, patientName: 'Айсулуу Вымышленная', self: false, waiting: false }

const patient = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Вымышленная', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, category: 'Терапия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек, Шевченко 6', mapUrl: 'https://2gis.kg/bishkek/firm/1',
    phones: ['996555000111'], independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6,
  platformPasswordShort: false, booking, bookings: [booking, child],
  relatives: [{ id: 2, fullName: 'Айсулуу Вымышленная', relation: 'CHILD' }],
  ...extra,
})

const smile: Schemas['MySmileView'] = {
  reminders: false, checkups: [],
  clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [],
    visits: [{ id: 3, startAt: '2026-10-01T04:00:00Z', serviceName: 'Лечение кариеса', doctorName: 'Айгерим Садыкова', self: true, canRate: false,
      doctorId: 1, serviceTypeId: 5 }] }],
} as Schemas['MySmileView']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

test('«Мои визиты» в браузере: «В календарь» скачивает .ics своей записи, «Как добраться» — 2ГИС; «Прошедшие визиты» — «Моя улыбка»', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.get('*/api/patient/booking/calendar', ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
      return new HttpResponse('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { headers: { 'Content-Type': 'text/calendar' } })
    }),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
  )
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const opened = vi.fn()
  vi.stubGlobal('open', opened)
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: 'Мои визиты' }))
  expect(await screen.findByRole('heading', { name: 'Мои визиты' })).toBeInTheDocument()
  const items = screen.getAllByRole('listitem')
  await user.click(within(items[1]!).getByRole('button', { name: 'В календарь' }))
  await waitForSlow(() => expect(asked).toEqual(['10']))
  await user.click(within(items[0]!).getByRole('button', { name: 'Как добраться' }))
  expect(opened).toHaveBeenCalledWith('https://2gis.kg/bishkek/firm/1', '_blank', 'noopener')

  // Экран записи: файл и рядом — Google Календарь
  await user.click(within(items[0]!).getByRole('button', { name: /Вы/ }))
  expect(await screen.findByRole('button', { name: 'Добавить в календарь' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Google Календарь' }))
  expect(String(opened.mock.calls.at(-1)?.[0])).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/)

  await user.click(screen.getByRole('button', { name: '‹ Все записи' }))
  await user.click(await screen.findByRole('button', { name: /Мои визиты по всем клиникам/ }))
  expect(await screen.findByRole('heading', { name: 'Моя улыбка' })).toBeInTheDocument()
  // Экран — «Моя улыбка», её вкладка и подсвечена; «Назад» Telegram вернёт в «Мои визиты»
  expect(within(screen.getByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: 'Кабинет' })).toHaveAttribute('aria-current', 'page')
})

test('в Telegram «В календарь» — Google Календарь ссылкой: без имени пациента и услуги в адресе', async () => {
  const openLink = vi.fn()
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {}, openLink } }
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())), http.get('*/api/patient/plans', () => HttpResponse.json([])))
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  await user.click(within(card).getByRole('button', { name: 'В календарь' }))
  const url = new URL(String(openLink.mock.calls[0]?.[0]))
  expect(url.host).toBe('calendar.google.com')
  expect(url.searchParams.get('text')).toBe('Стоматолог · Стоматология «Тест»')
  expect(url.searchParams.get('location')).toBe('Бишкек, Шевченко 6')
  expect(url.searchParams.get('dates')).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/)
  expect(url.toString()).not.toContain('Айгуль')
  expect(url.toString()).not.toContain('кариес')
})

test('Google-ссылка по-кыргызски, без конца приёма — полчаса', () => {
  const url = new URL(googleCalendarUrl(translator('ky'), { ...child, startAt: '2026-12-20T04:00:00Z' }, patient().clinic, 'Айгерим Садыкова'))
  expect(url.searchParams.get('text')).toBe('Тиш доктур · Стоматология «Тест»')
  expect(url.searchParams.get('dates')).toBe('20261220T040000Z/20261220T043000Z')
  expect(url.searchParams.get('details')).toContain('Доктур: Айгерим Садыкова')
})

test('во время новой записи с главной подсвечена «Главная», а не «Мои визиты»', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())), http.get('*/api/patient/plans', () => HttpResponse.json([])))
  const user = userEvent.setup()
  renderApp()
  const quick = await screen.findByRole('navigation', { name: 'Быстрые действия' })
  await user.click(within(quick).getByRole('button', { name: 'Записаться' }))
  const tabs = screen.getByRole('navigation', { name: 'Разделы' })
  expect(within(tabs).getByRole('button', { name: 'Главная' })).toHaveAttribute('aria-current', 'page')
  expect(within(tabs).getByRole('button', { name: 'Мои визиты' })).not.toHaveAttribute('aria-current')
})

test('записей нет: первый экран — запись под «Главной»; вкладка «Мои визиты» — «Записаться» и «Прошедшие визиты», а не сразу мастер', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient({ booking: undefined, bookings: [] }))),
    http.get('*/api/patient/plans', () => HttpResponse.json([])))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  const tabs = screen.getByRole('navigation', { name: 'Разделы' })
  expect(within(tabs).getByRole('button', { name: 'Главная' })).toHaveAttribute('aria-current', 'page')
  await user.click(within(tabs).getByRole('button', { name: 'Мои визиты' }))
  expect(await screen.findByText('Записей пока нет')).toBeInTheDocument()
  expect(within(tabs).getByRole('button', { name: 'Мои визиты' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('button', { name: /Мои визиты по всем клиникам/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
})

test('«Мои визиты»: запись в другой клинике — в списке; нажал — клиника переключается и открывается запись', async () => {
  fakeTelegram()
  const calls: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ booking: undefined, bookings: [] }))),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, checkups: [], clinics: [
      { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [], visits: [] },
      { clinicId: 2, name: 'Улыбка Б', current: false, canBook: true, visits: [], upcoming: [{ id: 77, startAt: at, serviceName: 'Осмотр', doctorName: 'Бакыт Б.', status: 'SCHEDULED', patientName: 'Айгуль Вымышленная', self: true }] },
    ] })),
    http.put('*/api/patient/clinic', async ({ request }) => {
      calls.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const tabs = await screen.findByRole('navigation', { name: 'Разделы' })
  await user.click(within(tabs).getByRole('button', { name: 'Мои визиты' }))
  const block = await screen.findByRole('region', { name: 'Записи в других клиниках' })
  expect(within(block).getByText(/Улыбка Б/)).toBeInTheDocument()
  await user.click(within(block).getByRole('button', { name: /Осмотр/ }))
  await waitForSlow(() => expect(calls).toEqual([{ clinicId: 2 }]))
})

test('«Профиль»: имя, телефон, язык и семья; вне Telegram — «Выйти на всех устройствах» с подтверждением', async () => {
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.post('*/api/patient/logout-all', () => {
      calls.push('all')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign, reload: vi.fn() })
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Профиль' }))
  expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument()
  expect(screen.getByLabelText('Имя')).toHaveValue('Айгуль Вымышленная')
  expect(screen.getByText('+996 700 111 222')).toBeInTheDocument()
  // Оформление: тёмная ставится на <html> сразу
  await user.click(screen.getByRole('button', { name: 'Тёмная' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  await user.click(screen.getByRole('button', { name: 'Светлая' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(screen.getByText('Айсулуу Вымышленная')).toBeInTheDocument()
  expect(screen.getByText('· Ребёнок')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Выйти на всех устройствах' }))
  const dialog = await screen.findByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: 'Выйти на всех устройствах' }))
  await waitForSlow(() => expect(assign).toHaveBeenCalledWith('/my'))
  expect(calls).toEqual(['all'])
})

test('«Профиль»: пациент меняет имя — уходит PUT /profile, кнопка «Сохранить» только при изменении', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true, hasCard: true }))),
    http.put('*/api/patient/profile', async ({ request }) => {
      sent.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Профиль' }))
  const save = await screen.findByRole('button', { name: 'Сохранить' })
  expect(save).toBeDisabled()
  const name = screen.getByLabelText('Имя')
  await user.clear(name)
  await user.type(name, 'Айгуль Новая')
  expect(save).toBeEnabled()
  await user.click(save)
  await waitForSlow(() => expect(sent).toEqual([{ fullName: 'Айгуль Новая' }]))
})

test('«Профиль»: ребёнок, которого клиника завела с мамой-представителем, — в «Семье» с пометкой «записывает клиника», не «Пока никого»', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true, relatives: [], wards: [{ id: 7, fullName: 'Бекзат Вымышленный' }] }))))
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Профиль' }))
  expect(await screen.findByText('Бекзат Вымышленный')).toBeInTheDocument()
  expect(screen.getByText('· вы — представитель, записывает клиника')).toBeInTheDocument()
  expect(screen.getByText(/Клиника указала вас представителем/)).toBeInTheDocument()
  expect(screen.queryByText(/Пока никого/)).not.toBeInTheDocument()
})

test('в Telegram в профиле выхода нет; «Записаться снова» с прошлого визита — запись к тому же врачу на ту же услугу', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())), http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)), http.get('*/api/patient/bonuses', () => HttpResponse.json([])))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Профиль' }))
  expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Выйти на всех устройствах' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Мои визиты' }))
  await user.click(await screen.findByRole('button', { name: /Мои визиты по всем клиникам/ }))
  await user.click(await screen.findByRole('button', { name: 'Записаться снова к врачу Айгерим Садыкова' }))
  // Врач и услуга уже выбраны — сразу день
  expect(await screen.findByRole('heading', { name: /Выберите дату|Выберите день/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Кабинет' })).toHaveAttribute('aria-current', 'page')
})

test('«Найти врача» без клиник: пустое состояние, а не пустота', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ booking: undefined, bookings: [], clinicChoices: undefined }))),
    http.get('*/api/patient/clinics', () => HttpResponse.json([])),
    http.get('*/web/clinics', () => HttpResponse.json([])),
  )
  window.history.replaceState(null, '', '/?screen=find')
  renderApp()
  expect(await screen.findByText('Клиник пока нет')).toBeInTheDocument()
})

test('«Талон»: в браузере скачивает PDF записи; в Telegram бот присылает талон в чат', async () => {
  const asked: string[] = []
  const sent: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.get('*/api/patient/booking/ticket', ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
      return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
    }),
    http.post('*/api/patient/booking/ticket/send', ({ request }) => {
      sent.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  await user.click(within(card).getByRole('button', { name: 'Талон' }))
  await waitForSlow(() => expect(asked).toEqual(['9']))
  expect(sent).toEqual([])
})

test('«Талон» в Telegram: бот присылает файл в чат, а не скачивает со страницы', async () => {
  const sent: string[] = []
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient())),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.post('*/api/patient/booking/ticket/send', ({ request }) => {
      sent.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  await user.click(within(card).getByRole('button', { name: 'Талон' }))
  await waitForSlow(() => expect(sent).toEqual(['9']))
  expect(await within(card).findByText('Талон отправлен вам в чат — сохраните его.')).toBeInTheDocument()
})
