import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, dayTitle, slotInstant, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { MODE_KEY } from './viewMode'

type Appointment = Schemas['AppointmentView']

/**
 * «Список» на компьютере: приём мышью — в свободное окно (своё — /reschedule, коллеги — /transfer на начало окна) или в
 * колонку коллеги (/transfer на то же время). Ответ и 409 — как в сетке «Дня». Esc и палец — не тащат. Пациенты вымышленные.
 */
beforeEach(() => {
  localStorage.setItem('crm.schedule.view.v2', 'all')
  localStorage.setItem(MODE_KEY, 'list')
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'), media: query, addEventListener() {}, removeEventListener() {}, onchange: null,
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  under = null
})

const day = addDays(todayIn(), 1)
const DOCTORS = ['Айгерим Садыкова', 'Дастан Т.']

function visit(id: number, doctorId: number, minutes: number, name: string, extra: Partial<Appointment> = {}): Appointment {
  const startAt = slotInstant(day, minutes)
  return {
    id, doctorId, startAt, endAt: new Date(new Date(startAt).getTime() + 30 * 60_000).toISOString(), status: 'SCHEDULED',
    reply: 'NONE', version: 4, source: 'DOCTOR', debtSom: 0, firstVisit: false, chairManual: false, lockedForDoctors: false,
    patient: { id, fullName: name, phone: '996555000111', telegram: false }, ...extra,
  }
}

/** Свободные окна: у первого врача 14:00–18:00, у второго 13:00–18:00. */
function backend(list: Appointment[]) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json(q.get('date') === day ? list.filter((a) => String(a.doctorId) === q.get('doctorId')) : [])
    }),
    http.get('*/api/slots', ({ request }) => {
      const q = new URL(request.url).searchParams
      const date = q.get('date')!
      const start = q.get('doctorId') === '1' ? 14 : 13
      return HttpResponse.json({
        workingDay: true, workStart: '09:00:00', workEnd: '18:00:00', breaks: [],
        free: date === day ? [{ start: slotInstant(date, start * 60), end: slotInstant(date, 18 * 60) }] : [],
        work: [{ start: slotInstant(date, 9 * 60), end: slotInstant(date, 18 * 60) }],
      } satisfies Schemas['SlotsView'])
    }),
  )
}

/** Что под курсором: в jsdom нет раскладки — цель задаёт тест (elementFromPoint). */
let under: Element | null = null
beforeEach(() => {
  document.elementFromPoint = () => under
})

async function openTomorrow() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Следующий день' }))
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(dayTitle(day))
}

const column = (name: string) => screen.getByRole('region', { name })
const rowOf = (button: HTMLElement) => button.closest('li')!
const pointer = { pointerId: 1, button: 0, pointerType: 'mouse' }

/** Нажать на строке приёма, сдвинуть мышь на цель и отпустить; click после — как у браузера. */
function drag(row: HTMLElement, target: Element) {
  fireEvent.pointerDown(row, { ...pointer, clientX: 10, clientY: 10 })
  under = target
  fireEvent.pointerMove(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.pointerUp(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.click(within(row).getAllByRole('button')[0]!)
}

test('«Список»: в свободное окно коллеги — /transfer на начало окна, карточка не открылась, «Передано…»', async () => {
  backend([visit(10, 1, 600, 'Бакыт М.')])
  const transfers: Schemas['AppointmentRequestsTransfer'][] = []
  server.use(http.post('*/api/appointments/10/transfer', async ({ request }) => {
    transfers.push((await request.json()) as Schemas['AppointmentRequestsTransfer'])
    return HttpResponse.json(visit(10, 2, 780, 'Бакыт М.', { version: 5 }))
  }))
  await openTomorrow()
  const row = rowOf(await within(column(DOCTORS[0]!)).findByRole('button', { name: /10:00–10:30, Бакыт М\./ }))
  expect(row).toHaveClass('can-drag')
  const free = rowOf(await within(column(DOCTORS[1]!)).findByRole('button', { name: /^Свободно с 13:00 до 18:00/ }))

  fireEvent.pointerDown(row, { ...pointer, clientX: 10, clientY: 10 })
  under = free
  fireEvent.pointerMove(row, { ...pointer, clientX: 300, clientY: 200 })
  // Пока тащат: строка бледная, окно подсвечено, у курсора — куда встанет
  expect(row).toHaveClass('moving')
  expect(free).toHaveClass('drop-ok')
  expect(document.querySelector('.list-drag-chip')).toHaveTextContent('Дастан, 13:00')
  fireEvent.pointerUp(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.click(within(row).getAllByRole('button')[0]!)

  await waitForSlow(() => expect(transfers).toEqual([{ version: 4, doctorId: 2, startAt: slotInstant(day, 780), durationMinutes: 30 }]))
  expect(await screen.findByText(/Передано: Дастан Т\., 13:00 \(было: Айгерим Садыкова, 10:00\)/)).toBeInTheDocument()
  expect(screen.queryByRole('complementary', { name: 'Карточка приёма' })).not.toBeInTheDocument()
  expect(document.querySelector('.list-drag-chip')).toBeNull()
})

test('«Список»: в своё свободное окно — /reschedule, «↩ Вернуть как было»', async () => {
  const list = [visit(10, 1, 600, 'Бакыт М.')]
  backend(list)
  const moves: Schemas['AppointmentRequestsReschedule'][] = []
  server.use(http.post('*/api/appointments/10/reschedule', async ({ request }) => {
    const body = (await request.json()) as Schemas['AppointmentRequestsReschedule']
    moves.push(body)
    list[0] = { ...list[0]!, version: 4 + moves.length, startAt: body.startAt, endAt: new Date(new Date(body.startAt).getTime() + 30 * 60_000).toISOString() }
    return HttpResponse.json(list[0])
  }))
  await openTomorrow()
  const col = column(DOCTORS[0]!)
  const row = rowOf(await within(col).findByRole('button', { name: /10:00–10:30, Бакыт М\./ }))
  drag(row, rowOf(await within(col).findByRole('button', { name: /^Свободно с 14:00 до 18:00/ })))

  await waitForSlow(() => expect(moves).toEqual([{ version: 4, startAt: slotInstant(day, 840), durationMinutes: 30 }]))
  const notice = await screen.findByText(/Перенесено на 14:00 \(было: 10:00\)/)
  await userEvent.click(within(notice).getByRole('button', { name: '↩ Вернуть как было' }))
  expect(await screen.findByText(/Вернули как было: 10:00/)).toBeInTheDocument()
  expect(moves[1]).toEqual({ version: 5, startAt: slotInstant(day, 600), durationMinutes: 30 })
})

test('«Список»: в колонку коллеги мимо окон — к нему на то же время', async () => {
  backend([visit(10, 1, 600, 'Бакыт М.')])
  const transfers: Schemas['AppointmentRequestsTransfer'][] = []
  server.use(http.post('*/api/appointments/10/transfer', async ({ request }) => {
    transfers.push((await request.json()) as Schemas['AppointmentRequestsTransfer'])
    return HttpResponse.json(visit(10, 2, 600, 'Бакыт М.', { version: 5 }))
  }))
  await openTomorrow()
  const row = rowOf(await within(column(DOCTORS[0]!)).findByRole('button', { name: /10:00–10:30, Бакыт М\./ }))
  drag(row, column(DOCTORS[1]!))

  await waitForSlow(() => expect(transfers).toEqual([{ version: 4, doctorId: 2, startAt: slotInstant(day, 600), durationMinutes: 30 }]))
  expect(await screen.findByText(/Передано: Дастан Т\., 10:00/)).toBeInTheDocument()
})

test('«Список»: 409 «Время занято» — приём возвращается и видно почему', async () => {
  backend([visit(10, 1, 600, 'Бакыт М.')])
  server.use(http.post('*/api/appointments/10/transfer', () => HttpResponse.json(
    { type: 'about:blank', title: 'Conflict', status: 409, detail: 'Время занято', code: 'time-taken' }, { status: 409 })))
  await openTomorrow()
  const row = rowOf(await within(column(DOCTORS[0]!)).findByRole('button', { name: /10:00–10:30, Бакыт М\./ }))
  drag(row, rowOf(await within(column(DOCTORS[1]!)).findByRole('button', { name: /^Свободно с 13:00/ })))

  expect(await screen.findByRole('alert')).toHaveTextContent('Не перенесли: Время занято')
  expect(await within(column(DOCTORS[0]!)).findByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()
})

test('«Список»: в свою же колонку на то же время, Esc, палец — ничего не уходит; простое нажатие — карточка', async () => {
  backend([visit(10, 1, 600, 'Бакыт М.')])
  let posted = false
  server.use(http.post('*/api/appointments/:id/:action', () => { posted = true; return HttpResponse.json({}) }))
  await openTomorrow()
  const col = column(DOCTORS[0]!)
  const button = await within(col).findByRole('button', { name: /10:00–10:30, Бакыт М\./ })
  const row = rowOf(button)

  // Своя колонка — «Здесь и стоит»
  fireEvent.pointerDown(row, { ...pointer, clientX: 10, clientY: 10 })
  under = col
  fireEvent.pointerMove(row, { ...pointer, clientX: 300, clientY: 200 })
  expect(document.querySelector('.list-drag-chip')).toHaveTextContent('Здесь и стоит')
  fireEvent.pointerUp(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.click(button)

  // Esc посреди перетаскивания
  fireEvent.pointerDown(row, { ...pointer, clientX: 10, clientY: 10 })
  under = column(DOCTORS[1]!)
  fireEvent.pointerMove(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(row).not.toHaveClass('moving')
  fireEvent.pointerUp(row, { ...pointer, clientX: 300, clientY: 200 })
  fireEvent.click(button)

  // Палец не тащит
  fireEvent.pointerDown(row, { ...pointer, pointerType: 'touch', clientX: 10, clientY: 10 })
  fireEvent.pointerMove(row, { ...pointer, pointerType: 'touch', clientX: 300, clientY: 200 })
  expect(row).not.toHaveClass('moving')
  fireEvent.pointerUp(row, { ...pointer, pointerType: 'touch', clientX: 300, clientY: 200 })

  await new Promise((r) => setTimeout(r, 50))
  expect(posted).toBe(false)
  expect(screen.queryByRole('complementary', { name: 'Карточка приёма' })).not.toBeInTheDocument()

  // Нажатие без сдвига — карточка приёма, как раньше
  await userEvent.click(button)
  expect(await screen.findByRole('complementary', { name: 'Карточка приёма' })).toBeInTheDocument()
})

test('«Список»: состоявшийся приём не тащится', async () => {
  backend([visit(10, 1, 600, 'Состоялся Т.', { status: 'DONE' })])
  await openTomorrow()
  expect(rowOf(await screen.findByRole('button', { name: /Состоялся Т\./ }))).not.toHaveClass('can-drag')
})
