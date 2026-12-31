import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { withSheet } from '../../test/planSheet'

/** «Ваше лечение»: прогресс плана с сервера и запись на следующий шаг с услугой и врачом. Всё вымышленное. */
type Me = Schemas['BookingViewsMe']
type Plan = Schemas['PlanOffersPatientPlan']

const PLAN: Plan = withSheet({
  id: 5, clinicName: 'Стоматология «Тест»', sentAt: '2026-11-03T05:00:00Z', validUntil: '2026-12-31', totalSom: 25500, agreedAt: '2026-11-04T05:00:00Z',
  stages: [
    { stage: 1, totalSom: 10500, items: [{ tooth: 36, title: 'Лечение каналов', priceSom: 8000 }, { title: 'Профчистка', priceSom: 2500 }] },
    { stage: 2, totalSom: 15000, items: [{ tooth: 36, title: 'Коронка', priceSom: 15000 }] },
  ],
  progress: { done: 2, total: 3, stagesDone: 1, stagesTotal: 2, leftSom: 15000, clinicId: 1, next: { stage: 2, tooth: 36, title: 'Коронка', serviceTypeId: 7, doctorId: 2 } },
})

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Тестова',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }, { id: 2, fullName: 'Бакыт Тестов', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }, { id: 7, name: 'Коронка', durationMinutes: 60, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6, platformPasswordShort: false,
}

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

test('план: «Пройдено 2 из 3», остаток, дальше — коронка; запись на шаг — сразу с услугой и врачом', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=plan')
  let switched = false
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/plans', () => HttpResponse.json([PLAN])),
    http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, checkups: [], clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true }] })),
    http.put('*/api/patient/clinic', () => { switched = true; return new HttpResponse(null, { status: 204 }) }),
    http.get('*/api/patient/free-days', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Ваше лечение' })
  expect(within(card).getByText('Пройдено 2 из 3')).toBeInTheDocument()
  expect(within(card).getByText(/Этапов завершено: 1 из 2/)).toBeInTheDocument()
  expect(within(card).getByText('Дальше: Коронка · зуб 36')).toBeInTheDocument()
  expect(within(card).getByText('Осталось к оплате: 15 000 сом')).toBeInTheDocument()
  expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
  // «Следующий шаг» с первого этапа больше не предлагаем — лечение уже идёт
  expect(screen.queryByRole('region', { name: 'Следующий шаг' })).not.toBeInTheDocument()

  await user.click(within(card).getByRole('button', { name: 'Записаться на следующий шаг' }))
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  expect(screen.getByText('Коронка')).toBeInTheDocument()
  expect(screen.getByText('Бакыт Тестов')).toBeInTheDocument()
  expect(switched).toBe(false)
})

test('план ещё не начат и не согласован — прогресса нет, есть «Следующий шаг» с записью на первый этап', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=plan')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/plans', () => HttpResponse.json([{ ...PLAN, agreedAt: undefined, progress: { ...PLAN.progress!, done: 0, stagesDone: 0 } }])),
  )
  renderApp()
  const next = await screen.findByRole('region', { name: 'Следующий шаг' })
  expect(next).toHaveTextContent('Запишитесь на этап 1')
  expect(within(next).getByRole('button', { name: 'Записаться' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Ваше лечение' })).not.toBeInTheDocument()
})

test('всё сделано — «Лечение по плану завершено» и напоминание о профосмотре', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=plan')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/plans', () => HttpResponse.json([{ ...PLAN, progress: { done: 3, total: 3, stagesDone: 2, stagesTotal: 2, leftSom: 0, clinicId: 1 } }])),
  )
  renderApp()
  expect(await screen.findByRole('heading', { name: '🎉 Лечение по плану завершено' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Записаться на следующий шаг' })).not.toBeInTheDocument()
})
