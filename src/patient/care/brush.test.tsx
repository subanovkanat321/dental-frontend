import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { todayIn } from '../../lib/time'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'

/** «🪥 Чистка зубов»: таймер по четвертям, серия в этом телефоне, вечернее напоминание только по согласию. */
type Me = Schemas['BookingViewsMe']

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Тестова',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: true, maxRelatives: 6, platformPasswordShort: false,
}

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  vi.useRealTimers()
  delete window.Telegram
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

test('2 минуты по четвертям: подсказка, пауза, «готово» и +1 к серии', async () => {
  fakeTelegram()
  localStorage.clear()
  window.history.replaceState(null, '', '/?screen=brush')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/brush-reminder', () => HttpResponse.json({ enabled: false, hour: 21 })),
  )
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Чистка зубов' })).toBeInTheDocument()
  expect(screen.getByRole('timer')).toHaveTextContent('2:00')
  expect(screen.getByText('Дочистите до конца — начнётся серия дней.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Начать' }))
  expect(screen.getByText('Верх справа')).toBeInTheDocument()
  await act(async () => { vi.advanceTimersByTime(31_000) })
  expect(screen.getByText('Верх слева')).toBeInTheDocument()
  expect(screen.getByText('Четверть 2 из 4')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Пауза' }))
  expect(screen.getByRole('button', { name: 'Продолжить' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Продолжить' }))
  await act(async () => { vi.advanceTimersByTime(91_000) })
  expect(screen.getByText('Готово! Зубы чистые 🎉')).toBeInTheDocument()
  expect(screen.getByText('🔥 1 дн. подряд')).toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem('tish.brush.days')!)).toEqual({ [todayIn()]: 1 })
})

test('напоминание: выключено по умолчанию, включил — выбрал час', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=brush')
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/brush-reminder', () => HttpResponse.json({ enabled: false, hour: 21 })),
    http.put('*/api/patient/brush-reminder', async ({ request }) => {
      const body = await request.json() as { enabled: boolean; hour: number }
      sent.push(body)
      return HttpResponse.json(body)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const box = await screen.findByRole('switch', { name: /Напоминать вечером в боте/ })
  expect(box).not.toBeChecked()
  // Выключено — час не спрашиваем
  expect(screen.queryByRole('group', { name: 'Во сколько' })).not.toBeInTheDocument()
  await user.click(box)
  expect(await screen.findByText('Напомним в 21:00')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '20:00' }))
  expect(await screen.findByText('Напомним в 20:00')).toBeInTheDocument()
  expect(sent).toEqual([{ enabled: true, hour: 21 }, { enabled: true, hour: 20 }])
})
