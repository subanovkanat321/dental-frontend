import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { whenAt } from './i18n'

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']

afterEach(() => {
  delete window.Telegram
})

/** Вымышленная пациентка в Telegram. */
function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

const at = slotInstant(addDays(todayIn(), 2), 600)
const booking: Booking = { id: 9, startAt: at, status: 'SCHEDULED', doctorId: 1, doctorName: 'Айгерим Садыкова', serviceName: 'Лечение кариеса',
  patientId: 1, self: true, waiting: false }

const patient = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Асанова', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', about: 'Лечу бережно', active: true, telegramLinked: false, specialty: 'Терапевт', languages: ['ru', 'ky'] },
    { id: 2, fullName: 'Дастан Токтогулов', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, category: 'Терапия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], independentDoctors: false,
    listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6,
  platformPasswordShort: false, booking, bookings: [booking],
  ...extra,
})

test('главная: ближайший приём (врач, когда, услуга, клиника), «Подробнее» и «Назад»', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Айгуль!' })).toBeInTheDocument()
  const card = screen.getByRole('region', { name: 'Ваш ближайший приём' })
  expect(within(card).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(card).getByText('Терапевт · Стоматология «Тест»')).toBeInTheDocument()
  expect(within(card).getByText('Бишкек, Шевченко 6')).toBeInTheDocument()
  expect(within(card).getByText(whenAt('ru', at))).toBeInTheDocument()
  expect(within(card).getByText('Лечение кариеса')).toBeInTheDocument()
  expect(within(card).getByText('Подтверждена')).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Подробнее' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Ваша запись' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Назад' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Айгуль!' })).toBeInTheDocument()
})

test('главная по-кыргызски: отмена — в карточке приёма вторым нажатием, по его id; записей не осталось — «Жазылуу»', async () => {
  fakeTelegram()
  let me = patient({ lang: 'ky' })
  const cancelled: (string | null)[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.post('*/api/patient/booking/cancel', ({ request }) => {
      cancelled.push(new URL(request.url).searchParams.get('appointmentId'))
      me = { ...me, booking: undefined, bookings: [] }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Жакынкы кабыл алууңуз' })
  expect(within(card).getByRole('button', { name: 'Жылдыруу' })).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Толугураак' }))
  await user.click(await screen.findByRole('button', { name: 'Жазылууну жокко чыгаруу' }))
  expect(cancelled).toEqual([])
  await user.click(screen.getByRole('button', { name: /Чын эле жокко чыгарасызбы/ }))
  const empty = await screen.findByRole('region', { name: 'Азырынча жазылуу жок' })
  expect(within(empty).getByRole('button', { name: 'Жазылуу' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Жазылуу жокко чыгарылды')
  expect(cancelled).toEqual(['9'])
})

test('записей нет: первый экран — сама запись; на главной — «Записей пока нет» и «Записаться»', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient({ booking: undefined, bookings: [] }))))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Главная' }))
  const empty = await screen.findByRole('region', { name: 'Записей пока нет' })
  await user.click(within(empty).getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
})

test('без повторов: ближайший приём — наверху, приём и осмотр ребёнка — в «Семье», а не ещё раз в «Важно» или списком', async () => {
  fakeTelegram()
  const child: Booking = { ...booking, id: 10, startAt: slotInstant(addDays(todayIn(), 5), 660), patientId: 2, patientName: 'Айсулуу Асанова', self: false }
  const other: Booking = { ...booking, id: 11, startAt: slotInstant(addDays(todayIn(), 6), 660), serviceName: 'Чистка' }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ bookings: [booking, child, other],
      relatives: [{ id: 2, fullName: 'Айсулуу Асанова', relation: 'CHILD' }, { id: 3, fullName: 'Бекзат Асанов', relation: 'CHILD' }] }))),
    http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, clinics: [], checkups: [
      { self: true, state: 'DUE', canBook: true, current: true, lastVisit: '2026-04-01T06:00:00Z', dueOn: '2026-10-01', months: 6, clinicId: 1 },
      { self: false, name: 'Бекзат Асанов', state: 'DUE', canBook: true, current: true, lastVisit: '2026-04-01T06:00:00Z', dueOn: '2026-10-01', months: 6, clinicId: 1 },
    ] } satisfies Schemas['MySmileView'])),
  )
  renderApp()
  // «Важно» — только свой осмотр: осмотр Бекзата виден в «Семье»
  const important = await screen.findByRole('region', { name: 'Важно' })
  expect(within(important).getAllByRole('listitem')).toHaveLength(1)
  expect(important).toHaveTextContent('Пора на профилактический осмотр')
  expect(important).not.toHaveTextContent('Бекзат')
  const family = screen.getByRole('region', { name: 'Семья' })
  // Себя здесь нет: свой приём уже крупно наверху
  const rows = within(family).getAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent(/Айсулуу.*в 11:00/)
  expect(rows[1]).toHaveTextContent(/Бекзат.*Пора на профосмотр/)
  // Второй свой приём — в «Ещё приёмы», приёма ребёнка там нет
  const more = screen.getByRole('region', { name: 'Ещё приёмы' })
  expect(within(more).getAllByRole('listitem')).toHaveLength(1)
  expect(more).toHaveTextContent('Чистка')
})

test('«О клинике»: часы, о нас, рейтинг, врачи и цены с сайта клиники; запись к врачу — из списка', async () => {
  fakeTelegram()
  const page: Schemas['ClinicPageControllerPage'] = {
    name: 'Стоматология «Тест»', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], doctors: [{ id: 2, fullName: 'Дастан Токтогулов', specialty: 'Хирург' }],
    services: [{ name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500 }, { name: 'Консультация', durationMinutes: 30, priceSom: 0 }],
    settingUp: false, verified: true, rating: { average: 4.8, count: 12 },
    hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '18:00' },
    profile: { slogan: 'Лечим без боли', about: 'Работаем с 2015 года', amenities: [], faq: [] },
    visitsDone: 340,
    photos: [{ id: 1, url: '/p/1.jpg', caption: 'Кабинет' }, { id: 2, url: '/p/2.jpg', caption: 'Приёмная' }],
    reviews: [{ author: 'Айгуль', rating: 5, text: 'Всё понравилось', visitedOn: '2026-12-01', reply: 'Спасибо, ждём вас' }],
  } as Schemas['ClinicPageControllerPage']
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ clinic: { ...patient().clinic!, code: 'test1' } }))),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(page)),
  )
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  window.location.hash = '#/clinics'
  expect(await screen.findByRole('heading', { level: 1, name: 'Клиники и врачи' })).toBeInTheDocument()
  // Здесь ещё не лечились, но записаны сюда — карточка клиники всё равно есть
  await user.click(within(await screen.findByRole('region', { name: 'О клинике' })).getByRole('button', { name: 'Подробнее' }))
  expect(await screen.findByText('пн–сб 09:00–18:00')).toBeInTheDocument()
  expect(screen.getByText('Лечим без боли')).toBeInTheDocument()
  expect(screen.getByText('Работаем с 2015 года')).toBeInTheDocument()
  expect(screen.getByText('отзывов: 12')).toBeInTheDocument()
  expect(screen.getByText('340')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Фото клиники' })).getAllByRole('img')).toHaveLength(2)
  const reviews = screen.getByRole('region', { name: 'Отзывы пациентов' })
  expect(within(reviews).getByText('Всё понравилось')).toBeInTheDocument()
  expect(within(reviews).getByText(/Спасибо, ждём вас/)).toBeInTheDocument()
  const prices = screen.getByRole('region', { name: 'Популярные услуги' })
  expect(within(prices).getByText('Лечение кариеса')).toBeInTheDocument()
  expect(within(prices).queryByText('Консультация')).not.toBeInTheDocument()
  await user.click(within(screen.getByRole('region', { name: 'Врачи' })).getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: /Выберите дату|Выберите день/ })).toBeInTheDocument()
})

test('«Врачи клиники»: языки приёма и пара слов о себе; «Записаться» у врача — запись сразу к нему', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())))
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  window.location.hash = '#/clinics'
  await user.click(await screen.findByRole('button', { name: /Врачи клиники/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Врачи клиники' })).toBeInTheDocument()
  expect(screen.getByText('Лечу бережно')).toBeInTheDocument()
  expect(screen.getByText('русский, кыргызский')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Записаться: Дастан Токтогулов' }))
  expect(await screen.findByRole('heading', { name: /Выберите дату|Выберите день/ })).toBeInTheDocument()
})
