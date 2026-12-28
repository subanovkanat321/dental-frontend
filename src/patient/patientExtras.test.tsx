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
 * Приём пациента: «В календарь», «Как добраться», «Талон»; поиск, когда клиник ещё нет. Остальные экраны приложения —
 * рядом с их кодом (app/*.test.tsx). Все люди — вымышленные.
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

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

test('приём в браузере: «В календарь» скачивает .ics именно этого приёма, рядом — «Google Календарь»; «Как добраться» — 2ГИС', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.get('*/api/patient/booking/calendar', ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
      return new HttpResponse('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { headers: { 'Content-Type': 'text/calendar' } })
    }),
  )
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const opened = vi.fn()
  vi.stubGlobal('open', opened)
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('navigation', { name: 'Разделы' })).getByRole('link', { name: 'Приёмы' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Приёмы' })).toBeInTheDocument()
  // Приём ребёнка — файл именно на него
  await user.click(screen.getByRole('button', { name: /Осмотр.*Айсулуу/ }))
  await user.click(await screen.findByRole('button', { name: 'В календарь' }))
  await waitForSlow(() => expect(asked).toEqual(['10']))
  await user.click(screen.getByRole('button', { name: 'Google Календарь' }))
  expect(String(opened.mock.calls.at(-1)?.[0])).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/)
  await user.click(screen.getByRole('button', { name: 'Как добраться' }))
  expect(opened).toHaveBeenCalledWith('https://2gis.kg/bishkek/firm/1', '_blank', 'noopener')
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

test('«Талон» на карточке приёма открывает экран талона, а не скачивает файл', async () => {
  const downloaded: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ patientLogin: true }))),
    http.get('*/api/patient/booking/ticket', ({ request }) => {
      downloaded.push(request.url)
      return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
    }),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Ваш ближайший приём' })
  await user.click(within(card).getByRole('button', { name: 'Талон' }))
  expect(await screen.findByRole('button', { name: /Скачать талон/ })).toBeInTheDocument()
  expect(downloaded).toEqual([])
})
