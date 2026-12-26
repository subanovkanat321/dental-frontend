import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test, vi } from 'vitest'

import type { Schemas } from '../../api/client'
import { todayIn } from '../../lib/time'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'
import { LabOrderPage } from './LabOrderPage'
import { unitsOf } from './labUnits'

type Task = Schemas['LabTeamViewsTask']
type Tech = Schemas['LabTeamViewsTech']

const task = (over: Partial<Task> = {}): Task => ({
  id: 1, techId: 7, techName: 'Азамат', labId: 5, number: 12, clinicName: 'Клиника-А', work: 'Коронка 36', operation: 'Каркас', units: 3,
  rateSom: 400, amountSom: 1200, dueOn: '2099-02-10', status: 'NEW', urgent: false, proposed: false, live: true, ...over,
})
const tech = (over: Partial<Tech> = {}): Tech => ({ id: 7, name: 'Азамат', phone: '996700000982', notified: false, open: 1, overdue: 0, dueSom: 0, noRate: 0, proposed: 0, done: 0, inTime: 0, ...over })
const order: Schemas['LabLinkViewsPage'] = {
  state: 'OPEN', clinicName: 'Клиника-А', number: 12, sentOn: '2026-02-01', patientCode: 'П-0012', work: 'Коронка', teeth: '36, 37', fittings: [],
  works: [], rework: false, expiresAt: '2099-01-01T00:00:00Z',
}
const stats = (units = 0): Schemas['LabTeamViewsStats'] => ({ done: units ? 15 : 0, inTime: units ? 14 : 0,
  months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, units: i === 10 ? units * 2 : i === 11 ? units : 0, som: i === 11 ? 5600 : 0 })) })
const cabinet = (over: Partial<Schemas['LabLinkViewsCabinet']>) => server.use(
  http.get('*/web/l/login', () => HttpResponse.json({ state: 'done' })),
  http.get('*/web/l/my', () => HttpResponse.json({ labPhone: '996700000981', notified: true, technician: false, team: false, clinics: [], ...over } satisfies Schemas['LabLinkViewsCabinet'])),
)

beforeEach(() => {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', '/l')
})

test('Техник: сразу «Мои задания», взял в работу и сдал; заработанное — сверху', async () => {
  cabinet({ technician: true })
  let mine = task()
  const sent: unknown[] = []
  server.use(
    http.get('*/web/l/tasks', () => HttpResponse.json({ tasks: [mine], earnedSom: mine.status === 'DONE' ? 1200 : 0, payouts: [], stats: stats(mine.status === 'DONE' ? 14 : 0) } satisfies Schemas['LabTeamViewsMyTasks'])),
    http.get('*/web/l/tasks/1', () => HttpResponse.json({ task: mine, order } satisfies Schemas['LabTeamViewsMyTask'])),
    http.post('*/web/l/tasks/1/status', async ({ request }) => {
      expect(request.headers.get('X-Dental-Web')).toBe('1')
      const body = await request.json() as { status: Task['status'] }
      sent.push(body)
      mine = task({ status: body.status })
      return HttpResponse.json({ task: mine, order })
    }),
  )
  const user = userEvent.setup()
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: /№ 12 · Клиника-А/ }))
  // Одна вкладка — кнопок вкладок нет
  expect(screen.queryByRole('button', { name: 'Техники' })).toBeNull()
  expect(await screen.findByRole('heading', { name: 'Ваша работа: Каркас' })).toBeInTheDocument()
  expect(screen.getByText('36, 37')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Взять в работу' }))
  await waitForSlow(() => expect(screen.queryByRole('button', { name: 'Взять в работу' })).toBeNull())
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  expect(await screen.findByRole('button', { name: 'Ещё не готово' })).toBeInTheDocument()
  expect(sent).toEqual([{ status: 'IN_WORK' }, { status: 'DONE' }])
  await user.click(screen.getByRole('button', { name: /Все задания/ }))
  expect(await screen.findByText(/Заработано, ждёт выплаты: 1.200 сом/)).toBeInTheDocument()
  // Статистика: процент «в срок», у выбранного месяца — число и сумма
  const work = screen.getByRole('region', { name: 'Как идёт работа' })
  expect(work).toHaveTextContent('93% в срок за 90 дней: 14 из 15')
  expect(within(work).getByText(/^Декабрь: 14 ед. · 5.600 сом$/)).toBeInTheDocument()
  await user.click(within(work).getByRole('button', { name: /Ноябрь/ }))
  expect(within(work).getByText(/^Ноябрь: 28 ед./)).toBeInTheDocument()
})

test('Клиника отменила наряд — техник видит, что делать не нужно, и кнопок нет', async () => {
  cabinet({ technician: true })
  server.use(
    http.get('*/web/l/tasks', () => HttpResponse.json({ tasks: [task({ live: false })], earnedSom: 0, payouts: [], stats: stats() })),
    http.get('*/web/l/tasks/1', () => HttpResponse.json({ task: task({ live: false }) })),
  )
  const user = userEvent.setup()
  render(<LabOrderPage />)
  const row = await screen.findByRole('button', { name: /№ 12/ })
  expect(row).toHaveTextContent('Клиника отменила')
  await user.click(row)
  expect(await screen.findByText(/делать не нужно/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Готово' })).toBeNull()
})

test('Руководитель отдаёт работу: прошлая ставка и число зубов подставлены, сумма видна', async () => {
  cabinet({ team: true, clinics: [{ labId: 5, board: { clinicName: 'Клиника-А', labName: 'Лаб', orders: [
    { number: 12, work: 'Коронка 36', dueOn: '2099-02-10', received: false, rework: false, makers: 'Бакыт ✓' }] } }] })
  const base = { techs: [{ id: 7, name: 'Азамат' }, { id: 8, name: 'Бакыт' }], rates: [{ techId: 8, operation: 'Каркас', rateSom: 400 }, { techId: 7, operation: 'Каркас', rateSom: 350 }] }
  let body: unknown
  server.use(
    http.get('*/web/l/my/5/12', () => HttpResponse.json(order)),
    http.get('*/web/l/my/5/12/tasks', () => HttpResponse.json({ ...base, tasks: [] } satisfies Schemas['LabTeamViewsOrderTasks'])),
    http.post('*/web/l/my/5/12/tasks', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ...base, tasks: [task({ units: 2, rateSom: 400, amountSom: 800, techName: 'Бакыт' })] })
    }),
  )
  const user = userEvent.setup()
  render(<LabOrderPage />)
  const row = await screen.findByRole('button', { name: /№ 12/ })
  expect(row).toHaveTextContent('Бакыт ✓')
  await user.click(row)
  await user.click(await screen.findByRole('button', { name: /Отдать технику/ }))
  await user.type(screen.getByLabelText('Что сделать'), 'каркас')
  expect(screen.getByLabelText('Ставка за единицу, сом')).toHaveValue(350)
  await user.selectOptions(screen.getByLabelText('Техник'), 'Бакыт')
  expect(screen.getByLabelText('Ставка за единицу, сом')).toHaveValue(400)
  expect(screen.getByLabelText('Количество')).toHaveValue(2)
  expect(screen.getByText(/Технику: 800 сом/)).toBeInTheDocument()
  await user.click(screen.getByLabelText(/Срочно/))
  await user.click(screen.getByRole('button', { name: 'Отдать технику' }))
  const who = await screen.findByRole('region', { name: 'Кто делает' })
  await waitForSlow(() => expect(who).toHaveTextContent('2 × 400 сом = 800 сом'))
  expect(body).toEqual({ techId: 8, operation: 'каркас', units: 2, rateSom: 400, urgent: true })
})

test('Выплата: отправляем увиденную сумму; изменилась — ошибка словами и свежая сумма', async () => {
  cabinet({ team: true })
  let due = 1200
  let sent: unknown
  server.use(
    http.get('*/web/l/team', () => HttpResponse.json({ techs: [tech({ dueSom: due })] })),
    http.get('*/web/l/team/7', () => HttpResponse.json({ tech: tech({ dueSom: due }), tasks: [task({ status: 'DONE' })], payouts: [], stats: stats(), rates: [] } satisfies Schemas['LabTeamViewsTechPage'])),
    http.post('*/web/l/team/7/pay', async ({ request }) => {
      sent = await request.json()
      due = 1500
      return HttpResponse.json({ code: 'sum-changed', detail: 'Сумма изменилась — проверьте ещё раз' }, { status: 409 })
    }),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: 'Техники' }))
  const row = await screen.findByRole('button', { name: /Азамат/ })
  expect(row).toHaveTextContent('к выплате')
  await user.click(row)
  // Ещё не входил — приглашение в WhatsApp на его номер, без данных нарядов
  expect((await screen.findByRole('link', { name: 'Пригласить в WhatsApp' })).getAttribute('href')).toContain('996700000982')
  await user.click(screen.getByRole('button', { name: /^Выплатить/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Сумма изменилась')
  expect(sent).toEqual({ som: 1200 })
  const earned = screen.getByRole('region', { name: 'Начислено' })
  await waitForSlow(() => expect(within(earned).getByRole('heading')).toHaveTextContent(/1.500 сом/))
})

test('Техник добавил операцию: у него «Ждёт подтверждения», руководитель подтверждает со ставкой', async () => {
  cabinet({ technician: true })
  let tasks = [task({ urgent: true, dueOn: todayIn() })]
  let sent: unknown
  server.use(
    http.get('*/web/l/tasks', () => HttpResponse.json({ tasks, earnedSom: 0, payouts: [], stats: stats() })),
    http.get('*/web/l/tasks/1', () => HttpResponse.json({ task: tasks[0], order })),
    http.post('*/web/l/tasks/1/operation', async ({ request }) => {
      sent = await request.json()
      tasks = [...tasks, task({ id: 2, operation: 'Модель', units: 2, rateSom: undefined, amountSom: undefined, proposed: true, status: 'IN_WORK' })]
      return HttpResponse.json({ tasks, earnedSom: 0, payouts: [], stats: stats() })
    }),
  )
  const user = userEvent.setup()
  const view = render(<LabOrderPage />)
  const row = await screen.findByRole('button', { name: /№ 12/ })
  expect(row).toHaveTextContent('СрочноСегодня')
  await user.click(row)
  await user.click(await screen.findByRole('button', { name: /Добавить операцию/ }))
  await user.type(screen.getByLabelText('Что сделать'), 'Модель')
  await user.clear(screen.getByLabelText('Количество'))
  await user.type(screen.getByLabelText('Количество'), '2')
  await user.click(screen.getByRole('button', { name: 'Добавить' }))
  expect(await screen.findByRole('button', { name: /Модель/ })).toHaveTextContent('Ждёт подтверждения')
  expect(sent).toEqual({ operation: 'Модель', units: 2 })
  view.unmount()

  cabinet({ team: true })
  let patch: unknown
  server.use(
    http.get('*/web/l/team', () => HttpResponse.json({ techs: [tech({ proposed: 1 })] })),
    http.get('*/web/l/team/7', () => HttpResponse.json({ tech: tech({ proposed: 1 }), tasks: [tasks[1]!], payouts: [], stats: stats(), rates: [{ techId: 7, operation: 'модель', rateSom: 300 }] } satisfies Schemas['LabTeamViewsTechPage'])),
    http.patch('*/web/l/task/2', async ({ request }) => { patch = await request.json(); return new HttpResponse(null, { status: 204 }) }),
  )
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: 'Техники' }))
  await user.click(await screen.findByRole('button', { name: /ждёт подтверждения: 1/ }))
  await user.click(await screen.findByRole('button', { name: 'Подтвердить…' }))
  expect(screen.getByLabelText('Ставка за единицу, сом')).toHaveValue(300)
  await user.click(screen.getByRole('button', { name: 'Подтвердить' }))
  await waitForSlow(() => expect(patch).toMatchObject({ operation: 'Модель', units: 2, rateSom: 300 }))
})

test('Количество по умолчанию: из наряда, по зубам, на всю челюсть — одна', () => {
  expect(unitsOf({ teeth: '36, 37, 38', works: [] })).toBe(3)
  expect(unitsOf({ teeth: undefined, works: [] })).toBe(1)
  expect(unitsOf({ teeth: undefined, works: [{ work: 'Коронка', teeth: '11, 12' }, { work: 'Каппа', quantity: 2 }] })).toBe(4)
})
