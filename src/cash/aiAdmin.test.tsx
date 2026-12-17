import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { AI_REPORT_EMPTY, server } from '../test/server'
import { AiAdminTile } from './AiAdminTile'
import { hoursText } from './aiAdminText'

const report: Schemas['AiAdminReportView'] = {
  ...AI_REPORT_EMPTY, month: '2026-11', botOn: true, conversations: 40, closedByAi: 31, handedOff: 9, answers: 120, templateAnswers: 4,
  booked: 12, rescheduled: 3, cancelled: 1, handoffs: 11, offHours: 25, weekend: 8, savedMinutes: 440,
  reasons: [{ reason: 'MEDICAL', label: 'медицинский вопрос', count: 6 }, { reason: 'DISCOUNT', label: 'просит скидку или торгуется', count: 5 }],
}

function show() {
  render(<QueryClientProvider client={new QueryClient()}><AiAdminTile initialMonth="2026-11" /></QueryClientProvider>)
}

afterEach(() => localStorage.clear())

test('«ИИ-админ окупился»: закрыл сам, записал, вне часов, передал по причинам; формула и ставка администратора', async () => {
  server.use(http.get('*/api/bot-ai/report', ({ request }) => {
    expect(new URL(request.url).searchParams.get('month')).toBe('2026-11')
    return HttpResponse.json(report)
  }))
  show()
  const tile = await screen.findByRole('region', { name: 'ИИ-админ окупился' })
  expect(await within(tile).findByLabelText('Сэкономлено')).toHaveTextContent('≈ 7 ч 20 мин работы администратора')
  const parts = within(within(tile).getByRole('list', { name: 'Что сделал ИИ-админ' })).getAllByRole('listitem')
  expect(parts[0]).toHaveTextContent('Закрыл сам31 из 40')
  expect(parts[1]).toHaveTextContent('Записал без вас16записей — 12, переносов — 3, отмен — 1')
  expect(parts[2]).toHaveTextContent('Вне часов клиники33')
  expect(parts[3]).toHaveTextContent('Передал людям9')
  expect(within(tile).getByRole('table', { name: 'Передано людям по причинам' })).toHaveTextContent('просит скидку или торгуется5')
  await userEvent.click(within(tile).getByText('Как считаем'))
  expect(tile).toHaveTextContent('120 × 3 + 16 × 5 = 440 мин')

  await userEvent.type(within(tile).getByLabelText('Ставка администратора, сом в час'), '300')
  expect(within(tile).getByLabelText('Сэкономлено')).toHaveTextContent(/2\s200 сом/)
})

test('нет разговоров — пустое состояние: бот выключен — где включить', async () => {
  server.use(http.get('*/api/bot-ai/report', () => HttpResponse.json({ ...AI_REPORT_EMPTY, month: '2026-11' })))
  show()
  expect(await screen.findByText('За этот месяц ИИ-админ пациентам не отвечал')).toBeInTheDocument()
  expect(screen.getByText(/«ИИ в клинике»/)).toBeInTheDocument()
})

test('не руководитель (403) — плитки нет', async () => {
  server.use(http.get('*/api/bot-ai/report', () => HttpResponse.json({ status: 403, detail: 'Нет доступа' }, { status: 403 })))
  const { container } = render(<QueryClientProvider client={new QueryClient()}><AiAdminTile initialMonth="2026-11" /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(container).toBeEmptyDOMElement()
})

test('часы словами', () => {
  expect(hoursText(45)).toBe('45 мин')
  expect(hoursText(120)).toBe('2 ч')
  expect(hoursText(440)).toBe('7 ч 20 мин')
})
