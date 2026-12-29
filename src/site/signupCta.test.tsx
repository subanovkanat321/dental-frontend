import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { HELP_FORM, HELP_OFFER, OFFER } from '../lib/brand'
import { server } from '../test/server'
import { Directory } from './Directory'
import { Home } from './Home'
import { SiteHeader } from './SiteHeader'

/**
 * Одна кнопка «Регистрация клиники» везде и вторая — «Помогите подключить» (2026-12-11, владелец: «давай уберём
 * [разнобой] сразу начать / регистрация»; «добавь ещё что-то заметнее, типа регистрация»). Метки from= — для «Аналитики».
 */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('главная: «Регистрация клиники» в шапке (from=header), не залита — первый экран остаётся пациентам', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({})))
  render(<Home />)
  const nav = within(await screen.findByRole('navigation', { name: 'Главное меню' }))
  const signup = nav.getByRole('link', { name: OFFER })
  expect(signup).toHaveAttribute('href', '/start?from=header')
  expect(signup).not.toHaveClass('home-btn-primary')
  // «Для клиник» — на месте; «Вход» спрашивает, кто входит: клиника или лаборатория (homeLogin.test.tsx)
  expect(nav.getByRole('link', { name: 'Для клиник' })).toHaveAttribute('href', '/about')
  expect(nav.getByRole('button', { name: 'Вход' })).toHaveAttribute('aria-expanded', 'false')
  // Залита на первом экране только «Найти» пациента
  expect(screen.getByRole('button', { name: 'Найти' })).toHaveClass('home-btn-primary')
  // Под поиском — к главе для клиник (телефон: «Для клиник» из шапки уходит сюда)
  expect(screen.getByRole('link', { name: 'Что умеет Tish ↓' })).toHaveAttribute('href', '#for-clinics')
})

test('глава «Для клиник»: «Регистрация клиники» (from=home) и вторая кнопка «Помогите подключить» — без старых слов', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({})))
  render(<Home />)
  const how = within(await screen.findByRole('region', { name: 'Как начать за 5 минут' }))
  expect(how.getByText('Нажмите «Регистрация клиники»')).toBeInTheDocument()
  expect(how.getByRole('link', { name: OFFER })).toHaveAttribute('href', '/start?from=home')
  expect(how.getByRole('link', { name: HELP_OFFER })).toHaveAttribute('href', HELP_FORM)
  const signups = screen.getAllByRole('link', { name: OFFER })
  // шапка + первый экран главы + «Как начать» + последний призыв + липкая на телефоне + подвал
  expect(signups.length).toBeGreaterThanOrEqual(5)
  for (const a of signups) expect(a.getAttribute('href')).toMatch(/^\/start\?from=(header|home)$/)
  for (const old of [/^Начать$/, /Начать бесплатно/, /Подключить клинику/, /Подключитесь бесплатно/, /Оставьте заявку/]) {
    expect(screen.queryByRole('link', { name: old })).not.toBeInTheDocument()
  }
})

test('главная по-кыргызски: «Клиниканы каттоо» и «Туташтырууга жардам бериңиз»', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({})))
  const user = userEvent.setup()
  render(<Home />)
  await user.click(await screen.findByRole('button', { name: 'Кыргызча' }))
  const nav = within(screen.getByRole('navigation', { name: 'Башкы меню' }))
  expect(nav.getByRole('link', { name: 'Клиниканы каттоо' })).toHaveAttribute('href', '/start?from=header')
  expect(screen.getAllByRole('link', { name: 'Туташтырууга жардам бериңиз' })[0]).toHaveAttribute('href', HELP_FORM)
})

test('шапка страниц сайта: «Для клиник» и «Регистрация клиники» (from=header); на /join — без неё', () => {
  const { unmount } = render(<SiteHeader />)
  const nav = within(screen.getByRole('navigation', { name: 'Навигация' }))
  expect(nav.getByRole('link', { name: 'Для клиник' })).toHaveAttribute('href', '/about')
  expect(nav.getByRole('link', { name: OFFER })).toHaveAttribute('href', '/start?from=header')
  expect(nav.getByRole('link', { name: 'Назад' })).toBeInTheDocument()
  unmount()
  render(<SiteHeader signup={false} />)
  expect(screen.queryByRole('link', { name: OFFER })).not.toBeInTheDocument()
})

test('каталог /clinics: «Регистрация клиники» в шапке на языке страницы', async () => {
  window.history.replaceState(null, '', '/clinics?lang=ky')
  render(<Directory />)
  const nav = within(screen.getByRole('navigation', { name: 'Навигация' }))
  expect(await nav.findByRole('link', { name: 'Клиниканы каттоо' })).toHaveAttribute('href', '/start?from=header')
})
