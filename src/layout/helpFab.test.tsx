import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

afterEach(() => {
  window.location.hash = ''
  vi.unstubAllGlobals()
})

test('«Помощь» внизу меню (компьютер): список — чат первым, руководство, видео, техподдержка, отзыв, конфиденциальность, Instagram; чат открывается и закрывается', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/support/chat', () => HttpResponse.json({ ai: true, dailyLimit: 20, usedToday: 0, maxLength: 1000 })),
  )
  renderApp()
  // Пункт меню (не плавающая кнопка в углу: та закрывала последнюю строку таблиц)
  const item = await screen.findByRole('button', { name: 'Помощь' })
  expect(item.closest('aside')).toHaveClass('sidebar')
  expect(item).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(item)
  const menu = screen.getByRole('dialog', { name: 'Помощь' })
  expect(item).toHaveAttribute('aria-expanded', 'true')
  // Сверху — сжатая карусель «Новости и советы» (more/NewsCarousel.tsx; свои тесты — more/carousel.test.tsx)
  expect(await within(menu).findByRole('region', { name: 'Новости и советы' })).toHaveClass('compact')
  expect(within(menu).getAllByRole('button').filter((b) => !b.closest('.promo')).map((b) => b.querySelector('.menu-title')?.textContent)).toEqual([
    'Спросить помощника', 'Руководство', 'Написать в Tish', 'Конфиденциальность', 'Пройти тур ещё раз', 'Tish в Instagram',
  ])
  await userEvent.click(within(menu).getByRole('button', { name: /^Спросить помощника/ }))
  expect(screen.queryByRole('dialog', { name: 'Помощь' })).not.toBeInTheDocument()
  const chat = await screen.findByRole('complementary', { name: 'Помощь' })
  expect(await within(chat).findByText(/как что-то сделать в Tish/)).toBeInTheDocument()
  await userEvent.click(within(chat).getAllByRole('button', { name: 'Закрыть' }).at(-1)!)
  await waitForSlow(() => expect(screen.queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument())

  // Пункт списка — свой экран (#/help/…), «Помощь» подсвечена; Esc закрывает список
  await userEvent.click(item)
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Помощь' })).getByRole('button', { name: 'Руководство' }))
  expect(window.location.hash).toBe('#/help/guide')
  expect(await screen.findByRole('heading', { name: 'Руководство' })).toBeInTheDocument()
  expect(item).toHaveClass('active')
  await userEvent.click(item)
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Помощь' })).not.toBeInTheDocument()
  // Из «Настроек» группа «Помощь» ушла
  window.location.hash = '#/settings'
  const tabs = await screen.findByRole('navigation', { name: 'Подразделы: Настройки' })
  expect(within(tabs).queryByRole('link', { name: 'Руководство' })).not.toBeInTheDocument()
  // На главных экранах компьютера — круглая кнопка ассистента внизу справа (2026-11-30), тот же чат; значок — как в
  // середине нижнего меню телефона (волна и искра), без эмодзи 💬
  window.location.hash = '#/schedule'
  const fab = await screen.findByRole('button', { name: 'Ассистент Tish' })
  expect(fab).toHaveClass('help-fab')
  expect(fab.querySelector('svg.assist-icon')).not.toBeNull()
  expect(fab).not.toHaveTextContent('💬')
  // Нижнего меню на компьютере нет — и кнопки посередине нет
  expect(within(screen.getByRole('navigation', { name: 'Разделы' })).queryByRole('button', { name: 'Ассистент Tish' })).not.toBeInTheDocument()
})

test('телефон: ассистент Tish — кнопка посередине нижнего меню (между «Пациентами» и «Кассой»), не вкладка; плавающей «💬» нет; открывает и закрывает тот же чат', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/support/chat', () => HttpResponse.json({ ai: true, dailyLimit: 20, usedToday: 0, maxLength: 1000 })),
  )
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Разделы' })
  const ask = await within(nav).findByRole('button', { name: 'Ассистент Tish' })
  // Посередине — вкладка «Сообщество»: два раздела слева, «Касса» и «Ещё» справа (скрытые в «Ещё» разделы — не в счёт);
  // ассистент — кружок над ней, сразу после неё (2026-12-17, как в банковском приложении)
  const order = within(nav).getAllByRole('button').filter((b) => !b.closest('.nav-item.extra') && (b.classList.contains('nav') || b === ask))
    .map((b) => b.getAttribute('aria-label') ?? b.querySelector('span:not(.center-orb)')?.textContent)
  expect(order).toEqual(['Расписание', 'Пациенты', 'Сообщество', 'Ассистент Tish', 'Касса', 'Ещё'])
  // Кнопка, а не вкладка: не «текущая страница», открывает окно; значок — линейный SVG, подпись «Tish AI»
  expect(ask).not.toHaveAttribute('aria-current')
  expect(ask).toHaveAttribute('aria-haspopup', 'dialog')
  expect(ask).toHaveAttribute('aria-expanded', 'false')
  expect(ask.querySelector('svg.assist-icon')).not.toBeNull()
  expect(ask).toHaveTextContent('Tish AI')
  // Плавающей круглой «💬» над меню больше нет
  expect(document.querySelector('.help-fab')).toBeNull()
  expect(screen.queryByText('💬')).not.toBeInTheDocument()
  await userEvent.click(ask)
  expect(await screen.findByRole('complementary', { name: 'Помощь' })).toBeInTheDocument()
  expect(ask).toHaveAttribute('aria-expanded', 'true')
  // Ещё нажатие — закрыть
  await userEvent.click(ask)
  await waitForSlow(() => expect(screen.queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument())
  expect(ask).toHaveAttribute('aria-expanded', 'false')
  // Раздел остался прежним: кнопка не переключает вкладку
  expect(within(nav).getByRole('button', { current: 'page' })).toHaveAttribute('data-section', 'schedule')
})

test('телефон: «Ещё → Помощь» — страница «‹ Помощь» на весь экран, как разделы (не лист); пункт — свой экран, «назад» — в «Помощь», «‹» — в сетку', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Ещё' }))
  await userEvent.click(within(await screen.findByRole('region', { name: 'Ещё разделы' })).getByRole('button', { name: 'Помощь' }))
  await waitFor(() => expect(window.location.hash).toBe('#/help'))
  // Не лист поверх сетки, а страница со своей шапкой «‹ Помощь» и лупой — как «‹ Склад»
  expect(screen.queryByRole('dialog', { name: 'Помощь' })).not.toBeInTheDocument()
  const back = await screen.findByRole('button', { name: 'Помощь — назад в «Ещё»' })
  expect(within(back.closest('.mini-head') as HTMLElement).getByRole('button', { name: 'Поиск по Tish' })).toBeInTheDocument()
  const page = await screen.findByRole('region', { name: 'Помощь' })
  expect(screen.queryByRole('region', { name: 'Ещё разделы' })).not.toBeInTheDocument()
  // У каждого пункта свой оттенок иконки (data-icon → --ico-*, crm.css) и линейный значок: без эмодзи 🎬 и ↗
  const items = within(page).getAllByRole('button').filter((b) => b.classList.contains('menu-item'))
  expect(items.map((b) => b.getAttribute('data-icon'))).toEqual(['chat', 'guide', 'support', 'privacy', 'tour', 'instagram'])
  for (const b of items) expect(b.querySelector('.menu-ico svg')).not.toBeNull()
  expect(page).not.toHaveTextContent(/🎬|↗/)
  expect(within(page).getByRole('button', { name: /^Tish в Instagram/ }).querySelector('.menu-out svg')).not.toBeNull()
  // Пункт — свой экран (#/help/guide) новой записью; «‹ Назад» — обратно на страницу «Помощь»
  await userEvent.click(within(page).getByRole('button', { name: /^Руководство/ }))
  await waitFor(() => expect(window.location.hash).toBe('#/help/guide'))
  expect(screen.queryByRole('button', { name: 'Помощь — назад в «Ещё»' })).not.toBeInTheDocument()
  window.history.back()
  await waitFor(() => expect(window.location.hash).toBe('#/help'))
  expect(await screen.findByRole('region', { name: 'Помощь' })).toBeInTheDocument()
  // «‹ Помощь» — шаг назад, ровно в сетку
  await userEvent.click(await screen.findByRole('button', { name: 'Помощь — назад в «Ещё»' }))
  await waitFor(() => expect(window.location.hash).toBe('#/more'))
  expect(await screen.findByRole('region', { name: 'Ещё разделы' })).toBeInTheDocument()
  // Чат «Спросить помощника» со страницы открывается поверх
  await userEvent.click(within(await screen.findByRole('region', { name: 'Ещё разделы' })).getByRole('button', { name: 'Помощь' }))
  await userEvent.click(within(await screen.findByRole('region', { name: 'Помощь' })).getByRole('button', { name: /^Спросить помощника/ }))
  expect(await screen.findByRole('complementary', { name: 'Помощь' })).toBeInTheDocument()
})

test('«Помощь → Группа врачей Tish»: ссылка из «Сведений о платформе» открывается наружу; без ссылки пункта нет', async () => {
  const group = 'https://t.me/+tYKBuv9OgZ40YTky'
  let info: Schemas['PlatformInfoInfo'] = { doctorsGroupUrl: group, accessLog: false, accessNotify: false, accessRequiresGrant: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/platform-info', () => HttpResponse.json(info)),
  )
  const open = vi.fn()
  vi.stubGlobal('open', open)
  const view = renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Помощь' }))
  const menu = screen.getByRole('dialog', { name: 'Помощь' })
  const item = await within(menu).findByRole('button', { name: /^Группа врачей Tish/ })
  // Перед Instagram: обе — ссылки наружу
  expect(within(menu).getAllByRole('button').map((b) => b.querySelector('.menu-title')?.textContent).slice(-2))
    .toEqual(['Группа врачей Tish', 'Tish в Instagram'])
  await userEvent.click(item)
  expect(open).toHaveBeenCalledWith(group, '_blank', 'noopener')
  expect(screen.queryByRole('dialog', { name: 'Помощь' })).not.toBeInTheDocument()
  view.unmount()

  // Владелец очистил поле — пункта нет
  info = { accessLog: false, accessNotify: false, accessRequiresGrant: false }
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Помощь' }))
  const empty = screen.getByRole('dialog', { name: 'Помощь' })
  expect(await within(empty).findByRole('button', { name: /^Tish в Instagram/ })).toBeInTheDocument()
  expect(within(empty).queryByRole('button', { name: /Группа врачей/ })).not.toBeInTheDocument()
})
