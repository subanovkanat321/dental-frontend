import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { fitTabs, MORE_W } from './fitRow'

/**
 * Вкладки на телефоне без прокрутки вбок (2026-12-10, владелец: «не прокручивать направо, а кнопку вниз поставим и по
 * нему уже откроем все вкладки»): в строке — что влезло целиком, открытая — всегда, «▾ Все вкладки» раскрывает все прямо
 * под строкой. Раздел из «Ещё» (`SubTabs`) и вкладки пункта «Настроек» (`ItemTabs`). Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

/** В jsdom нет раскладки: строка шириной `room`, каждая вкладка (в скрытой копии для замера) — 100px. */
function layout(room: number) {
  const rowOf = (el: HTMLElement) => el.classList.contains('sub-tabs-mini') || el.classList.contains('item-fit')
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

/** Раздел из «Ещё» (мини-приложение) — у руководителя клиники, который ещё и в команде платформы */
const platformMe = { ...me, platform: true, owner: true }

test('Платформа на 360px: в строке три вкладки, открытая «Рассылка» — среди них; число скрытой «Обратной связи» — на «▾»', async () => {
  layout(360)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(platformMe)),
    http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: 2, applications: 0, payments: 0 })),
  )
  window.location.hash = '/platform/mailing'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Платформа' })
  await waitFor(() => expect(within(bar).getAllByRole('link').map((a) => a.textContent)).toEqual(['Клиники', 'Аналитика', 'Рассылка']))
  // Без прокрутки вбок: ничего не обрезано, остальное — под кнопкой
  expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Рассылка')
  const more = await within(bar).findByRole('button', { name: 'Все вкладки (новое в скрытых: 2)' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  expect(more.querySelector('.fit-more-badge')).toHaveTextContent('2')

  // «▾» — все вкладки прямо в строке подразделов, полными названиями; открытая подсвечена
  await userEvent.click(more)
  expect(within(bar).getAllByRole('link').map((a) => a.textContent?.replace(/\d+$/, ''))).toEqual(['Клиники', 'Аналитика', 'Финансы', 'Обратная связь',
    'Рассылка клиникам', 'Здоровье', 'Расход ИИ', 'Настройки'])
  expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Рассылка клиникам')
  const less = within(bar).getByRole('button', { name: 'Все вкладки' })
  expect(less).toHaveAttribute('aria-expanded', 'true')
  expect(bar).toHaveAttribute('data-open')

  // Выбрали вкладку — переход и снова одна строка, выбранная — в ней
  await userEvent.click(within(bar).getByRole('link', { name: /^Здоровье/ }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/platform\/health/))
  const after = await screen.findByRole('navigation', { name: 'Подразделы: Платформа' })
  await waitFor(() => expect(within(after).getByRole('link', { current: 'page' })).toHaveTextContent('Здоровье'))
  expect(after).not.toHaveAttribute('data-open')
  expect(within(after).getAllByRole('link')).toHaveLength(3)
  expect(within(after).getByRole('button', { name: /^Все вкладки/ })).toHaveAttribute('aria-expanded', 'false')
})

test('раскрытый список: Esc и нажатие мимо — свернуть', async () => {
  layout(360)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(platformMe)))
  window.location.hash = '/platform/clinics'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Платформа' })
  const more = await within(bar).findByRole('button', { name: 'Все вкладки' })
  await userEvent.click(more)
  expect(within(bar).getAllByRole('link')).toHaveLength(8)
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(3))
  await userEvent.click(more)
  expect(within(bar).getAllByRole('link')).toHaveLength(8)
  await userEvent.click(document.body)
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(3))
})

test('всё влезло — кнопки «▾» нет, все вкладки в строке', async () => {
  layout(2000)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(platformMe)))
  window.location.hash = '/platform/clinics'
  renderApp()
  const bar = await screen.findByRole('navigation', { name: 'Подразделы: Платформа' })
  await waitFor(() => expect(within(bar).getAllByRole('link')).toHaveLength(8))
  expect(within(bar).queryByRole('button', { name: /^Все вкладки/ })).not.toBeInTheDocument()
})

test('«Настройки → Привлечение» на 360px: таблетки без прокрутки, выбранная видна, «▾» показывает все, выбор сворачивает', async () => {
  layout(360)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/settings/attract/instagram'
  renderApp()
  const tabs = await screen.findByRole('tablist', { name: 'Привлечение пациентов' })
  const row = tabs.closest('.item-fit') as HTMLElement
  await waitFor(() => expect(within(tabs).getAllByRole('tab').length).toBeLessThan(4))
  const all = within(row).getByRole('button', { name: 'Все вкладки' })
  expect(within(tabs).getByRole('tab', { selected: true })).toHaveTextContent('Instagram')
  await userEvent.click(all)
  const titles = within(tabs).getAllByRole('tab').map((t) => t.textContent)
  expect(titles.length).toBeGreaterThan(4)
  expect(titles).toContain('Instagram')
  const other = titles.find((t) => t !== 'Instagram' && !within(tabs).getAllByRole('tab', { selected: true }).some((s) => s.textContent === t))!
  await userEvent.click(within(tabs).getByRole('tab', { name: other }))
  await waitFor(() => expect(within(screen.getByRole('tablist', { name: 'Привлечение пациентов' })).getByRole('tab', { selected: true })).toHaveTextContent(other))
  // Экран вкладки рисуется заново (свой ряд) — ряд снова свёрнут
  const again = screen.getByRole('tablist', { name: 'Привлечение пациентов' })
  expect(within(again.closest('.item-fit') as HTMLElement).getByRole('button', { name: 'Все вкладки' })).toHaveAttribute('aria-expanded', 'false')
  expect(within(again).getAllByRole('tab').length).toBeLessThan(4)
})
