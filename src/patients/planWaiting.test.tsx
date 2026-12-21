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

/** Бывшая карточка «📨 План отправлен» (2026-12-10 — внутри «План есть»): Чолпон был недавно, но план ему отправили. */
const sentRow: Schemas['ComebacksCandidate'] = { patientId: 23, fullName: 'Вымышленный Чолпон', phone: '996700100202', telegram: true,
  reason: 'PLAN', planSom: 9000, invites: 0, urgent: 0, invitedAuto: false, plan: ['зуб 21 — Винир'], lastVisit: '2026-12-01T04:00:00Z',
  planSentAt: '2026-12-08T05:00:00Z', planAgreedAt: '2026-12-09T05:00:00Z', doctorId: 1 }

/** Как сервер: все или только кому отправили план (sent=true); итоги карточки — по всем. */
const merged = (q: URLSearchParams): Schemas['ComebacksPlanBoard'] => {
  const all = [...rows, sentRow]
  const shown = q.get('sent') === 'true' ? all.filter((r) => r.planSentAt) : all
  return { patients: shown.slice(0, Number(q.get('limit') ?? 50)), total: shown.length, totalSom: shown.reduce((a, r) => a + r.planSom, 0),
    allPatients: 3, allSom: 79000, days: 30, doctors: [], sent: 1 }
}

const board = (q: URLSearchParams): Schemas['ComebacksPlanBoard'] => {
  const limit = Number(q.get('limit') ?? 50)
  const shown = rows
  return { patients: shown.slice(0, limit), total: shown.length, totalSom: shown.reduce((a, r) => a + r.planSom, 0), allPatients: 2,
    allSom: 70000, days: Number(q.get('days') ?? 30), doctors: [{ doctorId: 1, patients: 1, som: 52000 }, { doctorId: 2, patients: 1, som: 18000 }],
    sent: 0 }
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

test('«💎 План есть, не записались» — первая карточка по умолчанию: дороже — выше, «Позвать»; ни плашки, ни отборов', async () => {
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
  // Сначала карточки (2026-12-21, владелец), список — после выбора
  expect(screen.queryByRole('list', { name: 'Кого вернуть' })).not.toBeInTheDocument()
  await userEvent.click(within(await screen.findByRole('group', { name: 'Кого позвать' })).getByRole('button', { name: /План есть/ }))
  const list = await screen.findByRole('list', { name: 'Кого вернуть' })
  const items = within(list).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('Вымышленная Асель')
  expect(items[0]).toHaveTextContent('52 000 сом')
  expect(items[0]).toHaveTextContent(/без визита \d+ дн\./)
  expect(items[0]).toHaveTextContent('ещё не звали')
  expect(items[1]).toHaveTextContent('Вымышленный Бек')
  expect(items[1]).toHaveTextContent(/звали .*назад/)
  expect(screen.getByLabelText('В отборе')).toHaveTextContent('2 пациента · в планах 70 000 сом')
  // Вся клиника, без врача; без плашки «Вернуть можно» и без отборов «Не был / Звали ли / Остаток»
  expect(asked.some((q) => q.get('limit') === '50' && !q.has('doctorId'))).toBe(true)
  expect(screen.queryByRole('region', { name: 'Можно вернуть' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '90+ дней' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Звали — не записались' })).not.toBeInTheDocument()

  // «Позвать» — тот же поток приглашения: готовый текст, Telegram
  await userEvent.click(within(screen.getAllByRole('listitem')[0]!).getByRole('button', { name: 'Позвать' }))
  expect(await screen.findByRole('textbox', { name: 'Текст приглашения' })).toHaveValue('Здравствуйте! Лечение не закончено.')
  expect(screen.getByRole('button', { name: '📤 В Telegram' })).toBeInTheDocument()
  // Ни имён, ни телефонов в адресе и памяти устройства
  expect(window.location.hash).not.toMatch(/Асель|996700/)
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/Асель|996700/)
})

test('никого с планом — ни плашки, ни карточки «План есть»: карточки, «Все» — после выбора', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await findSub(/^Позвать снова/))
  const cards = await screen.findByRole('group', { name: 'Кого позвать' })
  expect(within(cards).queryByRole('button', { name: /План есть/ })).not.toBeInTheDocument()
  await userEvent.click(within(cards).getByRole('button', { name: /Все/ }))
  expect(within(screen.getByRole('group', { name: 'Кого позвать' })).getByRole('button', { name: /Все/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('region', { name: 'Можно вернуть' })).not.toBeInTheDocument()
})

test('над расписанием плитки «с планом ждут звонка» нет', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/comebacks/plans', ({ request }) => HttpResponse.json(board(new URL(request.url).searchParams))),
  )
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText(/ждут звонка ·|с планом ждёт звонка|с планом ждут звонка/)).not.toBeInTheDocument()
})

test('ассистенту — ни запроса: суммы плана он не видит', async () => {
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
  expect(asked).toBe(0)
})

test('одна карточка вместо «План отправлен»: пометка «📨 план отправлен 8 дек», отбор «📨 Отправлен», «Позвать всех» — PLAN_SENT', async () => {
  const asked: URLSearchParams[] = []
  const groups: (string | null)[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/comebacks/plans', ({ request }) => {
      const q = new URL(request.url).searchParams
      asked.push(q)
      return HttpResponse.json(merged(q))
    }),
    http.get('*/api/patient-groups/members', ({ request }) => {
      groups.push(new URL(request.url).searchParams.get('ready'))
      return HttpResponse.json({ name: 'План есть, не записались', total: 3, inBot: 2, optedOut: 0, patients: [],
        taskTitle: 'Позвонить: обсудить план лечения — записать', messageText: 'Здравствуйте, {имя}!', history: [] } satisfies Schemas['SegmentServiceMembers'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub(/^Позвать снова/))
  const cards = await screen.findByRole('group', { name: 'Кого позвать' })
  expect(within(cards).queryByRole('button', { name: /План отправлен/ })).not.toBeInTheDocument()
  await user.click(within(cards).getByRole('button', { name: /План есть/ }))
  expect(within(cards).getByRole('button', { name: /План есть/ })).toHaveAttribute('aria-pressed', 'true')
  const list = await screen.findByRole('list', { name: 'Кого вернуть' })
  const row = within(list).getAllByRole('listitem').find((li) => li.textContent?.includes('Вымышленный Чолпон'))!
  expect(row).toHaveTextContent('📨 план отправлен 8 дек')
  expect(within(row).getByText('План согласован')).toBeInTheDocument()
  expect(within(list).getAllByRole('listitem')[0]).not.toHaveTextContent('план отправлен')
  // «Позвать всех» — группа с правилом этой же карточки
  expect(await screen.findByRole('button', { name: 'Позвать всех 3' })).toBeInTheDocument()
  expect(groups).toContain('PLAN_SENT')

  await user.click(screen.getByRole('button', { name: /📨 Отправлен/ }))
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Кого вернуть' })).getAllByRole('listitem')).toHaveLength(1))
  expect(asked.at(-1)?.get('sent')).toBe('true')
  expect(screen.getByRole('button', { name: /📨 Отправлен/ })).toHaveAttribute('aria-pressed', 'true')
})

test('старая ссылка на «План отправлен» (…/comeback/sent) открывает «💎 План есть, не записались»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/comebacks/plans', ({ request }) => HttpResponse.json(merged(new URL(request.url).searchParams))),
  )
  window.location.hash = '/patients/comeback/sent'
  renderApp()
  const cards = await screen.findByRole('group', { name: 'Кого позвать' })
  await waitFor(() => expect(within(cards).getByRole('button', { name: /План есть/ })).toHaveAttribute('aria-pressed', 'true'))
  expect(await screen.findByRole('list', { name: 'Кого вернуть' })).toHaveTextContent('Вымышленный Чолпон')
})

test('телефон: в листе «Кого позвать» «Все» — первой строкой, «План есть» — за ней (открыт по умолчанию «План есть»)', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: /max-width: (760|640)px/.test(query), addEventListener() {}, removeEventListener() {} }))
  server.use(
    http.get('*/api/comebacks', () => HttpResponse.json({ patients: [], planSom: 0, planPatients: 0, noShows: 1, recalls: 2, total: 3, sent: 0, agreed: 0,
      cancelled: 0 } satisfies Schemas['ComebacksBoard'])),
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/comebacks/plans', ({ request }) => HttpResponse.json(board(new URL(request.url).searchParams))),
  )
  window.location.hash = '/patients/comeback'
  renderApp()
  // Без карточки в адресе — плитки; «План есть» выбрали — дальше строка с листом
  await userEvent.click(within(await screen.findByRole('group', { name: 'Кого позвать' })).getByRole('button', { name: /План есть/ }))
  const pick = await screen.findByRole('button', { name: /^Кого позвать: / })
  await userEvent.click(pick)
  const options = within(screen.getByRole('listbox', { name: 'Кого позвать' })).getAllByRole('option')
  expect(options[0]).toHaveTextContent(/Все/)
  expect(options[0]).not.toHaveTextContent(/План/)
  expect(options[1]).toHaveTextContent(/План есть/)
  expect(options[1]).toHaveAttribute('aria-selected', 'true')
})
