import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { doorToLab, rememberDoor } from '../lib/door'
import { rememberLaunch } from '../lib/deepLink'
import { nav } from '../lib/outLinks'
import { renderApp } from '../test/fixtures'
import { fakeLab, menuItem, openLab, warmLab } from '../test/lab'
import { server } from '../test/server'

/** «Войти как»: в одном Telegram и лаборатория, и пациент. Люди и лаборатории вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => {
  localStorage.clear()
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
})
afterEach(() => {
  delete window.Telegram
  rememberLaunch('')
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

const me: Schemas['BookingViewsMe'] = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль Пробная', doctors: [], services: [], audience: 'MIXED',
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
}

test('пациент → «Профиль» → «Войти как»: кабинет лаборатории; без лаборатории карточки нет', async () => {
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  let here = true
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/lab', () => HttpResponse.json({ here, name: here ? 'Дент-Арт Проба' : undefined } satisfies Schemas['LabDoorControllerDoor'])),
  )
  const user = userEvent.setup()
  const { unmount } = renderApp()
  await user.click(await screen.findByRole('link', { name: 'Профиль' }))
  await user.click(await screen.findByRole('button', { name: 'Лаборатория «Дент-Арт Проба»' }))
  expect(go).toHaveBeenCalledWith('/l')
  unmount()

  here = false
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Профиль' })).toBeInTheDocument()
  expect(screen.queryByText('Войти как')).toBeNull()
})

test('кабинет из бота: номер не спрашиваем, устройство помнит выбор; «Я пациент» — обратно', async () => {
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  fakeLab()
  let state: 'none' | 'done' = 'none'
  const signed: (string | null)[] = []
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state } satisfies Schemas['LabLinkViewsLogin'])),
    http.post('*/api/patient/lab', ({ request }) => {
      signed.push(request.headers.get('Authorization'))
      state = 'done'
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = openLab()
  await waitFor(() => expect(menuItem('Настройки')).toBeInTheDocument())
  expect(signed).toEqual([expect.stringMatching(/^tma /)])
  rememberLaunch('?door=1')
  expect(doorToLab()).toBe(true)
  await user.click(menuItem('Настройки'))
  await user.click(within(await screen.findByRole('region', { name: 'Войти как' })).getByRole('button', { name: 'Я пациент' }))
  expect(go).toHaveBeenCalledWith('/')
  expect(doorToLab()).toBe(false)
})

test('этот Telegram номер не подтверждал — обычный вход, и уйти в пациенты можно и отсюда', async () => {
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: 'none' } satisfies Schemas['LabLinkViewsLogin'])),
    http.post('*/api/patient/lab', () => HttpResponse.json({ detail: 'нет' }, { status: 404 })),
  )
  openLab()
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Я пациент' })).toBeInTheDocument()
})

test('кнопки «Записаться» и «Моя запись» лабораторию не открывают, даже если в прошлый раз была она', () => {
  rememberDoor('lab')
  rememberLaunch('?screen=book')
  expect(doorToLab()).toBe(false)
  rememberLaunch('?door=1')
  expect(doorToLab()).toBe(true)
})
