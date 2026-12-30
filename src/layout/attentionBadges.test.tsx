import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { App } from '../App'
import { isLate, QUESTION_LATE_MS } from '../lib/late'
import { waitsForUs } from '../platform/attention'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { WAITLIST_SEEN_KEY } from './waitlistSeen'
import { waitlistAction } from './patientsCounts'

/**
 * Необработанные обращения красными числами (2026-12-03, владелец: «обращения легко забываются, и в платформе тоже»):
 * заявки к подтверждению — у «Записаны», «Запросы города» — у «Вопросов» красным, кому перезвонить — у «Пациенты → Задачи», заявки «Подберите
 * мне время» — в «Лист ожидания»; у «Платформы» — обращения клиник без ответа, заявки и оплаты. Ответили — гаснет.
 * Данные вымышленные.
 */

beforeAll(warmSections, 60_000)

const nav = () => screen.getByRole('navigation', { name: 'Разделы' })
const navReady = () => screen.findByRole('navigation', { name: 'Разделы' })
const tabs = (title: string) => screen.findByRole('navigation', { name: `Подразделы: ${title}` })

function renderWith(person: Schemas['BookingViewsMe']) {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(person)))
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><App /></QueryClientProvider>)
  return client
}

beforeEach(() => {
  localStorage.setItem(WAITLIST_SEEN_KEY, new Date().toISOString())
})

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

test('клиника: заявки у «Записаны», «Запросы города» — у «Вопросов», перезвоны — у «Задач»: красные, сумма у «Пациентов»', async () => {
  server.use(
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 2 })),
    http.get('*/api/clinic/opinions/count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/leads/summary', () => HttpResponse.json({ attention: 3 })),
  )
  window.location.hash = '/patients/all'
  renderWith(me)
  const row = await tabs('Пациенты')
  const booked = await within(row).findByRole('link', { name: 'Записаны: заявок ждут подтверждения — 2' })
  expect(within(booked).getByText('2')).not.toHaveClass('quiet')
  // С 2026-12-09 «Запросы» — часть «Вопросов», «Перезвонить» — блок «Задач»: числа — в их сумме
  const questions = await within(row).findByRole('link', { name: 'Вопросы: 1 без ответа' })
  expect(within(questions).getByText('1')).not.toHaveClass('quiet')
  const tasks = await within(row).findByRole('link', { name: 'Задачи: ждут — 3' })
  expect(within(tasks).getByText('3')).not.toHaveClass('quiet')
  expect(within(row).queryByRole('link', { name: /^Запросы|^Перезвонить/ })).toBeNull()
  expect(await within(nav()).findByLabelText('Пациенты: новое — 6')).not.toHaveClass('quiet')
  // «Расписание»: перезвоны — в «Пациентах»; число у раздела — только заявки на запись (2026-12-03), красным
  expect(await within(nav()).findByLabelText('Расписание: заявок ждут подтверждения — 2')).not.toHaveClass('quiet')
  // «Платформы» у сотрудника клиники нет — и числа её не спрашиваем
  expect(within(nav()).queryByRole('button', { name: /Платформа/ })).toBeNull()
})

test('подтвердили заявки и перезвонили — числа гаснут после перечитывания', async () => {
  server.use(
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/leads/summary', () => HttpResponse.json({ attention: 1 })),
  )
  window.location.hash = '/patients/all'
  const client = renderWith(me)
  await within(await tabs('Пациенты')).findByRole('link', { name: 'Записаны: заявок ждут подтверждения — 1' })
  await within(await tabs('Пациенты')).findByRole('link', { name: 'Задачи: ждут — 1' })

  server.use(
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 0 })),
    http.get('*/api/leads/summary', () => HttpResponse.json({ attention: 0 })),
  )
  await act(() => client.invalidateQueries())
  await waitFor(() => expect(within(nav()).queryByLabelText(/Пациенты: новое/)).toBeNull())
  const row = await tabs('Пациенты')
  expect(within(row).getByRole('link', { name: 'Записаны' })).toBeInTheDocument()
  expect(within(nav()).queryByLabelText(/Пациенты: новое/)).toBeNull()
})

test('ничего не ждёт — красных чисел нет', async () => {
  window.location.hash = '/patients/all'
  renderWith(me)
  const row = await tabs('Пациенты')
  expect(await within(row).findByRole('link', { name: 'Записаны' })).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: 'Вопросы' })).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: 'Задачи' })).toBeInTheDocument()
  expect(within(nav()).queryByLabelText(/Расписание:/)).toBeNull()
})

test('лист ожидания: заявка «Подберите мне время» без ответа — кого позвать; предложили окно или записали — нет', () => {
  const entry = (id: number, extra: object = {}) => ({ id, createdAt: '2026-12-01T05:00:00Z', ...extra })
  const list = [entry(1, { requestSource: 'BOT' }), entry(2, { requestSource: 'WEB', offeredAt: '2026-12-02T05:00:00Z' }),
    entry(3, { requestSource: 'BOT', upcoming: { startAt: '2026-12-05T05:00:00Z' } }), entry(4)]
  // Лист открыт (новые уже видели) — заявка всё равно считается: гаснет, только когда ответили
  expect(waitlistAction(list, [], [], true)).toBe(1)
  expect(waitlistAction(list, [], [4], false)).toBe(2)
})

test('давно ждёт: вопрос — после 2 часов; обращение клиники ждёт нас — открыто и не у бота или удаление не закрыто', () => {
  const now = Date.parse('2026-12-03T10:00:00Z')
  expect(isLate('2026-12-03T08:30:00Z', QUESTION_LATE_MS, now)).toBe(false)
  expect(isLate('2026-12-03T07:59:00Z', QUESTION_LATE_MS, now)).toBe(true)
  expect(isLate(undefined, QUESTION_LATE_MS, now)).toBe(false)
  const t = (extra: Partial<Schemas['SupportTicketsTicket']>): Schemas['SupportTicketsTicket'] =>
    ({ id: 1, clinicId: 1, viaBot: false, escalated: false, status: 'OPEN', kind: 'QUESTION', ...extra })
  expect(waitsForUs(t({}))).toBe(true)
  expect(waitsForUs(t({ viaBot: true }))).toBe(false)
  expect(waitsForUs(t({ viaBot: true, escalated: true }))).toBe(true)
  expect(waitsForUs(t({ status: 'ANSWERED' }))).toBe(false)
  expect(waitsForUs(t({ status: 'ANSWERED', kind: 'DELETION' }))).toBe(true)
  expect(waitsForUs(t({ status: 'CLOSED', kind: 'DELETION' }))).toBe(false)
})

// Владелец платформы, он же руководитель своей клиники (как в остальных тестах «Платформы»)
const owner: Schemas['BookingViewsMe'] = { ...me, owner: true, platform: true }

test('платформа: обращения без ответа — у «Платформы», «Обратной связи» и режима «Обращения»; ответили — гаснет', async () => {
  const ticket: Schemas['SupportTicketsTicket'] = { id: 5, clinicId: 1, clinicName: 'Клиника «Пример»', kind: 'PROBLEM', status: 'OPEN',
    author: 'Регистратура', preview: 'Не печатается чек', updatedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), viaBot: false, escalated: false }
  let answered = false
  server.use(
    http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: answered ? 0 : 1, applications: 1, payments: 1 })),
    http.get('*/api/platform/support/tickets', () => HttpResponse.json([{ ...ticket, status: answered ? 'ANSWERED' : 'OPEN' }])),
    http.get('*/api/platform/support/tickets/5', () => HttpResponse.json({ ticket: { ...ticket, status: answered ? 'ANSWERED' : 'OPEN' }, messages: [] })),
    http.post('*/api/platform/support/tickets/5/messages', () => {
      answered = true
      return HttpResponse.json({ ticket: { ...ticket, status: 'ANSWERED' }, messages: [] })
    }),
  )
  window.location.hash = '/platform/feedback/tickets'
  renderWith(owner)
  expect(await within(await navReady()).findByLabelText('Платформа: новое — 3')).not.toHaveClass('quiet')
  // Телефон: «Платформа» — в «Ещё», её красное число — и на «Ещё»
  expect(within(nav()).getByLabelText('Ещё: новое — 3')).not.toHaveClass('quiet')
  const row = await tabs('Платформа')
  expect(await within(row).findByRole('link', { name: 'Обратная связь: обращений без ответа — 1' })).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: 'Клиники: ждут решения — 2' })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Обращения: 1 без ответа' })).toBeInTheDocument()
  // Ждёт больше суток — тонкая красная полоска у строки
  const line = (await screen.findByRole('button', { name: 'Клиника «Пример»' })).closest('tr')!
  expect(line).toHaveClass('late')

  await userEvent.click(screen.getByRole('button', { name: 'Клиника «Пример»' }))
  const panel = await screen.findByRole('complementary', { name: 'Обращение' })
  await userEvent.type(within(panel).getByRole('textbox'), 'Исправили, обновите страницу')
  await userEvent.click(within(panel).getByRole('button', { name: 'Ответить' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /Обращения: \d+ без ответа/ })).toBeNull())
  expect(await within(nav()).findByLabelText('Платформа: новое — 2')).toBeInTheDocument()
})

test('менеджер платформы: только заявки у «Клиник», без «Обращений»', async () => {
  server.use(http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: 0, applications: 2, payments: 0 })))
  window.location.hash = '/platform/clinics'
  renderWith({ ...owner, owner: false })
  expect(await within(await navReady()).findByLabelText('Платформа: новое — 2')).toBeInTheDocument()
  expect(await within(await tabs('Платформа')).findByRole('link', { name: 'Клиники: ждут решения — 2' })).toBeInTheDocument()
})

test('платформа по короткому паролю — числа не спрашиваем', async () => {
  let asked = false
  server.use(http.get('*/api/platform/attention', () => {
    asked = true
    return HttpResponse.json({ tickets: 5, applications: 0, payments: 0 })
  }))
  window.location.hash = '/platform'
  renderWith({ ...owner, platform: false, platformPasswordShort: true })
  await within(await navReady()).findByRole('button', { name: /Платформа/ })
  expect(asked).toBe(false)
  expect(within(nav()).queryByLabelText(/Платформа: /)).toBeNull()
})
