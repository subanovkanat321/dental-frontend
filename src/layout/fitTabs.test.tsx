import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { fitTabs, MORE_W } from './fitRow'

/**
 * Вкладки на телефоне без прокрутки вбок (2026-12-10, владелец: «не прокручивать направо, а кнопку вниз поставим и по
 * нему уже откроем все вкладки»): в строке — что влезло целиком, открытая — всегда, «▾ Все вкладки» раскрывает все прямо
 * под строкой. Раздел из «Ещё» (`SubTabs`). Вкладки пункта «Настроек» (`ItemTabs`) с 2026-12-10 — строкой с прокруткой. Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

/** В jsdom нет раскладки: строка шириной `room`, каждая вкладка (в скрытой копии для замера) — 100px. */
function layout(room: number) {
  const rowOf = (el: HTMLElement) => el.classList.contains('sub-tabs-mini')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return rowOf(this) ? room : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.parentElement?.classList.contains('fit-measure') ? 100 : 0 },
  })
}

const own = Object.fromEntries(['offsetWidth', 'clientWidth'].map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]))

beforeEach(phone)

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  for (const [name, d] of Object.entries(own)) {
    if (d) Object.defineProperty(HTMLElement.prototype, name, d)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
  }
})

describe('fitTabs — какие вкладки в строке', () => {
  test('всё влезло — null (без кнопки); нет раскладки — тоже', () => {
    expect(fitTabs([100, 100, 100], 300, 0, 0)).toBeNull()
    expect(fitTabs([100, 100, 100], 0, 0, 2)).toBeNull()
  })
  test('не влезло — по порядку, сколько помещается рядом с «▾»', () => {
    expect(fitTabs([100, 100, 100, 100], 300 + MORE_W, 0, 0)).toEqual([0, 1, 2])
    expect(fitTabs([100, 100, 100, 100], 350, 4, 1)).toEqual([0, 1])
  })
  test('открытая не влезла — встаёт вместо последних, порядок прежний', () => {
    expect(fitTabs([100, 100, 100, 100, 100], 360, 0, 4)).toEqual([0, 1, 4])
    expect(fitTabs([100, 100, 250, 100], 360, 0, 2)).toEqual([2])
  })
})

/**
 * Раздел из «Ещё» (мини-приложение) со вкладками — «Склад» («Настройки», «Клиника», «Платформа» с 2026-12-10 — списком
 * пунктов, layout/SectionHub, sectionHub.test.tsx).
 */
test('Склад на 250px: в строке две вкладки, открытый «Заказ» — среди них; «▾» показывает все, выбор сворачивает', async () => {
  layout(250)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/stock/purchase'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Склад' })
  await waitFor(() => expect(within(bar).getAllByRole('link').map((a) => a.textContent)).toEqual(['Остатки', 'Заказ']))
  expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Заказ')
  const more = await within(bar).findByRole('button', { name: 'Все вкладки' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(more)
  expect(within(bar).getAllByRole('link').map((a) => a.textContent)).toEqual(['Остатки', 'Расходы на склад', 'Заказ', 'Инвентаризация', 'Стерилизация'])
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
  expect(within(bar).getAllByRole('link')).toHaveLength(5)
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(2))
  await userEvent.click(more)
  expect(within(bar).getAllByRole('link')).toHaveLength(5)
  await userEvent.click(document.body)
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(2))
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
