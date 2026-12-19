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

test('главная: ближайший приём (врач, когда, услуга, клиника) и «Подробнее»; быстрые действия — врачи и клиника', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient())), http.get('*/api/patient/plans', () => HttpResponse.json([])))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Здравствуйте, Айгуль!' })).toBeInTheDocument()
  const card = screen.getByRole('region', { name: 'Ваш ближайший приём' })
  expect(within(card).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(card).getByText('Терапевт')).toBeInTheDocument()
  expect(within(card).getByText(`📅 ${whenAt('ru', at)}`)).toBeInTheDocument()
  expect(within(card).getByText(/Лечение кариеса/)).toBeInTheDocument()
  expect(within(card).getByText(/Стоматология «Тест»/)).toBeInTheDocument()
  expect(within(card).getByText('✅ Подтверждена')).toBeInTheDocument()

  const quick = screen.getByRole('navigation', { name: 'Быстрые действия' })
  expect(within(quick).getAllByRole('button').map((b) => b.textContent)).toEqual(['📅Записаться', '🧑‍⚕️Врачи', '🗂️Мои визиты', '🏥Клиника'])
  await user.click(within(quick).getByRole('button', { name: 'Врачи' }))
  expect(await screen.findByRole('heading', { name: 'Врачи клиники' })).toBeInTheDocument()
  expect(screen.getByText('Лечу бережно')).toBeInTheDocument()
  expect(screen.getByText('🗣 русский, кыргызский')).toBeInTheDocument()
  // «Записаться» у врача — запись сразу к нему: шаг врача пропущен
  await user.click(screen.getByRole('button', { name: 'Записаться: Дастан Токтогулов' }))
  expect(await screen.findByRole('heading', { name: /Выберите дату|Выберите день/ })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Главная' }))
  await user.click(within(screen.getByRole('navigation', { name: 'Быстрые действия' })).getByRole('button', { name: 'Клиника' }))
  expect(await screen.findByRole('heading', { name: 'О клинике' })).toBeInTheDocument()
  expect(screen.getByText('Бишкек, Шевченко 6')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')

  await user.click(screen.getByRole('button', { name: 'Главная' }))
  await user.click(await screen.findByRole('button', { name: 'Подробнее' }))
  expect(await screen.findByRole('heading', { name: 'Ваша запись' })).toBeInTheDocument()
})

test('главная по-кыргызски: отмена вторым нажатием по id записи; записей не осталось — запись', async () => {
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
  await user.click(within(card).getByRole('button', { name: 'Жазылууну жокко чыгаруу' }))
  expect(cancelled).toEqual([])
  await user.click(within(card).getByRole('button', { name: /Чын эле жокко чыгарасызбы/ }))
  expect(await screen.findByRole('heading', { name: 'Тиш дарыгерине жазылуу' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Жазылуу жокко чыгарылды')
  expect(cancelled).toEqual(['9'])
})

test('главная без записей (вкладка): «Записей пока нет» и «Записаться»', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patient({ booking: undefined, bookings: [] }))))
  const user = userEvent.setup()
  renderApp()
  // Без записи первым остаётся сама запись
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Главная' }))
  const empty = await screen.findByRole('region', { name: 'Записей пока нет' })
  await user.click(within(empty).getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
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
  await user.click(within(await screen.findByRole('navigation', { name: 'Быстрые действия' })).getByRole('button', { name: 'Клиника' }))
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
  await user.click(within(screen.getByRole('region', { name: 'Врачи' })).getByRole('button', { name: /Дастан Токтогулов/ }))
  expect(await screen.findByRole('heading', { name: /Выберите дату|Выберите день/ })).toBeInTheDocument()
})
