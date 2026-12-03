import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, dayTitle, todayIn } from '../lib/time'
import { appointment, me } from '../test/fixtures'
import { server } from '../test/server'
import { warmSchedule } from '../test/wait'
import { createQueryClient } from '../api/queryClient'
import { App } from '../App'

/**
 * Заявки на запись позаметнее (2026-12-03, владелец: «чтобы сразу их увидеть»): плашка над «Расписанием» с числом и
 * списком (заявка на любой день), красное число у «Расписания», число в заголовке вкладки, тост о новой заявке.
 * Пациенты вымышленные.
 */

beforeAll(warmSchedule, 60_000)

type Appointment = Schemas['AppointmentView']

/** Заявка через `days` дней от сегодня — её нет в загруженном дне «Расписания». */
function request(id: number, doctorId: number, days: number, time: string, name: string, extra: Partial<Appointment> = {}): Appointment {
  const a = appointment(id, doctorId, time, name, { status: 'REQUESTED', source: 'PATIENT', version: 2, ...extra })
  const shift = (iso: string) => new Date(Date.parse(iso) + days * 86_400_000).toISOString()
  return { ...a, startAt: shift(a.startAt), endAt: shift(a.endAt!) }
}

/** Фальшивый бэкенд заявок: подтвердили — заявка уходит из списка и из числа, как на сервере. */
function backend(list: Appointment[]) {
  const requests = [...list]
  const sent: { id: number; body: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: requests.length })),
    http.get('*/api/appointments/requests', () => HttpResponse.json(requests)),
    http.post('*/api/appointments/:id/status', async ({ request: req, params }) => {
      const body = (await req.json()) as { status: Appointment['status'] }
      const i = requests.findIndex((x) => x.id === Number(params.id))
      const a = requests[i]!
      sent.push({ id: a.id, body })
      requests.splice(i, 1)
      return HttpResponse.json({ ...a, status: body.status, version: a.version + 1 } satisfies Appointment)
    }),
  )
  return { requests, sent }
}

function renderApp() {
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><App /></QueryClientProvider>)
  return client
}

const banner = () => screen.findByRole('region', { name: 'Заявки на запись' })
const nav = () => screen.getByRole('navigation', { name: 'Разделы' })

test('заявки на другие дни: плашка «2 заявки на запись», список с врачом, услугой и источником, «Подтвердить» убирает строку', async () => {
  const { sent } = backend([
    request(31, 1, 2, '10:00', 'Вымышленная Асель', { serviceName: 'Консультация' }),
    request(32, 2, 5, '15:30', 'Вымышленный Тимур', { source: 'WEB', comment: 'Болит зуб', commentByPatient: true }),
  ])
  renderApp()
  const region = await banner()
  expect(within(region).getByText('2 заявки на запись')).toBeInTheDocument()
  expect(within(region).getByText('— ждут подтверждения')).toBeInTheDocument()

  await userEvent.click(within(region).getByRole('button', { name: 'Посмотреть' }))
  const rows = await within(region).findAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent('Вымышленная Асель')
  expect(rows[0]).toHaveTextContent('Айгерим Садыкова · Консультация · 📲 из бота')
  expect(rows[1]).toHaveTextContent('Дастан Т. · «Болит зуб» · 🌐 с сайта')
  expect(rows[1]).toHaveTextContent('15:30')

  await userEvent.click(within(rows[0]!).getByRole('button', { name: /Подтвердить заявку: Вымышленная Асель/ }))
  await waitFor(() => expect(within(region).getByText('1 заявка на запись')).toBeInTheDocument())
  expect(sent).toEqual([{ id: 31, body: { version: 2, status: 'SCHEDULED' } }])
  await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(1))
})

test('«Открыть» — карточка приёма на дне заявки', async () => {
  const a = request(41, 1, 3, '11:00', 'Вымышленная Жылдыз')
  backend([a])
  server.use(http.get('*/api/appointments', () => HttpResponse.json([])))
  renderApp()
  await userEvent.click(within(await banner()).getByRole('button', { name: 'Посмотреть' }))
  await userEvent.click(await screen.findByRole('button', { name: /Открыть заявку: Вымышленная Жылдыз/ }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка приёма' })
  expect(within(panel).getAllByText(/Вымышленная Жылдыз/).length).toBeGreaterThan(0)
  // «Расписание» перешло на день заявки
  expect(await screen.findByText(new RegExp(dayTitle(addDays(todayIn(), 3))))).toBeInTheDocument()
})

test('заявок нет — ни плашки, ни числа у «Расписания», заголовок вкладки без числа', async () => {
  backend([])
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  await waitFor(() => expect(document.title).toBe('Tish CRM'))
  expect(screen.queryByRole('region', { name: 'Заявки на запись' })).toBeNull()
  expect(within(nav()).queryByLabelText(/Расписание:/)).toBeNull()
})

test('красное число у «Расписания» и «(N) Tish CRM» в заголовке; новая заявка, пока CRM открыта, — тост', async () => {
  const { requests } = backend([request(51, 1, 1, '09:00', 'Вымышленная Айпери')])
  const client = renderApp()
  expect(await within(await screen.findByRole('navigation', { name: 'Разделы' })).findByLabelText('Расписание: заявок ждут подтверждения — 1'))
    .not.toHaveClass('quiet')
  await waitFor(() => expect(document.title).toBe('(1) Tish CRM'))
  // Одна заявка — «ждёт», не «ждут»
  expect(within(await banner()).getByText('— ждёт подтверждения')).toBeInTheDocument()
  // Первое число после входа — не «новое»: тоста нет
  expect(screen.queryByText(/Новая заявка на запись/)).toBeNull()

  requests.push(request(52, 2, 4, '12:00', 'Вымышленный Нурлан'))
  await act(() => client.invalidateQueries({ queryKey: ['appointment-requests'] }))
  const toast = (await screen.findByText('🆕 Новая заявка на запись')).closest<HTMLElement>('[role="status"]')!
  await waitFor(() => expect(document.title).toBe('(2) Tish CRM'))

  // «Посмотреть» в тосте — список заявок под плашкой раскрыт
  await userEvent.click(within(toast).getByRole('button', { name: 'Посмотреть' }))
  expect(await within(await banner()).findAllByRole('listitem')).toHaveLength(2)
  expect(screen.queryByText('🆕 Новая заявка на запись')).toBeNull()
})
