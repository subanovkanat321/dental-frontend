import { readFileSync } from 'node:fs'

import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Ещё» — сетка значков, как в приложении «О!» (2026-12-09): внизу ежедневные разделы, остальные — значками в «Ещё» по
 * правам роли; значок открывает раздел на весь экран — «‹ Название» и свои вкладки; «‹» возвращает в сетку, и по ссылке
 * из бота тоже. Данные вымышленные.
 */

type Me = Schemas['BookingViewsMe']
const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, hasReception: true }
const assistant: Me = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

function as(who: Me, unread = 0) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/me/notifications/unread', () => HttpResponse.json({ unread })),
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Разделы' })
/** Кнопки нижнего меню, видимые на телефоне (остальные разделы — «extra», скрыты стилем). */
const bottom = () => [...nav().querySelectorAll<HTMLElement>('.nav-item:not(.extra) > .nav-row > .nav, .nav.more')].map((b) => b.textContent?.replace(/\d+$/, '').trim())
const tiles = (grid: HTMLElement) => [...grid.querySelectorAll('.more-tile-title')].map((t) => t.textContent)

async function openGrid() {
  await userEvent.click(within(await screen.findByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: /^Ещё/ }))
  return screen.findByRole('region', { name: 'Ещё разделы' })
}

beforeEach(phone)

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

test('руководитель: внизу три ежедневных раздела и «Ещё»; в сетке — разделы по правам и «Помощь», без того, что и так под рукой', async () => {
  as(me, 3)
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  expect(bottom()).toEqual(['Расписание', 'Пациенты', 'Касса', 'Ещё'])
  // Непрочитанные уведомления — числом на 🔔 вверху; на «Ещё» — только то, что ждёт внутри него (здесь ничего)
  expect(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 3' })).toHaveClass('phone-bell')
  expect(within(nav()).getByRole('button', { name: 'Ещё' }).querySelector('.nav-badge')).toBeNull()
  const grid = await openGrid()
  expect(window.location.hash).toBe('#/more')
  // «Сообщество» — вкладка внизу, уведомления — 🔔 вверху: плитками не повторяем (2026-12-27, владелец: «зачем дублировать?»)
  expect(tiles(grid)).toEqual(['Для пациента', 'Склад', 'Лаборатория', 'Клиника', 'Настройки', 'Помощь'])
  expect(nav().querySelector('.center-tab')).toHaveTextContent('Сообщество')
  // Шесть значков — по три в ряд
  expect(grid.querySelector('.more-grid')).toHaveClass('by-3')
  // Без числа — без кружка
  expect(within(grid).getByRole('button', { name: 'Склад' }).querySelector('.nav-badge')).toBeNull()
  // Свой аватар — лист «Я», поиск — сверху
  expect(within(grid).getByRole('button', { name: /^Айгерим Садыкова, руководитель/ })).toBeInTheDocument()
  expect(within(grid).getByRole('button', { name: 'Поиск по Tish' })).toBeInTheDocument()
})

test('регистратура: «Касса» внизу; в сетке те же разделы, внутри — по её правам (без «Кресел» и «До и после»)', async () => {
  as(reception)
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  expect(bottom()).toEqual(['Расписание', 'Пациенты', 'Касса', 'Ещё'])
  const grid = await openGrid()
  expect(tiles(grid)).toEqual(['Для пациента', 'Склад', 'Лаборатория', 'Клиника', 'Настройки', 'Помощь'])
  // «Клиника» регистратуры — без «Кресел» и «До и после» (права те же, что в меню)
  await userEvent.click(within(grid).getByRole('button', { name: 'Клиника' }))
  // Сначала — список пунктов (layout/SectionHub), по её правам
  const list = await screen.findByRole('region', { name: 'Клиника' })
  expect(within(list).getAllByRole('link').map((a) => a.querySelector('.hub-title')?.textContent)).toEqual(['О клинике', 'Персонал', 'Услуги и цены', 'Рабочее время'])
})

test('ассистент: «Кассы» нет — внизу «Склад» (его ежедневная работа), в сетке склада нет', async () => {
  as(assistant)
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  expect(bottom()).toEqual(['Расписание', 'Пациенты', 'Склад', 'Ещё'])
  const grid = await openGrid()
  expect(tiles(grid)).not.toContain('Склад')
  expect(tiles(grid)).not.toContain('Касса')
  expect(tiles(grid)).toContain('Лаборатория')
})

test('значок открывает раздел на весь экран: «‹ Склад» и вкладки; «‹» — шаг назад, ровно в сетку', async () => {
  as(me)
  window.location.hash = '/schedule'
  renderApp()
  const grid = await openGrid()
  const length = window.history.length
  await userEvent.click(within(grid).getByRole('button', { name: 'Склад' }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/stock/))
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  // Подразделы — вкладками (переключение — заменой адреса, без шагов «назад»)
  await userEvent.click(within(bar).getByRole('link', { name: 'Заказ' }))
  await waitFor(() => expect(window.location.hash).toBe('#/stock/purchase'))
  expect(screen.queryByRole('region', { name: 'Ещё разделы' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Склад — назад в «Ещё»' }))
  await waitFor(() => expect(window.location.hash).toBe('#/more'))
  expect(await screen.findByRole('region', { name: 'Ещё разделы' })).toBeInTheDocument()
  // Назад по истории, а не новая запись: «назад» телефона из сетки не вернёт в склад
  expect(window.history.length).toBeLessThanOrEqual(length + 1)
})

test('по ссылке (кнопка бота #/clinic/hours): «‹ Рабочее время» — в список «Клиники», «‹ Клиника» — в сетку, заменой адреса', async () => {
  as(me)
  window.location.hash = '/clinic/hours'
  renderApp()
  const toList = await screen.findByRole('button', { name: 'Рабочее время — назад в список «Клиника»' })
  const length = window.history.length
  await userEvent.click(toList)
  await waitFor(() => expect(window.location.hash).toBe('#/clinic'))
  await screen.findByRole('region', { name: 'Клиника' })
  expect(window.history.length).toBe(length)
  await userEvent.click(await screen.findByRole('button', { name: 'Клиника — назад в «Ещё»' }))
  await act(async () => { window.dispatchEvent(new HashChangeEvent('hashchange')) })
  await waitFor(() => expect(window.location.hash).toBe('#/more'))
  expect(await screen.findByRole('region', { name: 'Ещё разделы' })).toBeInTheDocument()
  expect(window.history.length).toBe(length)
})

test('раздел из «Ещё»: вкладки одной строкой (sub-tabs-mini), «?» — в шапке «‹ Название» рядом с лупой', async () => {
  as(me)
  window.location.hash = '/stock/materials'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  expect(bar).toHaveClass('sub-tabs-mini')
  const head = screen.getByRole('button', { name: 'Склад — назад в «Ещё»' }).closest('.mini-head')!
  // Место «?» — в шапке, перед лупой; в строке вкладок его нет
  expect(head.querySelector('.mini-help .sub-help')).not.toBeNull()
  expect(bar.querySelector('.sub-tabs-helps')).toBeNull()
  expect(within(head as HTMLElement).getByRole('button', { name: 'Поиск по Tish' })).toBeInTheDocument()
  // Открытая вкладка — ссылка с aria-current (не влезшие — под «▾», fitTabs.test.tsx)
  expect(within(bar).getByRole('link', { current: 'page' })).toBeInTheDocument()
})

test('«Для пациента» из «Ещё»: «?» страницы — в шапке «‹ Для пациента» у лупы, а не одной строкой под ней', async () => {
  as(me)
  window.location.hash = '/learn'
  renderApp()
  const head = (await screen.findByRole('button', { name: 'Для пациента — назад в «Ещё»' })).closest('.mini-head') as HTMLElement
  expect(await within(head).findByRole('button', { name: /Для пациента/, expanded: false })).toBeInTheDocument()
  // Заголовок страницы остаётся для читалок экрана, «?» в шапке страницы больше нет
  const h1 = screen.getByRole('heading', { level: 1, name: 'Для пациента' })
  expect(h1.closest('.page-head')!.querySelector('.help-hint')).toBeNull()
})

test('верх раздела из «Ещё» — без своего фона и линии (iPhone красит строку состояния цветом страницы), вкладки одной строкой, листаются', () => {
  // jsdom не применяет CSS — проверяем сами правила: шапка с белым фоном давала «серое, линия, белое» сверху (2026-12-10)
  const css = readFileSync('src/crm.css', 'utf8')
  const rule = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''
  const head = rule('.mini-head')
  expect(head).toMatch(/background: none/)
  expect(head).toMatch(/border: 0/)
  // Одной строкой и листается пальцем (2026-12-25): все вкладки ещё и под «▾» (fitTabs.test.tsx)
  const list = rule('.sub-tabs.sub-tabs-mini .sub-tabs-list')
  expect(list).toMatch(/flex-wrap: nowrap/)
  expect(list).toMatch(/overflow-x: auto/)
})

test('разделы внизу — без шапки «‹»: «Пациенты» как раньше, строкой «Пациенты · Все ▾»', async () => {
  as(me)
  window.location.hash = '/patients'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  expect(within(bar).getByRole('button', { name: /^Пациенты · Все: выбрать подраздел/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /назад в «Ещё»/ })).not.toBeInTheDocument()
})

test('платформа: красное число «Платформы» — на её значке и в сумме на «Ещё»', async () => {
  as({ ...me, owner: true, platform: true })
  server.use(http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: 1, applications: 1, payments: 0 })))
  window.location.hash = '/schedule'
  renderApp()
  expect(await within(await screen.findByRole('navigation', { name: 'Разделы' })).findByLabelText('Ещё: новое — 2')).toBeInTheDocument()
  const grid = await openGrid()
  const platform = within(grid).getByRole('button', { name: /^Платформа · / })
  expect(platform.querySelector('.nav-badge')).toHaveTextContent('2')
})
