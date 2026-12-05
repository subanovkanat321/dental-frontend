import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'

/** Вымышленные пациенты с планом лечения, который они так и не начали; даты — заранее в прошлом. */
const rows: Schemas['ComebacksCandidate'][] = [
  { patientId: 21, fullName: 'Вымышленная Асель', phone: '996700100200', telegram: true, reason: 'PLAN', planSom: 52000, invites: 0, urgent: 0,
    invitedAuto: false, plan: ['зуб 36 — Коронка'], lastVisit: '2026-10-01T04:00:00Z', doctorId: 1 },
  { patientId: 22, fullName: 'Вымышленный Бек', phone: '996700100201', telegram: false, reason: 'PLAN', planSom: 18000, invites: 1, urgent: 0,
    invitedAuto: false, plan: ['зуб 14 — Пломба'], lastVisit: '2026-08-01T04:00:00Z', invitedAt: '2026-09-01T04:00:00Z', doctorId: 2 },
]

const board = (q: URLSearchParams): Schemas['ComebacksPlanBoard'] => {
  const limit = Number(q.get('limit') ?? 50)
  const invited = q.get('invited') ?? 'ANY'
  const shown = rows.filter((r) => invited === 'ANY' || (invited === 'INVITED') === Boolean(r.invitedAt))
  return { patients: shown.slice(0, limit), total: shown.length, totalSom: shown.reduce((a, r) => a + r.planSom, 0), allPatients: 2,
    allSom: 70000, days: Number(q.get('days') ?? 30), doctors: [{ doctorId: 1, patients: 1, som: 52000 }, { doctorId: 2, patients: 1, som: 18000 }] }
}

beforeEach(() => {
  window.location.hash = '/patients'
  localStorage.clear()
  vi.stubGlobal('open', vi.fn())
})
afterEach(() => {
  window.location.hash = ''
  vi.unstubAllGlobals()
})

test('«💎 План есть, не записались» — первая карточка по умолчанию: плашка «Вернуть можно», дороже — выше, «Позвать» и отборы', async () => {
  const asked: URLSearchParams[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/comebacks/plans', ({ request }) => {
      const q = new URL(request.url).searchParams
      asked.push(q)
      return HttpResponse.json(board(q))
    }),
    http.post('*/api/comebacks/21/draft', () => HttpResponse.json({ text: 'Здравствуйте! Лечение не закончено.', ai: false, lang: 'RU', telegram: true })),
  )
  renderApp()
  // Число у «Позвать снова» в меню — сколько ждут звонка
  const link = await findSub(/^Позвать снова/)
  await waitFor(() => expect(link).toHaveTextContent('2'))
  await userEvent.click(link)
  const banner = await screen.findByRole('region', { name: 'Можно вернуть' })
  expect(banner).toHaveTextContent('Вернуть можно ~70 000 сом: 2 пациента с планом лечения не записались')
  // Карточка по умолчанию — «План есть»: кнопки «Показать» на плашке нет
  expect(within(banner).queryByRole('button', { name: 'Показать' })).not.toBeInTheDocument()
  const list = await screen.findByRole('list', { name: 'Кого вернуть' })
  const items = within(list).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('Вымышленная Асель')
  expect(items[0]).toHaveTextContent('52 000 сом')
  expect(items[0]).toHaveTextContent(/не был \d+ дн\./)
  expect(items[0]).toHaveTextContent('ещё не звали')
  expect(items[1]).toHaveTextContent('Вымышленный Бек')
  expect(items[1]).toHaveTextContent(/звали .*назад/)
  // В отборе — вся клиника, без врача
  expect(asked.some((q) => q.get('limit') === '50' && !q.has('doctorId'))).toBe(true)

  // Отбор «Звали — не записались» уходит на сервер
  await userEvent.click(screen.getByRole('button', { name: 'Звали — не записались' }))
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Кого вернуть' })).getAllByRole('listitem')).toHaveLength(1))
  expect(asked.at(-1)!.get('invited')).toBe('INVITED')
  await userEvent.click(screen.getByRole('button', { name: 'Все' }))
  await userEvent.click(screen.getByRole('button', { name: '90+ дней' }))
  await waitFor(() => expect(asked.at(-1)!.get('days')).toBe('90'))

  // «Позвать» — тот же поток приглашения: готовый текст, Telegram
  await userEvent.click(within(screen.getAllByRole('listitem')[0]!).getByRole('button', { name: 'Позвать' }))
  expect(await screen.findByRole('textbox', { name: 'Текст приглашения' })).toHaveValue('Здравствуйте! Лечение не закончено.')
  expect(screen.getByRole('button', { name: '📤 В Telegram' })).toBeInTheDocument()
  // Ни имён, ни телефонов в адресе и памяти устройства
  expect(window.location.hash).not.toMatch(/Асель|996700/)
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/Асель|996700/)
})

test('никого с планом — ни плашки, ни карточки по умолчанию: открывается «Все»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await findSub(/^Позвать снова/))
  const cards = await screen.findByRole('group', { name: 'Кого позвать' })
  expect(within(cards).getByRole('button', { name: /Все/ })).toHaveAttribute('aria-pressed', 'true')
  expect(within(cards).queryByRole('button', { name: /План есть/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Можно вернуть' })).not.toBeInTheDocument()
})

test('ассистенту — ни запроса, ни плитки: суммы плана он не видит', async () => {
  let asked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })),
    http.get('*/api/comebacks/plans', () => {
      asked++
      return HttpResponse.json(board(new URLSearchParams()))
    }),
  )
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Пациенты с планом ждут звонка' })).not.toBeInTheDocument()
  expect(asked).toBe(0)
})

test('плитка над расписанием: «💎 2 пациента с планом ждут звонка», «Позвать» ведёт в карточку, ✕ — до завтра', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/comebacks/plans', ({ request }) => HttpResponse.json(board(new URL(request.url).searchParams))),
  )
  window.location.hash = '/schedule'
  renderApp()
  const tile = await screen.findByRole('region', { name: 'Пациенты с планом ждут звонка' })
  expect(tile).toHaveTextContent('2 пациента с планом ждут звонка · ~70 000 сом в планах')
  expect(within(tile).getByRole('link', { name: 'Позвать' })).toHaveAttribute('href', '#/patients/comeback/plan')
  await userEvent.click(within(tile).getByRole('button', { name: 'Скрыть до завтра' }))
  expect(screen.queryByRole('region', { name: 'Пациенты с планом ждут звонка' })).not.toBeInTheDocument()
  // В памяти — только дата
  expect(localStorage.getItem('dental.planTile.hiddenOn')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
})
