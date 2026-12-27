import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { choose } from '../test/select'
import { daysLeft, goalState, goalsSummary, initials, metricHint, metricState, monthPace, sortGoals, summaryLine } from './doctorGoalsMath'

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

const CLINIC: Row[] = [row(1, 'Айгерим Садыкова', 72, { revenueSom: 120000, rating: 4.8, reviews: 12, photoUrl: '/doctors/1/photo?v=2' }), row(2, 'Дастан Т.', 40, { revenueSom: 0 }), row(3, 'Бакыт Примеров', 100)]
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

test('руководитель: строка «Цели врачей ›» в «Ещё» ведёт на страницу с карточками и капсулами', async () => {
  as(me)
  window.location.hash = '/more'
  renderApp()
  const today = await screen.findByRole('region', { name: 'Моя клиника сегодня' })
  await userEvent.click(await within(today).findByRole('button', { name: 'Цели врачей: 3 врача · в среднем 71% цели' }))
  expect(window.location.hash).toBe('#/me/goals')
  const page = await screen.findByRole('region', { name: 'Цели врачей' })
  // Итог — как счёт в банке: крупно процент, капсула с выводом, ниже — строки
  expect(within(page).getByLabelText('Итог по целям')).toHaveTextContent('До цели60 приёмов и 9 новых пациентовВыполнили цель1 из 3 врачей')
  expect(page).toHaveTextContent('71%цели, в среднем по врачам')
  expect(within(page).getByRole('progressbar', { name: 'В среднем по врачам: 71%' })).toHaveAttribute('aria-valuenow', '71')
  expect(within(page).getByText('Выполнено 71% цели')).toBeInTheDocument()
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
  // Ноль выручки — не «0 сом», а приглушённо «Выручки пока нет»
  const zero = within(list).getAllByRole('listitem')[2]!
  expect(zero).toHaveTextContent('Выручки пока нет')
  expect(zero).not.toHaveTextContent('Выручка 0')
  // Сколько осталось до цели — словами
  expect(first).toHaveTextContent('10 из 40')
  expect(first).toHaveTextContent('Осталось 30')
  // Тестовое «сейчас» — ноябрь, месяц данных — декабрь: темпа ещё нет, все «в темпе», метки и подписи нет
  expect(first.querySelector('.dgoals-state')).toHaveTextContent('Идёт в темпе')
  expect(within(page).queryByText(/где надо быть сегодня/i)).not.toBeInTheDocument()
  expect(page.querySelector('.capsule-mark')).toBeNull()
  // Порядок — компактный переключатель справа от заголовка списка, а не выпадающий список (2026-12-18)
  expect(within(page).queryByRole('combobox', { name: 'Порядок врачей' })).not.toBeInTheDocument()
  const sort = within(page).getByRole('group', { name: 'Порядок врачей' })
  expect(within(sort).getAllByRole('button').map((b) => b.textContent)).toEqual(['По % цели', 'По приёмам', 'По новым'])
  expect(within(sort).getByRole('button', { name: 'По % цели' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(sort).getByRole('button', { name: 'По приёмам' }))
  expect(names(list)).toEqual(['Бакыт Примеров', 'Дастан Т.', 'Айгерим Садыкова'])
  expect(within(sort).getByRole('button', { name: 'По приёмам' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(sort).getByRole('button', { name: 'По новым' }))
  expect(names(list)).toEqual(['Бакыт Примеров', 'Дастан Т.', 'Айгерим Садыкова'])
  await userEvent.click(within(sort).getByRole('button', { name: 'По % цели' }))
  expect(names(list)).toEqual(['Бакыт Примеров', 'Айгерим Садыкова', 'Дастан Т.'])
})

test('15 декабря: засечки темпа на капсулах, отстающий — «Ниже темпа месяца», выполнивший — «Цель выполнена»', async () => {
  fixNow('2026-12-15T12:00:00+06:00')
  as(me)
  window.location.hash = '/me/goals'
  renderApp()
  const page = await screen.findByRole('region', { name: 'Цели врачей' })
  // Итог: сколько дней осталось, вывод словами, сколько до цели; что значат засечки — строкой с тем же знаком, без легенды
  expect(await within(page).findByLabelText('Итог по целям')).toHaveTextContent(
    'До цели60 приёмов и 9 новых пациентовГде надо быть сегодня48%Выполнили цель1 из 3 врачей')
  expect(within(page).getByText('Декабрь · осталось 17 дней')).toBeInTheDocument()
  expect(within(page).getByText('Идём в темпе')).toBeInTheDocument()
  expect(within(page).getByText('Где надо быть сегодня').querySelector('.capsule-mark-sample')).not.toBeNull()
  const cards = within(within(page).getByRole('list', { name: 'Врачи клиники' })).getAllByRole('listitem')
  expect(cards.map((c) => c.querySelector('.dgoals-state')?.textContent)).toEqual(['Цель выполнена', 'Идёт в темпе', 'Идёт в темпе'])
  // Засечки — на «Приёмах» и «Новых»; у «Пациентов всего» (итог к концу месяца) и у выполненной цели — нет
  expect(cards[1]!.querySelectorAll('.capsule-mark')).toHaveLength(2)
  expect(cards[0]!.querySelectorAll('.capsule-mark')).toHaveLength(0)
  // Подсказка при наведении на капсулу: сколько надо сегодня (40 приёмов × 48% ≈ 19)
  expect(cards[1]!.querySelector('.capsule')).toHaveAttribute('title', 'Где надо быть сегодня: 19 из 40')
})

test('один врач: без «1 врач, 0 выполнили» и без сортировки; плитка отстающей цели — отдельно от общего итога', async () => {
  fixNow('2026-12-25T12:00:00+06:00')
  as(me)
  server.use(http.get('*/api/doctor-stats/clinic', () => HttpResponse.json({ month: '2026-12', rows: [
    row(1, 'Айгерим Садыкова', 73, { visits: 9, visitsGoal: 20, visitsPercent: 45, newPatients: 9, newPatientsGoal: 5, newPatientsPercent: 100, patients: 9, patientsGoal: 5, patientsPercent: 100 }),
  ] })))
  window.location.hash = '/me/goals'
  renderApp()
  const page = await screen.findByRole('region', { name: 'Цели врачей' })
  expect(await within(page).findByLabelText('Итог по целям')).toHaveTextContent(/^До цели11 приёмовГде надо быть сегодня81%$/)
  expect(page).not.toHaveTextContent('Выполнили цель')
  expect(within(page).queryByRole('group', { name: 'Порядок врачей' })).not.toBeInTheDocument()
  const tiles = [...page.querySelectorAll('.dgoals-metric')]
  expect(tiles.map((t) => t.getAttribute('data-state'))).toEqual(['behind', 'done', 'done'])
  expect(tiles[0]).toHaveTextContent('Осталось 11 · по 2 в день')
  expect(tiles[1]).toHaveTextContent('Цель выполнена, +4 сверху')
})

test('цель словами: дни месяца, отставание меньше одного человека — не отставание', () => {
  expect(daysLeft('2026-12', '2026-12-25')).toBe(7)
  expect(daysLeft('2026-12', '2026-12-31')).toBe(1)
  expect(daysLeft('2026-11', '2026-12-01')).toBe(0)
  expect(metricState(0, 2, 0, 30)).toBe('ontrack')
  expect(metricState(0, 2, 0, 60)).toBe('behind')
  expect(metricHint(3, 5, 7)).toBe('Осталось 2 за 7 дней')
  expect(metricHint(5, 5, 7)).toBe('Цель выполнена')
  expect(metricHint(3, 5, 0)).toBe('Осталось 2')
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
  expect(within(page).getByLabelText('Итог по целям')).toHaveTextContent('Выполнили цель1 из 4 врачей')
  expect(within(page).getByLabelText('В среднем по врачам: 61%')).toBeInTheDocument()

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
