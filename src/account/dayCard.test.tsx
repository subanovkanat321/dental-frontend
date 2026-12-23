import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { dayTodos } from './dayTodos'

type Day = Schemas['DayCardDay']

/** Вымышленный день врача: 6 приёмов, 2 пришли, следующий — «П. Б.» в 14:30 по Бишкеку. */
const DAY: Day = {
  own: true, total: 6, done: 2, left: 4, unconfirmedTomorrow: 3,
  unconfirmedLink: 'screen=booked&day=tomorrow&unconfirmed=1&doctor=1', tasks: 1, alerts: 1, debtors: 2, debtSom: 4500, revenueSom: 12000,
  next: { startAt: '2026-12-17T08:30:00Z', patient: 'П. Б.', link: 'appointment=77' },
  upcoming: [{ startAt: '2026-12-17T08:30:00Z', patient: 'П. Б.', link: 'appointment=77' }], tomorrow: 4, todo: [],
}

beforeEach(() => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, fullName: 'Айгерим Тестова' })),
    http.get('*/api/support/tickets', () => HttpResponse.json([])),
    http.get('*/api/platform-info', () => HttpResponse.json({})),
  )
})
afterEach(() => {
  window.location.hash = ''
})

async function openChat() {
  const user = userEvent.setup()
  renderApp()
  openItem('help')
  const panel = await screen.findByRole('complementary', { name: 'Помощь' })
  return { user, panel }
}

test('карточка дня: приветствие, цифры, следующий и что требует внимания', async () => {
  server.use(
    http.get('*/api/assist/day', () => HttpResponse.json(DAY)),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 2 } satisfies Schemas['QuestionControllerNewCount'])),
  )
  const { panel } = await openChat()
  const card = await within(panel).findByRole('region', { name: /Айгерим!/ })
  expect(within(card).getByRole('heading')).toHaveTextContent(/^(Доброе утро|Добрый день|Добрый вечер|Доброй ночи), Айгерим!$/)
  expect(await within(card).findByRole('button', { name: '6 моих приёмов' })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: '4 ещё ждём' })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /^Моя выручка сегодня: 12\s000 сом$/ })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Следующий\s*14:30 · П\. Б\./ })).toBeInTheDocument()
  const todos = within(card).getByRole('list', { name: 'Требует внимания' })
  expect(todos).toHaveTextContent('Не подтвердили завтра: 3')
  expect(await within(todos).findByText('2 вопроса пациентов ждут ответа')).toBeInTheDocument()
  expect(todos).toHaveTextContent(/Должны 2 пациента — 4\s500 сом/)
})

test('нажатие на строку — переход в раздел, окно закрывается', async () => {
  server.use(http.get('*/api/assist/day', () => HttpResponse.json(DAY)))
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: /Не подтвердили завтра: 3/ }))
  expect(screen.queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument()
  expect(window.location.hash).toContain('patients/booked')
})

test('нет прав на деньги — ни выручки, ни должников (сервер прислал null)', async () => {
  server.use(http.get('*/api/assist/day', () => HttpResponse.json({ ...DAY, own: false, debtors: undefined, debtSom: undefined, revenueSom: undefined, alerts: undefined })))
  const { panel } = await openChat()
  const card = await within(panel).findByRole('region', { name: /Айгерим!/ })
  expect(await within(card).findByRole('button', { name: '6 приёмов' })).toBeInTheDocument()
  expect(card).toHaveTextContent('вся клиника')
  expect(card).not.toHaveTextContent(/выручка|Должны|анкете/)
})

test('dayTodos: только ненулевые строки, заявки и вопросы — горячие', () => {
  const empty: Day = { own: true, total: 0, done: 0, left: 0, unconfirmedTomorrow: 0, unconfirmedLink: 'x', tasks: 0, alerts: 0, debtors: 0, upcoming: [], tomorrow: 0, todo: [] }
  expect(dayTodos(empty, 0, 0)).toEqual([])
  const list = dayTodos(empty, 1, 5)
  expect(list.map((t) => t.text)).toEqual(['1 заявка на запись', '5 вопросов пациентов ждут ответа'])
  expect(list.every((t) => t.hot)).toBe(true)
  expect(dayTodos({ ...empty, alerts: 2 }, 0, 0)[0]).toMatchObject({ quick: 'ALERTS', text: 'Важно в анкете у 2 пациентов сегодня' })
})
