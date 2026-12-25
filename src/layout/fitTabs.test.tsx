import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * Вкладки раздела из «Ещё» на телефоне (`SubTabs`): одна строка, листается пальцем (2026-12-25, владелец: «неудобно
 * переключить, только по стрелке вниз»), а «▾ Все вкладки» раскрывает все прямо под строкой. Вкладки пункта «Настроек»
 * (`ItemTabs`) — так же. Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

/** В jsdom нет раскладки: строка шириной `room`, вкладки по 100px, прокрутка — scrollLeft. */
function layout(room: number) {
  const row = (el: Element | null) => Boolean(el?.classList.contains('sub-tabs-list'))
  const define = (name: string, get: (el: HTMLElement) => number) =>
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return get(this) } })
  const index = (el: Element) => [...(el.parentElement?.children ?? [])].indexOf(el)
  define('clientWidth', (el) => (row(el) ? room : 0))
  define('scrollWidth', (el) => (row(el) ? el.children.length * 100 : 0))
  define('offsetWidth', (el) => (row(el.parentElement) ? 100 : 0))
  define('offsetLeft', (el) => (row(el.parentElement) ? index(el) * 100 : 0))
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (row(this)) return new DOMRect(0, 0, room, 44)
    return row(this.parentElement) ? new DOMRect(index(this) * 100 - this.parentElement!.scrollLeft, 0, 100, 44) : new DOMRect()
  })
}

const own = Object.fromEntries(['offsetWidth', 'offsetLeft', 'clientWidth', 'scrollWidth'].map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]))

beforeEach(phone)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
  for (const [name, d] of Object.entries(own)) {
    if (d) Object.defineProperty(HTMLElement.prototype, name, d)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
  }
})

/**
 * Раздел из «Ещё» (мини-приложение) со вкладками — «Склад» («Настройки», «Клиника», «Платформа» с 2026-12-10 — списком
 * пунктов, layout/SectionHub, sectionHub.test.tsx).
 */
test('Склад на 250px: все вкладки в строке, открытая последняя сама выезжает на виду; «▾» раскрывает все, выбор сворачивает', async () => {
  layout(250)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/stock/sterilization'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  expect(within(bar).getAllByRole('link').map((a) => a.textContent)).toEqual(['Остатки', 'Расходы на склад', 'Заказ', 'Инвентаризация', 'Стерилизация'])
  expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Стерилизация')
  await waitFor(() => expect(bar.querySelector('.sub-tabs-list')!.scrollLeft).toBeGreaterThanOrEqual(250))
  expect(bar).toHaveAttribute('data-more-start')
  const more = await within(bar).findByRole('button', { name: 'Все вкладки' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(more)
  expect(bar).toHaveAttribute('data-open')
  await userEvent.click(within(bar).getByRole('link', { name: 'Расходы на склад' }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/stock\/spending/))
  const after = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  await waitFor(() => expect(within(after).getByRole('link', { current: 'page' })).toHaveTextContent('Расходы на склад'))
  expect(after).not.toHaveAttribute('data-open')
})

test('раскрытый список: Esc и нажатие мимо — свернуть', async () => {
  layout(250)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/stock/materials'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  const more = await within(bar).findByRole('button', { name: 'Все вкладки' })
  await userEvent.click(more)
  expect(bar).toHaveAttribute('data-open')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(bar).not.toHaveAttribute('data-open'))
  await userEvent.click(within(bar).getByRole('button', { name: 'Все вкладки' }))
  expect(bar).toHaveAttribute('data-open')
  await userEvent.click(document.body)
  await waitFor(() => expect(bar).not.toHaveAttribute('data-open'))
})

test('всё влезло — кнопки «▾» нет, все вкладки в строке', async () => {
  layout(2000)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/stock/materials'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(5))
  expect(within(bar).queryByRole('button', { name: /^Все вкладки/ })).not.toBeInTheDocument()
})

test('«Настройки → Привлечение» на телефоне: вкладки пункта — одной строкой с прокруткой (как медкарта), все на месте, без «▾»', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/settings/attract/referral'
  renderApp()
  const tabs = await screen.findByRole('tablist', { name: 'Привлечение пациентов' })
  expect(tabs.closest('.item-strip')).not.toBeNull()
  expect(within(tabs).getAllByRole('tab').length).toBeGreaterThan(4)
  expect(within(tabs).getByRole('tab', { selected: true })).toHaveTextContent('Друзья')
  expect(screen.queryByRole('button', { name: /^Все вкладки/ })).not.toBeInTheDocument()
  await userEvent.click(within(tabs).getByRole('tab', { name: 'Промокоды' }))
  await waitFor(() => expect(within(screen.getByRole('tablist', { name: 'Привлечение пациентов' })).getByRole('tab', { selected: true })).toHaveTextContent('Промокоды'))
})
