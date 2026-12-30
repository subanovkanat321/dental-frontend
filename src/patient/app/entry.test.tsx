import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { rememberLaunch } from '../../lib/deepLink'
import { renderApp } from '../../test/fixtures'
import { inTelegram, openAt, patientBooking, patientMe, patientServer, WEB_CONFIG } from '../../test/patient'
import { server } from '../../test/server'

/**
 * Вход в приложение пациента (ADR 0011 бэкенда, дополнение): ссылка из бота /me#t=… — секрет сразу снят с адреса и обменян на сессию;
 * повторная ссылка — «Ссылка устарела» с кнопкой в бота; в Telegram — сразу главная (?screen=cabinet). Люди и клиники вымышленные.
 */
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd'

afterEach(() => {
  openAt('/')
  rememberLaunch('')
  delete window.Telegram
})

test('ссылка из бота: секрет сразу уходит из адреса и телом POST меняется на сессию — открывается главная', async () => {
  openAt(`/me#t=${TOKEN}`)
  let entered = false
  let sent: { token?: string } | null = null
  let header: string | null = null
  patientServer()
  server.use(
    http.get('*/api/patient/me', () => (entered ? HttpResponse.json(patientMe({ patientLogin: true, booking: patientBooking() })) : HttpResponse.json({ detail: 'Войдите' }, { status: 401 }))),
    http.post('*/web/login/patient/link', async ({ request }) => {
      header = request.headers.get('X-Dental-Web')
      sent = await request.json() as { token?: string }
      entered = true
      return HttpResponse.json({ state: 'done' } satisfies Schemas['CabinetLinkControllerEntered'])
    }),
  )
  renderApp()
  // Секрета в адресе уже нет — ни в истории, ни в закладке
  expect(window.location.hash).toBe('')
  expect(window.location.pathname).toBe('/me')
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Жылдыз!' })).toBeInTheDocument()
  expect(sent).toEqual({ token: TOKEN })
  expect(header).toBe('1')
  const next = screen.getByRole('region', { name: 'Ваш ближайший приём' })
  expect(within(next).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(next).getByRole('button', { name: 'Перенести' })).toBeInTheDocument()
  // Остались на /me: обновили страницу — тот же кабинет, а не страница входа сайта
  await userEvent.click(within(next).getByRole('button', { name: 'Подробнее' }))
  await waitFor(() => expect(window.location.pathname + window.location.hash).toBe('/me#/visit/30'))
})

test('ссылку уже использовали — «Ссылка устарела» и кнопка в бота за новой', async () => {
  openAt(`/me#t=${TOKEN.replace('A', 'Z')}`)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 })),
    http.post('*/web/login/patient/link', () => HttpResponse.json({ detail: 'Ссылка устарела', code: 'link-expired' }, { status: 410 })),
    http.get('*/web/config', () => HttpResponse.json(WEB_CONFIG)),
  )
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Ссылка устарела' })).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: 'Открыть бота Tish' })).toHaveAttribute('href', 'https://t.me/tish_test_bot?start=cabinet')
  expect(screen.getByRole('link', { name: 'Войти через Telegram' })).toHaveAttribute('href', '/my')
  expect(window.location.hash).toBe('')
})

test('/me без входа и без ссылки — подсказка открыть кабинет из бота', async () => {
  openAt('/me')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 })),
    http.get('*/web/config', () => HttpResponse.json(WEB_CONFIG)),
  )
  renderApp()
  expect(await screen.findByText(/напишите боту \/cabinet/)).toBeInTheDocument()
})

test('в Telegram (кнопка «🌐 Мой кабинет») — главная, даже если записей впереди нет', async () => {
  inTelegram()
  openAt('/?screen=cabinet')
  patientServer()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Здравствуйте, Жылдыз!' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Записей пока нет' })).toBeInTheDocument()
})

test.each([
  ['smile', 'Лечение'], ['papers', 'Оплаты и документы'], ['family', 'Семья Тестовых'], ['bonuses', 'Бонусы'], ['brush', 'Чистка зубов'], ['teeth', 'Мои зубы'], ['find', 'Найти стоматолога'],
])('кнопка бота ?screen=%s открывает «%s»', async (asked, title) => {
  inTelegram()
  openAt(`/?screen=${asked}`)
  patientServer({ me: patientMe({ booking: patientBooking() }) })
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
})
