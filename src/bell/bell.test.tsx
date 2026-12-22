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

test('телефон: число на «Ещё», в «Ещё» — «Уведомления» страницей «‹ Уведомления» (как разделы), «‹» — в сетку', async () => {
  width(390)
  withNotices()
  renderApp()
  expect(await screen.findByLabelText('Ещё: непрочитанных уведомлений — 2')).toBeInTheDocument()
  // На телефоне у логотипа кнопки нет, зато 🔔 на главном экране справа от врачей (2026-11-30) — с числом
  const quick = await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' })
  expect(quick).toHaveClass('phone-bell')
  await userEvent.click(screen.getByRole('button', { name: /^Ещё/ }))
  await userEvent.click(await within(await screen.findByRole('region', { name: 'Ещё разделы' })).findByRole('button', { name: /Уведомления/ }))
  await waitFor(() => expect(window.location.hash).toBe('#/more/bell'))
  expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument()
  const page = await screen.findByRole('region', { name: 'Уведомления' })
  expect(await within(page).findByText('Перезвонить по плану лечения')).toBeInTheDocument()
  expect(within(page).getByRole('button', { name: 'Прочитать все' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Ещё разделы' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Уведомления — назад в «Ещё»' }))
  await waitFor(() => expect(window.location.hash).toBe('#/more'))
  expect(await screen.findByRole('region', { name: 'Ещё разделы' })).toBeInTheDocument()
})

test('телефон: открытые «Уведомления» закрывает вкладка внизу и «Ещё»', async () => {
  width(390)
  withNotices()
  renderApp()
  const openBell = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' }))
    return screen.findByRole('dialog', { name: 'Уведомления' })
  }
  await openBell()
  await userEvent.click(screen.getByRole('button', { name: /^Ещё/ }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument())
  expect(screen.queryByRole('dialog', { name: 'Ещё разделы' })).not.toBeInTheDocument()
  await openBell()
  await userEvent.click(screen.getByRole('button', { name: /^Расписание/ }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument())
})

test('каждое уведомление куда-то ведёт: своя ссылка, без ссылки — раздел по виду (старые, сводки), не знаем — главный экран', async () => {
  const { noticeTarget } = await import('./target')
  const { readDeepLink, linkHash } = await import('../lib/deepLink')
  const hash = (n: Parameters<typeof noticeTarget>[0]) => {
    const found = readDeepLink(noticeTarget(n))
    return found ? linkHash(found) : 'schedule'
  }
  // 🎂 один именинник — его карточка; несколько — список
  expect(readDeepLink(noticeTarget({ link: 'patientCard=21', kind: 'OTHER', title: 'Дни рождения' }))).toMatchObject({ page: 'patients', patientId: 21 })
  expect(hash({ link: 'screen=birthdays', kind: 'OTHER', title: 'Дни рождения' })).toBe('patients/birthdays')
  expect(hash({ kind: 'OTHER', title: 'Дни рождения' })).toBe('patients/birthdays')
  // Заявка, оплата, вопрос — по ссылке, как у кнопки бота
  expect(readDeepLink(noticeTarget({ link: 'appointment=12&doctor=1', kind: 'BOOKING', title: 'Новая заявка' }))).toMatchObject({ page: 'schedule', appointmentId: 12 })
  expect(readDeepLink(noticeTarget({ link: 'question=5', kind: 'MESSAGE', title: 'Вопрос пациента' }))).toMatchObject({ page: 'patients', questionId: 5 })
  // Без ссылки — по виду
  expect(hash({ kind: 'REVIEW', title: 'Оценка приёма' })).toBe('patients/ratings')
  expect(hash({ kind: 'MESSAGE', title: 'Вопрос пациента' })).toBe('patients/questions')
  expect(hash({ kind: 'TASK', title: 'Задача' })).toBe('patients/tasks')
  expect(hash({ kind: 'MONEY', title: 'Оплата Tish' })).toBe('cash/money')
  expect(hash({ kind: 'STOCK', title: 'Склад' })).toBe('stock')
  expect(hash({ kind: 'LAB', title: 'Лаборатория' })).toBe('lab')
  expect(hash({ kind: 'OTHER', title: 'ИИ-помощник' })).toBe('settings/ai')
  expect(hash({ kind: 'OTHER', title: 'Приглашения Tish' })).toBe('settings/plan')
  expect(hash({ kind: 'DIGEST', title: 'Утро в клинике' })).toBe('schedule')
  // Старые без ссылки: подключение Telegram — список «Ждут привязки»; «Карты за вчера» — «Проверка карт»; сводка смен
  expect(hash({ kind: 'OTHER', title: 'Пациент с сайта подключает Telegram' })).toBe('patients/nobot')
  expect(hash({ kind: 'DIGEST', title: 'Утро в клинике', body: '🩺 Карты за вчера: 6 приёмов без заметки — «Касса» → «Аналитика» → «Проверка карт».' })).toBe('cash/analytics')
  expect(hash({ kind: 'DIGEST', title: 'На смене сегодня' })).toBe('clinic/shifts')
})

test('🎂 «Сегодня день рождения у 1 пациента» — нажать: прочитано и открыта карточка пациента; старое без ссылки — раздел', async () => {
  width(1440)
  const read: number[] = []
  const items: Schemas['BellControllerNotificationView'][] = [
    { id: 9, kind: 'OTHER', title: 'Дни рождения', body: '🎂 Сегодня день рождения у 1 пациента — поздравьте в Tish: «Пациенты» → «Дни рождения».',
      link: 'patientCard=21', createdAt: new Date(NOW - 60_000).toISOString(), read: false },
    { id: 8, kind: 'REVIEW', title: 'Оценка приёма', body: '⭐ 5 — спасибо!', createdAt: new Date(NOW - 3600_000).toISOString(), read: false },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/notifications/unread', () => HttpResponse.json({ unread: 2 - read.length })),
    http.get('*/api/me/notifications', () => HttpResponse.json({ items: items.map((n) => ({ ...n, read: read.includes(n.id) })), unread: 2 - read.length, hasMore: false })),
    http.post('*/api/me/notifications/:id/read', ({ params }) => {
      read.push(Number(params.id))
      return HttpResponse.json({ unread: 2 - read.length })
    }),
    http.get('*/api/patients/21', () => HttpResponse.json({ id: 21, fullName: 'Гулнара Тестова', phone: '996700000021', telegram: false } satisfies Schemas['PatientView'])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 2' }))
  let panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  // Кнопка — нажимается и с клавиатуры
  const birthday = await within(panel).findByRole('button', { name: /Дни рождения: 🎂 Сегодня день рождения у 1 пациента/ })
  birthday.focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(() => expect(read).toEqual([9]))
  await waitFor(() => expect(window.location.hash).toBe('#/patients/all'))
  expect(await screen.findByRole('complementary', { name: 'Карточка пациента' })).toBeInTheDocument()

  await userEvent.click(await screen.findByRole('button', { name: 'Уведомления: непрочитанных 1' }))
  panel = await screen.findByRole('dialog', { name: 'Уведомления' })
  await userEvent.click(await within(panel).findByRole('button', { name: /Оценка приёма/ }))
  await waitFor(() => expect(read).toEqual([9, 8]))
  await waitFor(() => expect(window.location.hash).toBe('#/patients/ratings'))
})
