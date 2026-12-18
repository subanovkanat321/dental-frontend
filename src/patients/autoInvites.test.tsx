import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { findSub, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type List = Schemas['AutoComebacksInvitedList']

/** Полдень по Бишкеку (UTC+6) этого дня — в UTC. */
const at = (day: string) => `${day}T06:00:00Z`
const today = todayIn()

/** Вымышленные пациенты: Айгуль позвали сегодня — пока без записи; Бакыта вчера в WhatsApp — записался. */
const invites: List['invites'] = [
  { id: 11, patientId: 2, fullName: 'Тест Айгуль', reason: 'PLAN', channel: 'TELEGRAM', sentAt: at(today) },
  { id: 10, patientId: 3, fullName: 'Тест Бакыт', reason: 'NO_SHOW', channel: 'WHATSAPP', sentAt: at(addDays(today, -1)),
    bookedAt: at(today), visitAt: at(addDays(today, 3)) },
]

/** Как сервер: отбор и страница — по запросу, числа — по всем. */
function backend(extra: Partial<List> = {}) {
  const asked: string[] = []
  server.use(http.get('*/api/comebacks/auto', ({ request }) => {
    const q = new URL(request.url).searchParams
    const booked = q.get('booked') ?? 'ANY'
    asked.push(booked)
    const shown = invites.filter((i) => booked === 'ANY' || (booked === 'BOOKED') === (i.bookedAt != null))
    return HttpResponse.json({ invites: shown.slice(0, Number(q.get('limit') ?? 50)), total: shown.length, all: 2, booked: 1, week: 2,
      enabled: true, ...extra } satisfies List)
  }))
  return asked
}

beforeEach(() => {
  window.location.hash = '/patients'
})
afterEach(() => {
  window.location.hash = ''
})

test('«Позвать снова»: строка «Tish позвал сам: 2 за 7 дней» открывает список по дням — почему, канал, записались ли', async () => {
  backend()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await findSub('Позвать снова'))
  const line = await screen.findByRole('button', { name: /Tish позвал сам/ })
  expect(line).toHaveTextContent('Tish позвал сам: 2 за 7 дней · записались 1')
  await userEvent.click(line)
  const sheet = await screen.findByRole('dialog', { name: 'Кого позвал Tish' })
  const todayList = await within(sheet).findByRole('region', { name: 'Сегодня' })
  expect(todayList).toHaveTextContent('Тест Айгуль')
  expect(todayList).toHaveTextContent(/План не закончен.*Telegram · \d\d:\d\d/)
  expect(todayList).toHaveTextContent('пока без записи')
  const yesterday = within(sheet).getByRole('region', { name: 'Вчера' })
  expect(yesterday).toHaveTextContent(/Неявка.*WhatsApp/)
  expect(yesterday).toHaveTextContent(`записались ${today.slice(8)}.${today.slice(5, 7)}`)
})

test('«Кого позвал Tish»: отбор «Записались», честная строка «не дошло» без имён, нажатие — карточка пациента', async () => {
  const asked = backend({ lastRun: { day: addDays(today, -1), sent: 2, failed: 1, noTelegram: 4 } })
  const { QueryClientProvider } = await import('@tanstack/react-query')
  const { render } = await import('@testing-library/react')
  const { createQueryClient } = await import('../api/queryClient')
  const { AutoInvitesSheet } = await import('./AutoInvites')
  const onOpen = vi.fn()
  const onClose = vi.fn()
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <AutoInvitesSheet onOpen={onOpen} onClose={onClose} /></QueryClientProvider>)
  expect(await screen.findByRole('status')).toHaveTextContent(
    /не дошло 1 — пациент удалил чат с ботом или бот выключен; не позвали 4 — нет Telegram.*Они остались в «Позвать снова»/)
  const chips = screen.getByRole('group', { name: 'Итог' })
  expect(within(chips).getByRole('button', { name: /Все/ })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(chips).getByRole('button', { name: /^Записались/ }))
  await waitFor(() => expect(screen.queryByText('Тест Айгуль')).toBeNull())
  expect(asked).toContain('BOOKED')
  await userEvent.click(screen.getByRole('button', { name: 'Тест Бакыт' }))
  expect(onClose).toHaveBeenCalled()
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith(3))
})

test('«Позвать снова»: Tish никого не звал и выключено — строки нет', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await findSub('Позвать снова'))
  await screen.findByRole('group', { name: 'Кого позвать' }).catch(() => null)
  expect(screen.queryByRole('button', { name: /Tish позвал сам/ })).toBeNull()
})
