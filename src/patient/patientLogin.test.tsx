import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { PatientLogin } from './PatientLogin'

const LINK = 'https://t.me/tish_test_bot?start=plogin_abcdefghijklmnopqrstuvwxyz012345'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('«Мой кабинет» вне Telegram: «Войти через Telegram» → бот → опрос → вошли — страница уходит на /my; без номера и пароля', async () => {
  const assign = vi.fn()
  const open = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  vi.stubGlobal('open', open)
  let polls = 0
  let header: string | null = null
  server.use(
    http.post('*/web/login/patient/start', ({ request }) => {
      header = request.headers.get('X-Dental-Web')
      return HttpResponse.json({ link: LINK, secondsLeft: 300 } satisfies Schemas['PatientLoginControllerStarted'])
    }),
    http.get('*/web/login/patient/status', () => {
      polls += 1
      // Первый ответ — при открытии экрана (ничего не ждём), дальше — ждём, потом «вошли»
      const state = polls === 1 ? 'none' : polls < 3 ? 'waiting' : 'done'
      return HttpResponse.json({ state, secondsLeft: 200, link: state === 'waiting' ? LINK : undefined } satisfies Schemas['PatientLoginControllerStatus'])
    }),
  )
  render(<PatientLogin />)
  expect(screen.getByRole('heading', { level: 1, name: 'Мой кабинет' })).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Войти через Telegram' }))
  expect(header).toBe('1')
  expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener')
  expect(await screen.findByText('Ждём подтверждения в Telegram…')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', LINK)
  await waitForSlow(() => expect(assign).toHaveBeenCalledWith('/my'), { timeout: 8000 })
})

test('на кыргызском и «Нет» в боте — понятно, что вход отменён', async () => {
  localStorage.setItem('clinic.lang', 'ky')
  server.use(http.get('*/web/login/patient/status', () => HttpResponse.json({ state: 'cancelled', secondsLeft: 0 } satisfies Schemas['PatientLoginControllerStatus'])))
  render(<PatientLogin />)
  expect(screen.getByRole('heading', { level: 1, name: 'Менин кабинетим' })).toBeInTheDocument()
  expect(await screen.findByRole('status')).toHaveTextContent('Кирүү Telegramда жокко чыгарылды.')
})

test('«Мой кабинет»: под входом — что даст Telegram, без второй кнопки', async () => {
  server.use(http.get('*/web/login/patient/status', () => HttpResponse.json({ state: 'none', secondsLeft: 0 } satisfies Schemas['PatientLoginControllerStatus'])))
  render(<PatientLogin />)
  const perks = screen.getByRole('complementary', { name: 'Подключите Telegram — так удобнее' })
  expect(perks).toHaveTextContent('Напомним о приёме')
  expect(perks.querySelector('a')).toBeNull()
  expect(await screen.findByRole('button', { name: 'Войти через Telegram' })).toBeInTheDocument()
})

test('«Мой кабинет»: под входом — что будет в кабинете (зубы в 3D, план с ценами, отчёт PDF, бонусы); кнопка входа — раньше витрины', () => {
  server.use(http.get('*/web/login/patient/status', () => HttpResponse.json({ state: 'none', secondsLeft: 0 } satisfies Schemas['PatientLoginControllerStatus'])))
  render(<PatientLogin />)
  const show = screen.getByRole('region', { name: 'Своё лечение — наглядно' })
  for (const name of ['Мои зубы в 3D', 'План лечения с ценами', 'Отчёт о зубах (PDF)', 'Бонусы и осмотры']) {
    expect(show).toHaveTextContent(name)
  }
  const login = screen.getByRole('button', { name: 'Войти через Telegram' })
  // Вход — первым в разметке (на телефоне — первый экран)
  expect(login.compareDocumentPosition(show) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('«Мой кабинет»: знак Tish в шапке ведёт на главную tish.kg', () => {
  server.use(http.get('*/web/login/patient/status', () => HttpResponse.json({ state: 'none', secondsLeft: 0 } satisfies Schemas['PatientLoginControllerStatus'])))
  render(<PatientLogin />)
  expect(screen.getByRole('link', { name: 'Tish — главная' })).toHaveAttribute('href', '/')
})
