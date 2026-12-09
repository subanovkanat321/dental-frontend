import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { mouthsOf } from './mouths'

/** «🦷 Мои зубы»: формула по визитам и плану, история зуба, свои и ребёнка. Люди и клиники вымышленные. */
type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']
type Plan = Schemas['PlanOffersPatientPlan']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
})

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова', phone: '996700000001',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false,
}

const smile: Smile = {
  reminders: false, checkups: [],
  clinics: [
    { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [], visits: [
      { id: 2, canRate: false, startAt: '2026-10-05T05:00:00Z', serviceName: 'Пломба', doctorName: 'Айгерим Тестова', patientName: 'Жылдыз Тестова', self: true,
        teeth: [{ number: 36, state: 'FILLING' }] },
      { id: 3, canRate: false, startAt: '2026-10-06T05:00:00Z', serviceName: 'Осмотр ребёнка', doctorName: 'Айгерим Тестова', patientName: 'Айсулуу Тестова', self: false,
        teeth: [{ number: 54, state: 'CARIES' }] },
    ] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: true, upcoming: [], visits: [
      { id: 1, canRate: false, startAt: '2026-03-01T05:00:00Z', serviceName: 'Лечение кариеса', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
        teeth: [{ number: 36, state: 'TREATING' }, { number: 11, state: 'FILLING' }] },
    ] },
  ],
}

const plan: Plan = {
  id: 7, clinicName: 'Стоматология «Тест»', sentAt: '2026-10-05T06:00:00Z', totalSom: 9000,
  stages: [{ stage: 1, totalSom: 9000, items: [{ tooth: 46, title: 'Лечение каналов', priceSom: 9000 }] }],
  chart: { dentition: 'PERMANENT', teeth: [{ number: 46, state: 'CARIES', surfaces: [], stages: [1] }] },
}

test('mouthsOf: свои зубы первыми, история новыми первыми, план — к своим', () => {
  const mouths = mouthsOf(smile, [plan])
  expect(mouths.map((m) => m.name)).toEqual([null, 'Айсулуу Тестова'])
  expect(mouths[0]!.history.get(36)!.map((e) => e.state)).toEqual(['FILLING', 'TREATING'])
  expect(mouths[0]!.plan?.id).toBe(7)
  expect(mouths[1]!.plan).toBeUndefined()
})

test('из «Моей улыбки» — «Мои зубы»: нажал на зуб — его история и план', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  expect(await screen.findByRole('heading', { name: 'Мои зубы' })).toBeInTheDocument()
  expect(screen.getByText('Пломбы: 2')).toBeInTheDocument()
  expect(screen.getByText('В плане: 1')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /^36 · пломба/ }))
  const card = screen.getByRole('region', { name: /^36 — первый моляр, низ слева/ })
  expect(within(card).getByText('Сейчас: пломба')).toBeInTheDocument()
  const rows = within(card).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('5 октября 2026')
  expect(rows[1]).toHaveTextContent('лечится')
  expect(rows[1]).toHaveTextContent('Улыбка Б')

  // Зуб в плане: этап и «Открыть план»
  await user.click(screen.getByRole('button', { name: /^46 · кариес/ }))
  const planned = screen.getByRole('region', { name: /^46 —/ })
  expect(within(planned).getByText('Лечение каналов')).toBeInTheDocument()
  expect(within(planned).getByText('Визитов с этим зубом ещё не было.')).toBeInTheDocument()

  // Ребёнок — своим чипом, молочный зуб
  await user.click(screen.getByRole('button', { name: 'Айсулуу Тестова' }))
  await user.click(screen.getByRole('button', { name: /^54 · кариес/ }))
  expect(screen.getByRole('region', { name: 'Зуб 54 (молочный)' })).toBeInTheDocument()
})

test('зубов ещё нет — входа «Мои зубы» нет', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json({ ...smile, clinics: [{ ...smile.clinics![1]!, visits: [{ ...smile.clinics![1]!.visits![0]!, teeth: [] }] }] })),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  expect(await screen.findByText('🏥 Улыбка Б')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Мои зубы/ })).not.toBeInTheDocument()
})
