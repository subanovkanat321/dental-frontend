import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { renderApp } from '../test/fixtures'
import { onComputer } from '../test/patient'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Me = Schemas['BookingViewsMe']

/** Вымышленный пациент: вошёл на сайте (patientLogin) или в Telegram. */
const patient = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, category: 'Терапия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек, Шевченко 6', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

function backend(me: Me) {
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.post('*/web/logout', ({ request }) => {
      calls.push(`logout ${request.headers.get('X-Dental-Web')}`)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

test('вошёл на сайте: «Выйти» — в «Профиле», с подтверждением; «Остаться» — остаётся, «Выйти» — сервер гасит сессию и экран входа /my', async () => {
  const calls = backend(patient({ patientLogin: true }))
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign, reload: vi.fn() })
  window.history.replaceState(null, '', '/my')
  const user = userEvent.setup()
  renderApp()
  // Профиль — кружок в шапке, виден на любом экране
  await user.click(await screen.findByRole('link', { name: 'Профиль' }))
  await user.click(await screen.findByRole('button', { name: 'Выйти' }))
  let dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Выйти из кабинета на этом устройстве?')
  await user.click(within(dialog).getByRole('button', { name: 'Остаться' }))
  expect(calls).toEqual([])

  await user.click(screen.getByRole('button', { name: 'Выйти' }))
  dialog = await screen.findByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: 'Выйти' }))
  await waitForSlow(() => expect(assign).toHaveBeenCalledWith('/my'))
  expect(calls).toEqual(['logout 1'])
})

test('по-кыргызски на компьютере — «Чыгуу» внизу меню, с любого экрана', async () => {
  onComputer()
  backend(patient({ patientLogin: true, lang: 'ky' }))
  renderApp()
  expect(await screen.findByRole('button', { name: 'Чыгуу' })).toBeInTheDocument()
})

test('в Telegram Mini App «Выйти» нет: вход — сам Telegram', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  backend(patient())
  renderApp()
  await userEvent.click(await screen.findByRole('link', { name: 'Профиль' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Профиль' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument()
})
