import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { addDays, slotInstant, todayIn } from '../../lib/time'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { withSheet } from '../../test/planSheet'

/** Главная: прогресс плана, профосмотр ребёнка в «Семье», «Для вас» — тема после лечения и «Мои зубы», таймер. Всё вымышленное. */
type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']
type Plan = Schemas['PlanOffersPatientPlan']

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Тестова',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', code: 'abc123', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6, platformPasswordShort: false,
  bookings: [{ id: 9, startAt: slotInstant(addDays(todayIn(), 3), 600), status: 'SCHEDULED', doctorId: 1, doctorName: 'Айгерим Тестова', serviceName: 'Осмотр', patientId: 1, self: true, waiting: false }],
}

const smile: Smile = {
  reminders: false,
  checkups: [{ name: 'Айсулуу Тестова', self: false, lastVisit: '2026-03-01T05:00:00Z', clinicId: 1, clinicName: 'Стоматология «Тест»', months: 6, dueOn: '2026-09-01',
    state: 'DUE', canBook: true, current: true }],
  clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [], visits: [
    { id: 1, canRate: false, startAt: slotInstant(addDays(todayIn(), -5), 600), serviceName: 'Лечение каналов', doctorName: 'Айгерим Тестова', patientName: 'Айгуль Тестова', self: true,
      teeth: [{ number: 36, state: 'TREATING' }] }] }],
}

const plan: Plan = withSheet({
  id: 5, clinicName: 'Стоматология «Тест»', sentAt: '2026-11-03T05:00:00Z', totalSom: 21000, agreedAt: '2026-11-04T05:00:00Z',
  stages: [{ stage: 1, totalSom: 6000, items: [{ tooth: 36, title: 'Лечение каналов', priceSom: 6000 }] }, { stage: 2, totalSom: 15000, items: [{ tooth: 36, title: 'Коронка', priceSom: 15000 }] }],
  progress: { done: 1, total: 2, stagesDone: 1, stagesTotal: 2, leftSom: 15000, clinicId: 1, next: { stage: 2, tooth: 36, title: 'Коронка' } },
})

function fakeTelegram(openLink = vi.fn()) {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {}, openLink } }
  return openLink
}

afterEach(() => {
  delete window.Telegram
})

test('главная: прогресс плана, осмотр ребёнка — по разу; «Для вас» — тема после лечения каналов и «Мои зубы»; таймер', async () => {
  const openLink = fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
  )
  const user = userEvent.setup()
  renderApp()
  const block = await screen.findByRole('region', { name: 'Для вас' })
  expect(within(await screen.findByRole('region', { name: 'Ваше лечение' })).getByText('Пройдено 1 из 2')).toBeInTheDocument()
  // Осмотр ребёнка — в «Семье», без второй строки в «Важно»
  expect(screen.getAllByText(/Пора на профосмотр/)).toHaveLength(1)
  expect(within(screen.getByRole('region', { name: 'Семья' })).getByText(/Пора на профосмотр/)).toBeInTheDocument()
  // Чистка зубов — отдельная карточка на главной (BrushHome), не в «Для вас»
  expect(within(block).queryByRole('button', { name: /Чистка зубов/ })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Чистка зубов' })).toBeInTheDocument()
  expect(within(block).getByRole('button', { name: /Мои зубы/ })).toBeInTheDocument()

  await user.click(within(block).getByRole('button', { name: /Кровоточат дёсны/ }))
  // Урок открывается внутри приложения, а не уходит в браузер
  const gums = await screen.findByRole('dialog', { name: 'Дёсны: гингивит и пародонтит' })
  expect(openLink).not.toHaveBeenCalled()
  await user.click(within(gums).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog', { name: 'Дёсны: гингивит и пародонтит' })).not.toBeInTheDocument()

  await user.click(within(block).getByRole('button', { name: /После лечения: Пульпит и лечение каналов/ }))
  expect(await screen.findByRole('dialog', { name: /каналов|Пульпит/ })).toBeInTheDocument()
  expect(openLink).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')

  await user.click(within(screen.getByRole('region', { name: 'Чистка зубов' })).getByRole('button', { name: 'Начать' }))
  expect(await screen.findByRole('heading', { name: 'Чистка зубов' })).toBeInTheDocument()
})

test('визитов и плана нет — в «Для вас» только «Мои зубы» (здоровая формула и 3D), чистка зубов — карточкой на главной', async () => {
  fakeTelegram()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  renderApp()
  const block = await screen.findByRole('region', { name: 'Для вас' })
  expect(screen.getByRole('region', { name: 'Чистка зубов' })).toBeInTheDocument()
  expect(within(block).getByRole('button', { name: /Мои зубы/ })).toBeInTheDocument()
  expect(within(block).queryByText(/профосмотр/)).not.toBeInTheDocument()
})
