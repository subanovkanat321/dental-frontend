import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Me = Schemas['BookingViewsMe']

afterEach(() => {
  delete window.Telegram
})

/** Вымышленная пациентка в Telegram. */
const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 30, fullName: 'Айгуль Асанова', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 8, name: 'Брекеты: коррекция', durationMinutes: 30, category: 'Ортодонтия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек', phones: ['996555000111'], independentDoctors: false,
    listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6,
  platformPasswordShort: false, bookings: [],
}

const smile = (daysAgo: number) => ({ reminders: false, checkups: [], clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true,
  canBook: true, upcoming: [], visits: [{ id: 3, startAt: slotInstant(addDays(todayIn(), -daysAgo), 600), serviceName: 'Брекеты: коррекция',
    doctorName: 'Айгерим Садыкова', patientName: 'Айгуль Асанова', self: true, teeth: [], canRate: false, doctorId: 1, serviceTypeId: 8 }] }] })

function open(daysAgo: number) {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/api/patient/bonuses', () => HttpResponse.json([])),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile(daysAgo))),
  )
  window.history.replaceState(null, '', '/my')
  renderApp()
}

test('после коррекции брекетов — «Записаться через месяц»: тот же врач и время, через 4 недели', async () => {
  const asked: string[] = []
  server.use(http.get('*/api/patient/slots', ({ request }) => {
    asked.push(new URL(request.url).search)
    return HttpResponse.json({ starts: [], bookingEnabled: true })
  }), http.get('*/api/patient/free-days', () => HttpResponse.json([])), http.get('*/api/patient/short-days', () => HttpResponse.json([])))
  open(2)
  await userEvent.setup().click(await screen.findByRole('button', { name: /^Записаться через месяц/ }))
  await waitForSlow(() => expect(asked.join()).toContain(`date=${addDays(todayIn(), 26)}`))
  expect(asked.join()).toContain('doctorId=1')
  expect(asked.join()).toContain('serviceTypeId=8')
})

test('коррекция была давно — не предлагаем', async () => {
  open(90)
  await screen.findAllByText(/Тест/)
  expect(screen.queryByRole('button', { name: /^Записаться через месяц/ })).not.toBeInTheDocument()
})
