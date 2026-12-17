import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { choose } from '../test/select'
import { goalState, goalsSummary, initials, monthPace, sortGoals, summaryLine } from './doctorGoalsMath'

/**
 * «Цели врачей» (2026-12-14): руководителю — «Я → Цели врачей» и строка в «Моей клинике сегодня»; владельцу платформы —
 * «Платформа → Цели врачей» с фильтрами. Проценты считает сервер (DoctorStats) — здесь только показ. Данные вымышленные.
 */

type Row = Schemas['DoctorStatsRow']
type Me = Schemas['BookingViewsMe']

function row(id: number, name: string, goal: number, extra: Partial<Row> = {}): Row {
  return { doctorId: id, name, visits: 10 * id, visitsGoal: 40, newPatients: id, newPatientsGoal: 5, reviews: 0, patients: 20,
    patientsGoal: 25, visitsPercent: goal, newPatientsPercent: goal, patientsPercent: 80, goalPercent: goal, ...extra }
}

const CLINIC: Row[] = [row(1, 'Айгерим Садыкова', 72, { revenueSom: 120000, rating: 4.8, reviews: 12, photoUrl: '/doctors/1/photo?v=2' }), row(2, 'Дастан Т.', 40), row(3, 'Бакыт Примеров', 100)]
const PLATFORM: Row[] = [
  row(1, 'Айгерим Садыкова', 72, { clinicId: 1, clinicName: 'Улыбка' }),
  row(2, 'Дастан Т.', 40, { clinicId: 1, clinicName: 'Улыбка' }),
  row(5, 'Нурлан Образцов', 30, { clinicId: 7, clinicName: 'Дента Б' }),
  row(6, 'Жылдыз Тестова', 100, { clinicId: 7, clinicName: 'Дента Б' }),
]

function as(who: Me) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/doctor-stats/clinic', () => HttpResponse.json({ month: '2026-12', rows: CLINIC } satisfies Schemas['DoctorStatsTable'])),
    http.get('*/api/platform/doctor-goals', () => HttpResponse.json({ month: '2026-12', rows: PLATFORM } satisfies Schemas['DoctorStatsTable'])),
  )
}

const names = (list: HTMLElement) => within(list).getAllByRole('listitem').map((li) => li.querySelector('b')?.textContent)

test('итог и порядок: среднее %, сколько выполнили; по % цели, по приёмам, по новым', () => {
  expect(goalsSummary(CLINIC)).toEqual({ count: 3, average: 71, reached: 1 })
  expect(summaryLine(CLINIC)).toBe('3 врача · в среднем 71% цели')
  expect(goalsSummary([])).toEqual({ count: 0, average: 0, reached: 0 })
  expect(sortGoals(CLINIC, 'goal').map((r) => r.doctorId)).toEqual([3, 1, 2])
  expect(sortGoals(CLINIC, 'visits').map((r) => r.doctorId)).toEqual([3, 2, 1])
  expect(sortGoals(CLINIC, 'new').map((r) => r.doctorId)).toEqual([3, 2, 1])
})

test('темп месяца, статус и инициалы (дизайн 2026-12-15)', () => {
  expect(monthPace('2026-12', '2026-12-15')).toBe(48)
  expect(monthPace('2026-12', '2026-12-31')).toBe(100)
  expect(monthPace('2026-11', '2026-12-01')).toBe(100)
  expect(monthPace('2027-01', '2026-12-15')).toBe(0)
  expect(monthPace('2026-02', '2026-02-14')).toBe(50)
  // Выполнил — «готово»; до 10 пунктов ниже темпа — «в темпе»; дальше — «ниже темпа» (мягкий жёлтый, не красный)
  expect(goalState(100, 48)).toBe('done')
  expect(goalState(40, 48)).toBe('ontrack')
  expect(goalState(37, 48)).toBe('behind')
  expect(initials('Айгерим Садыкова')).toBe('АС')
  expect(initials('Дастан Т.')).toBe('ДТ')
  expect(initials('  Бакыт  ')).toBe('Б')
})

test('руководитель: строка «Цели врачей ›» в «Ещё» ведёт на страницу с карточками и полосами', async () => {
  as(me)
  window.location.hash = '/more'
  renderApp()
  const today = await screen.findByRole('region', { name: 'Моя клиника сегодня' })
  await userEvent.click(await within(today).findByRole('button', { name: 'Цели врачей: 3 врача · в среднем 71% цели' }))
  expect(window.location.hash).toBe('#/me/goals')
  const page = await screen.findByRole('region', { name: 'Цели врачей' })
  expect(within(page).getByLabelText('Итог по целям')).toHaveTextContent('3 врача71% в среднем1 выполнил цель')
  const list = within(page).getByRole('list', { name: 'Врачи клиники' })
  expect(names(list)).toEqual(['Бакыт Примеров', 'Айгерим Садыкова', 'Дастан Т.'])
  const first = within(list).getAllByRole('listitem')[1]!
  expect(within(first).getByLabelText('Цель месяца: 72%')).toBeInTheDocument()
  // Фото врача вместо инициалов; без фото — инициалы
  expect(first.querySelector('.dgoals-avatar img')).toHaveAttribute('src', '/doctors/1/photo?v=2')
  expect(within(list).getAllByRole('listitem')[2]!.querySelector('.dgoals-avatar')).toHaveTextContent('ДТ')
  expect(within(first).getByRole('progressbar', { name: 'Приёмы: 10 из 40' })).toHaveAttribute('aria-valuenow', '72')
  expect(within(first).getByRole('progressbar', { name: 'Новые пациенты: 1 из 5' })).toBeInTheDocument()
  expect(within(first).getByRole('progressbar', { name: 'Пациентов всего: 20 из 25' })).toBeInTheDocument()
  expect(first).toHaveTextContent('Выручка 120 000 сом')
  // Дизайн 2026-12-15: «ещё N» до цели и статус по темпу месяца у каждой карточки
  expect(first).toHaveTextContent('10 из 40 · ещё 30')
  // Тестовое «сейчас» — ноябрь, месяц данных — декабрь: темпа ещё нет, все «в темпе», метки и подписи нет
  expect(first.querySelector('.dgoals-state')).toHaveTextContent('Идёт в темпе')
  expect(within(page).queryByText(/где надо быть сегодня/)).not.toBeInTheDocument()
  await choose(within(page).getByRole('combobox', { name: 'Порядок врачей' }), 'По приёмам')
  expect(names(list)).toEqual(['Бакыт Примеров', 'Дастан Т.', 'Айгерим Садыкова'])
})

test('15 декабря: метка темпа на полосах, отстающий — «Ниже темпа месяца», выполнивший — «Цель выполнена»', async () => {
  fixNow('2026-12-15T12:00:00+06:00')
  as(me)
  window.location.hash = '/me/goals'
  renderApp()
  const page = await screen.findByRole('region', { name: 'Цели врачей' })
  expect(await within(page).findByText(/где надо быть сегодня: прошло 48% месяца/)).toBeInTheDocument()
  const cards = within(within(page).getByRole('list', { name: 'Врачи клиники' })).getAllByRole('listitem')
  expect(cards.map((c) => c.querySelector('.dgoals-state')?.textContent)).toEqual(['Цель выполнена', 'Идёт в темпе', 'Идёт в темпе'])
  // Метка — на «Приёмах» и «Новых»; у «Пациентов всего» (итог к концу месяца) и у выполненной полосы — нет
  expect(cards[1]!.querySelectorAll('.dgoals-pace')).toHaveLength(2)
  expect(cards[0]!.querySelectorAll('.dgoals-pace')).toHaveLength(0)
})

test('врач без руководства не видит строки «Цели врачей»', async () => {
  as({ ...me, admin: false })
  window.location.hash = '/more'
  renderApp()
  const today = await screen.findByRole('region', { name: 'Моя клиника сегодня' })
  expect(within(today).queryByRole('button', { name: /^Цели врачей/ })).not.toBeInTheDocument()
})

test('платформа: все клиники, фильтры по клинике, имени и «только отстающие»', async () => {
  as({ ...me, owner: true, platform: true })
  server.use(
    http.get('*/api/platform/clinics', () => HttpResponse.json([])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
  )
  window.location.hash = '/platform/goals'
  renderApp()
  const page = await screen.findByRole('region', { name: 'Цели врачей всех клиник' }, { timeout: 4000 })
  const list = await within(page).findByRole('list', { name: 'Врачи' })
  expect(names(list)).toEqual(['Жылдыз Тестова', 'Айгерим Садыкова', 'Дастан Т.', 'Нурлан Образцов'])
  expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Дента Б')
  expect(within(page).getByLabelText('Итог по целям')).toHaveTextContent('4 врача61% в среднем1 выполнил цель')

  const clinic = within(page).getByRole('combobox', { name: 'Клиника' })
  await choose(clinic, 'Дента Б')
  expect(names(list)).toEqual(['Жылдыз Тестова', 'Нурлан Образцов'])
  await userEvent.click(within(page).getByRole('checkbox', { name: 'Только отстающие (меньше 50%)' }))
  expect(names(list)).toEqual(['Нурлан Образцов'])
  await choose(clinic, 'Все клиники')
  expect(names(list)).toEqual(['Дастан Т.', 'Нурлан Образцов'])
  await userEvent.type(within(page).getByRole('searchbox', { name: 'Поиск врача' }), 'дастан')
  expect(names(list)).toEqual(['Дастан Т.'])
  await userEvent.type(within(page).getByRole('searchbox', { name: 'Поиск врача' }), 'х')
  expect(within(page).getByText('Никого не нашли — измените фильтры.')).toBeInTheDocument()
})
