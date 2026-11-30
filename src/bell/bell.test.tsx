import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { ago } from './ago'

/**
 * 🔔 Колокольчик: число непрочитанных у кнопки (компьютер — у логотипа, телефон — на «Ещё»), список за 30 дней,
 * нажатие — прочитано и переход по ссылке, «Прочитать все», пусто. Уведомления и пациенты — вымышленные.
 */

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

function width(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width: (\d+)px/.exec(query)
    const max = /max-width: (\d+)px/.exec(query)
    return { matches: (!min || px >= Number(min[1])) && (!max || px <= Number(max[1])), addEventListener() {}, removeEventListener() {} }
  })
}

const NOW = Date.now()
const notices: Schemas['BellControllerNotificationView'][] = [
  { id: 3, kind: 'MONEY', title: 'К оплате на кассе', body: '🧾 Асель Тестова — 1 500 сом', link: 'screen=cash', createdAt: new Date(NOW - 5 * 60_000).toISOString(), read: false },
  { id: 2, kind: 'TASK', title: 'Задача', body: 'Перезвонить по плану лечения', link: 'screen=tasks&task=7', createdAt: new Date(NOW - 3 * 3600_000).toISOString(), read: false },
  { id: 1, kind: 'BOOKING', title: 'Новая заявка', body: 'Заявка на завтра 10:00', link: 'appointment=12', createdAt: new Date(NOW - 26 * 3600_000).toISOString(), read: true },
]

function withNotices() {
  let unread = 2
  const read: (number | 'all')[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/notifications/unread', () => HttpResponse.json({ unread })),
    http.get('*/api/me/notifications', () => HttpResponse.json({
      items: notices.map((n) => ({ ...n, read: n.read || read.includes('all') || read.includes(n.id) })), unread, hasMore: false,
    })),
    http.post('*/api/me/notifications/:id/read', ({ params }) => {
      read.push(Number(params.id))
      unread = Math.max(0, unread - 1)
      return HttpResponse.json({ unread })
    }),
    http.post('*/api/me/notifications/read-all', () => {
      read.push('all')
      unread = 0
      return HttpResponse.json({ unread: 0 })
    }),
  )
  return read
}

test('время коротко: минуты, часы, вчера', () => {
  const now = new Date('2026-11-30T10:00:00Z')
  expect(ago('2026-11-30T09:59:40Z', now)).toBe('только что')
  expect(ago('2026-11-30T09:55:00Z', now)).toBe('5 мин назад')
  expect(ago('2026-11-30T07:00:00Z', now)).toBe('3 ч назад')
  expect(ago('2026-11-29T12:30:00Z', now)).toBe('вчера в 18:30')
})

test('компьютер: число у колокольчика, список, нажатие — прочитано и переход', async () => {
  width(1440)
  const read = withNotices()
  renderApp()
  const bell = await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' })
  // Вверху меню, у логотипа
  expect(bell.closest('.brand-row')).not.toBeNull()
  await userEvent.click(bell)
  const panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  const items = await within(panel).findAllByRole('button', { name: /Асель|Перезвонить|Заявка/ })
  expect(items).toHaveLength(3)
  expect(items[0]).toHaveAccessibleName('Новое. К оплате на кассе: 🧾 Асель Тестова — 1 500 сом')
  expect(within(items[0]!).getByText(/мин назад$/)).toBeInTheDocument()
  expect(items[2]).not.toHaveClass('unread')

  await userEvent.click(within(panel).getByRole('button', { name: /Перезвонить/ }))
  await waitFor(() => expect(read).toEqual([2]))
  expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument()
  // Переход как у кнопки бота: «Пациенты → Задачи»
  await waitFor(() => expect(window.location.hash).toBe('#/patients/tasks'))
  expect(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 1' })).toBeInTheDocument()
})

test('«Прочитать все» снимает число', async () => {
  width(1440)
  const read = withNotices()
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' }))
  const panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  await userEvent.click(await within(panel).findByRole('button', { name: 'Прочитать все' }))
  await waitFor(() => expect(read).toEqual(['all']))
  expect(await screen.findByRole('button', { name: 'Уведомления' })).toBeInTheDocument()
  await waitFor(() => expect(within(panel).queryByRole('button', { name: 'Прочитать все' })).not.toBeInTheDocument())
})

test('пусто — понятная подсказка', async () => {
  width(1440)
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Уведомления' }))
  const panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  expect(await within(panel).findByText('Уведомлений пока нет')).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Прочитать все' })).not.toBeInTheDocument()
})

test('телефон: число на «Ещё», в «Ещё» — «Уведомления», листом', async () => {
  width(390)
  withNotices()
  renderApp()
  expect(await screen.findByLabelText('Ещё: непрочитанных уведомлений — 2')).toBeInTheDocument()
  // На телефоне у логотипа кнопки нет, зато 🔔 на главном экране справа от врачей (2026-11-30) — с числом
  const quick = await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' })
  expect(quick).toHaveClass('phone-bell')
  await userEvent.click(screen.getByRole('button', { name: /^Ещё/ }))
  await userEvent.click(await within(screen.getByRole('dialog', { name: 'Ещё разделы' })).findByRole('button', { name: /Уведомления/ }))
  const panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  expect(panel).toHaveClass('more-card')
  expect(await within(panel).findByText('Перезвонить по плану лечения')).toBeInTheDocument()
})
