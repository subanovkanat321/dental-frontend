import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { OFFER } from '../lib/brand'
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
  // «Вход» спрашивает, кто входит: клиника или лаборатория (homeLogin.test.tsx)
  expect(nav.getByRole('button', { name: 'Вход' })).toHaveAttribute('aria-expanded', 'false')
  // Залита на первом экране только «Найти» пациента
  expect(screen.getByRole('button', { name: 'Найти' })).toHaveClass('home-btn-primary')
  // Полоса сверху — клиникам и лабораториям, на любом экране
  expect(screen.getByRole('link', { name: /Всё о Tish для клиник/ })).toHaveAttribute('href', '/about')
  expect(screen.getByRole('link', { name: /Tish для лабораторий/ })).toHaveAttribute('href', '/labs')
})

test('главная: «Регистрация клиники» — в шапке, на карточке для клиник и в подвале, без старых слов; по-кыргызски — «Клиниканы каттоо»', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({})))
  const user = userEvent.setup()
  render(<Home />)
  const door = within(await screen.findByRole('group', { name: 'Программа для стоматологии' }))
  expect(door.getByRole('link', { name: OFFER })).toHaveAttribute('href', '/start?from=home')
  const signups = screen.getAllByRole('link', { name: OFFER })
  expect(signups).toHaveLength(3)
  for (const a of signups) expect(a.getAttribute('href')).toMatch(/^\/start\?from=(header|home)$/)
  for (const old of [/^Начать$/, /Начать бесплатно/, /Подключить клинику/, /Подключитесь бесплатно/, /Оставьте заявку/]) {
    expect(screen.queryByRole('link', { name: old })).not.toBeInTheDocument()
  }
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  const nav = within(screen.getByRole('navigation', { name: 'Башкы меню' }))
  expect(nav.getByRole('link', { name: 'Клиниканы каттоо' })).toHaveAttribute('href', '/start?from=header')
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
