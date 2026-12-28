import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Настройки», «Клиника», «Платформа» на телефоне (2026-12-10, владелец: таблетки вкладок «трудно заметить», «сначала открыть
 * их, а потом уже перейти к выбранному»): из «Ещё» — сначала список пунктов, ничего не открыто; пункт — на весь экран с
 * «‹ Пункт», назад — в список; ссылка на пункт открывает его сразу. Компьютер — как раньше. Данные вымышленные.
 */

function media(phone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

async function openSettingsFromMore() {
  await userEvent.click(within(await screen.findByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: /^Ещё/ }))
  const grid = await screen.findByRole('region', { name: 'Ещё разделы' })
  await userEvent.click(within(grid).getByRole('button', { name: 'Настройки' }))
}

const hub = (name: string) => screen.findByRole('region', { name })

test('телефон: «Настройки» из «Ещё» — список пунктов группами, ничего не открыто, полосы вкладок нет', async () => {
  media(true)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/schedule'
  renderApp()
  await openSettingsFromMore()
  const list = await hub('Настройки')
  expect(window.location.hash).toBe('#/settings')
  const rows = within(list).getAllByRole('link')
  expect(rows[0]).toHaveAccessibleName(/^Главное — Часы, цены/)
  expect(within(list).getByRole('link', { name: /^Сообщения пациентам — Напоминания о приёме и долге, оценка/ })).toBeInTheDocument()
  expect(within(list).getByRole('heading', { name: 'Пациентам' })).toBeInTheDocument()
  expect(within(list).getByRole('heading', { name: 'Работа клиники' })).toBeInTheDocument()
  // Ни один пункт не открыт: ни вкладок пункта, ни полосы подразделов
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Подразделы: Настройки' })).not.toBeInTheDocument()
})

test('телефон: нажали пункт — он на весь экран с «‹ Пункт», вкладки одной строкой; «‹» — снова список', async () => {
  media(true)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/schedule'
  renderApp()
  await openSettingsFromMore()
  await userEvent.click(within(await hub('Настройки')).getByRole('link', { name: /^Сообщения пациентам/ }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/settings\/messages/))
  const back = await screen.findByRole('button', { name: 'Сообщения пациентам — назад в список «Настройки»' })
  expect(screen.queryByRole('region', { name: 'Настройки' })).not.toBeInTheDocument()
  // Вкладки пункта — строкой с прокруткой (без «▾ Все вкладки»)
  const tabs = await screen.findByRole('tablist', { name: 'Сообщения пациентам' })
  expect(tabs.closest('.item-strip')).not.toBeNull()
  expect(screen.queryByRole('button', { name: /^Все вкладки/ })).not.toBeInTheDocument()
  await userEvent.click(back)
  await hub('Настройки')
  await waitFor(() => expect(window.location.hash).toBe('#/settings'))
})

test('телефон: ссылка на пункт (#/clinic/about) открывает его сразу, «‹ О клинике» — в список «Клиники»', async () => {
  media(true)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/clinic/about'
  renderApp()
  const back = await screen.findByRole('button', { name: 'О клинике — назад в список «Клиника»' })
  expect(screen.queryByRole('region', { name: 'Клиника' })).not.toBeInTheDocument()
  await userEvent.click(back)
  const list = await hub('Клиника')
  expect(window.location.hash).toBe('#/clinic')
  expect(within(list).getAllByRole('link').map((a) => a.querySelector('.hub-title')?.textContent))
    .toEqual(['О клинике', 'Персонал', 'Услуги и цены', 'Рабочее время', 'Кресла', 'До и после'])
})

test('телефон: роли — у ассистента в «Клинике» нет «Услуг и цен» и «Кресел»', async () => {
  media(true)
  const assistant = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(assistant)))
  window.location.hash = '/clinic'
  renderApp()
  const list = await hub('Клиника')
  const titles = within(list).getAllByRole('link').map((a) => a.querySelector('.hub-title')?.textContent)
  expect(titles).toContain('Персонал')
  expect(titles).not.toContain('Услуги и цены')
  expect(titles).not.toContain('Кресла')
})

test('телефон: «Платформа» — список с числами того, что ждёт («Обратная связь», «Клиники»)', async () => {
  media(true)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, platform: true, owner: true })),
    http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: 2, applications: 1, payments: 0 })),
  )
  window.location.hash = '/platform'
  renderApp()
  const list = await hub('Платформа')
  expect(await within(list).findByRole('link', { name: /^Обратная связь.*2/ })).toBeInTheDocument()
  expect(within(list).getByRole('link', { name: /^Клиники.*1/ })).toBeInTheDocument()
  expect(within(list).getAllByRole('link')).toHaveLength(10)
})

test('компьютер — как раньше: #/settings открывает первый пункт, списка нет', async () => {
  media(false)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/settings'
  renderApp()
  await waitFor(() => expect(document.querySelector('.settings-item')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Настройки' })).not.toBeInTheDocument()
})
