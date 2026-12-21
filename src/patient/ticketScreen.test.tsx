import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { translator } from './i18n'
import { TicketScreen } from './TicketScreen'

// «Талон на приём» после записи: лента как чек, одна кнопка «Скачать талон» (в браузере — файл, в Telegram — бот присылает в чат).
// Вымышленные клиника и врач.
const booking: Schemas['BookingViewsBooking'] = { id: 77, startAt: '2026-12-22T09:00:00Z', endAt: '2026-12-22T09:30:00Z', status: 'SCHEDULED',
  doctorId: 1, doctorName: 'Айгерим Садыкова', serviceName: 'Осмотр', patientId: 40, self: true, waiting: false }
const clinic = { name: 'Стоматология «Тест»', address: 'ул. Тестовая 1', phones: ['+996 555 000 111'] } as Schemas['BookingViewsMe']['clinic']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
})

function view(onDone = () => {}) {
  render(<TicketScreen t={translator('ru')} lang="ru" b={booking} clinic={clinic} doctorName="Айгерим Садыкова" onDone={onDone} />)
}

test('талон на экране: клиника, номер, врач, услуга; «К моей записи» зовёт onDone', async () => {
  const done = vi.fn()
  view(done)
  const ticket = screen.getByRole('group', { name: 'Талон на приём № 77' })
  expect(ticket).toHaveTextContent('Стоматология «Тест»')
  expect(ticket).toHaveTextContent('ул. Тестовая 1')
  expect(ticket).toHaveTextContent('Айгерим Садыкова')
  expect(ticket).toHaveTextContent('Осмотр')
  await userEvent.click(screen.getByRole('button', { name: 'К моей записи' }))
  expect(done).toHaveBeenCalled()
})

test('«Скачать талон» в браузере — файл PDF записи', async () => {
  const asked: string[] = []
  server.use(http.get('*/api/patient/booking/ticket', ({ request }) => {
    asked.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
    return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
  }))
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  view()
  await userEvent.click(screen.getByRole('button', { name: /Скачать талон/ }))
  await waitFor(() => expect(asked).toEqual(['77']))
})

test('«Скачать талон» в Telegram — бот присылает талон в чат', async () => {
  const sent: string[] = []
  fakeTelegram()
  server.use(http.post('*/api/patient/booking/ticket/send', ({ request }) => {
    sent.push(new URL(request.url).searchParams.get('appointmentId') ?? '')
    return new HttpResponse(null, { status: 204 })
  }))
  view()
  await userEvent.click(screen.getByRole('button', { name: /Скачать талон/ }))
  await waitFor(() => expect(sent).toEqual(['77']))
  expect(await screen.findByText('Талон отправлен вам в чат — сохраните его.')).toBeInTheDocument()
})
