import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { translator } from './i18n'
import { TicketScreen } from './TicketScreen'
import type { TicketData } from './ticketImage'

// canvas в jsdom нет: рисование заменяем, а что нарисовать — проверяем по данным (раскладка — в ticketImage.test.tsx)
const drawn = vi.hoisted(() => [] as unknown[])
vi.mock('./ticketImage', () => ({
  ticketPng: (d: TicketData) => {
    drawn.push(d)
    return Promise.resolve(new Blob(['png'], { type: 'image/png' }))
  },
}))

// «Талон на приём»: лента как чек, одна кнопка «Скачать талон» — картинка PNG (в браузере файл, в Telegram бот присылает в чат).
// Вымышленные клиника и врач.
const booking: Schemas['BookingViewsBooking'] = { id: 77, startAt: '2026-12-22T09:00:00Z', endAt: '2026-12-22T09:30:00Z', status: 'SCHEDULED',
  doctorId: 1, doctorName: 'Айгерим Садыкова', serviceName: 'Осмотр', patientId: 40, self: true, waiting: false }
const clinic = { name: 'Стоматология «Тест»', address: 'ул. Тестовая 1', phones: ['+996 555 000 111'] } as Schemas['BookingViewsMe']['clinic']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  drawn.length = 0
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

test('«Скачать талон» в браузере — картинка PNG файлом (не PDF)', async () => {
  const links: { download: string; href: string }[] = []
  Object.assign(URL, { createObjectURL: () => 'blob:talon', revokeObjectURL: () => {} })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    links.push({ download: this.download, href: this.href })
  })
  view()
  await userEvent.click(screen.getByRole('button', { name: /Скачать талон/ }))
  await waitFor(() => expect(links).toEqual([{ download: 'tish-talon-77.png', href: 'blob:talon' }]))
  expect(drawn).toHaveLength(1)
  expect(drawn[0]).toMatchObject({ title: 'Талон на приём № 77', clinic: 'Стоматология «Тест»', doctor: 'Айгерим Садыкова', service: 'Осмотр' })
  click.mockRestore()
})

test('«Скачать талон» в Telegram — картинку присылает бот: PNG уходит на сервер', async () => {
  const sent: { id: string; type: string }[] = []
  fakeTelegram()
  server.use(http.post('*/api/patient/booking/ticket/send-image', async ({ request }) => {
    const file = (await request.formData()).get('file') as File
    sent.push({ id: new URL(request.url).searchParams.get('appointmentId') ?? '', type: file.type })
    return new HttpResponse(null, { status: 204 })
  }))
  view()
  await userEvent.click(screen.getByRole('button', { name: /Скачать талон/ }))
  await waitFor(() => expect(sent).toEqual([{ id: '77', type: 'image/png' }]))
  expect(await screen.findByText('Талон отправлен вам в чат — сохраните его.')).toBeInTheDocument()
})

test('не получилось нарисовать или отправить — понятная ошибка', async () => {
  fakeTelegram()
  server.use(http.post('*/api/patient/booking/ticket/send-image', () => new HttpResponse(null, { status: 500 })))
  view()
  await userEvent.click(screen.getByRole('button', { name: /Скачать талон/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось')
})
