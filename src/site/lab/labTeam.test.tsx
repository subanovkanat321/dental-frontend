import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { addDays, todayIn } from '../../lib/time'
import { choose, fakeLab, labClient, labMenu, labOrder, labReady, labStats, labTask, labTech, openLab, plain, tishClinic, tishOrder, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'
import { unitsOf } from './labUnits'

/** Техники лаборатории (V554 бэкенда): что видит техник и что — руководитель. Имена и номера вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

type Task = Schemas['LabTeamViewsTask']
const technician = { technician: true, team: false }
const nobody = { labName: undefined }

/** Страница техника у руководителя. */
const techPage = (over: Partial<Schemas['LabTeamViewsTechPage']> = {}): Schemas['LabTeamViewsTechPage'] => ({ tech: labTech(), tasks: [], payouts: [], stats: labStats(), rates: [], advanceSom: 0, shifts: [], salaryMonths: [], ...over })

test('Техник: сразу «Мои задания», начал прямо в списке, сдал — и снова список; за что начислено — в «Заработке»', async () => {
  const lab = fakeLab({ cabinet: technician, own: nobody, mine: { name: 'Азамат', tasks: [labTask()] } })
  let task = labTask()
  const sent: unknown[] = []
  server.use(
    http.get('*/web/l/tasks/1', () => HttpResponse.json({ task, order: tishOrder(), stages: [] } satisfies Schemas['LabTeamViewsMyTask'])),
    http.post('*/web/l/tasks/1/status', async ({ request }) => {
      expect(request.headers.get('X-Dental-Web')).toBe('1')
      const body = await request.json() as { status: Task['status'] }
      sent.push(body)
      task = labTask({ status: body.status, ...(body.status === 'IN_WORK' && { startedAt: '2026-11-11T05:35:00Z', running: true, spentMin: 25 }) })
      lab.mine = { ...lab.mine!, tasks: [task], earnedSom: body.status === 'DONE' ? 1200 : 0, stats: labStats(body.status === 'DONE' ? 14 : 0) }
      return HttpResponse.json({ task, order: tishOrder(), stages: [] })
    }),
  )
  const { user } = openLab()
  await user.click(await screen.findByRole('button', { name: '№ 12: Начать' }))
  const started = within(await screen.findByRole('region', { name: /^В работе/ })).getByRole('link', { name: /Каркас.*Коронка 36.*№ 12 · Клиника-А.*1\s200 сом/ })
  // Сумма и время — через точку, а не слитно «1 200 сом в работе…»
  expect(plain(started.textContent!)).toContain('1 200 сом · в работе 25 мин')
  await user.click(started)
  expect(await screen.findByRole('heading', { level: 1, name: 'Каркас' })).toBeInTheDocument()
  expect(screen.getByText('№ 12 · Клиника-А')).toBeInTheDocument()
  const yours = within(await screen.findByRole('region', { name: 'Ваша работа' }))
  expect(yours.getByText(/^1\s200 сом$/).parentElement).toHaveTextContent('3 × 400 сом')
  expect(yours.getByText(/10\sфев$/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Работа: Коронка' })).toHaveTextContent('Зубы (FDI): 36, 37')
  // Сдал — сразу к следующему; промахнулся — «Вернуть»
  await user.click(yours.getByRole('button', { name: 'Готово' }))
  expect(await screen.findByText('Заданий сейчас нет. Новое появится здесь.')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Каркас — готово')
  await user.click(screen.getByRole('button', { name: 'Вернуть' }))
  await user.click(await screen.findByRole('button', { name: '№ 12: Готово' }))
  expect(await screen.findByText('Заданий сейчас нет. Новое появится здесь.')).toBeInTheDocument()
  expect(sent).toEqual([{ status: 'IN_WORK' }, { status: 'DONE' }, { status: 'IN_WORK' }, { status: 'DONE' }])
  await user.click(screen.getByRole('link', { name: /К выплате1\s200 сом/ }))
  expect(await screen.findByRole('region', { name: /^Готово, не оплачено/ })).toHaveTextContent(/№ 12 · Клиника-А.*1\s200 сом/)
  // Процент «в срок», у выбранного месяца — число и сумма
  const work = within(await screen.findByRole('region', { name: 'Как идёт работа' }))
  expect(work.getByText('93%').parentElement).toHaveTextContent('93% в срок за 90 дней: 14 из 15')
  expect(work.getByText(/^Декабрь: 14 ед. · 5\s600 сом$/)).toBeInTheDocument()
  await user.click(work.getByRole('button', { name: /Ноябрь/ }))
  expect(work.getByText(/^Ноябрь: 28 ед./)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'К выплате' })).toHaveTextContent(/1\s200 сом/)
})

test('Срочное и просроченное — первыми; отменённый клиникой наряд — делать не нужно, и кнопок нет', async () => {
  const tasks = [labTask({ number: 11, dueOn: addDays(todayIn(), 9) }), labTask({ id: 2, number: 12, dueOn: addDays(todayIn(), -1) }), labTask({ id: 3, number: 13, urgent: true }), labTask({ id: 4, number: 14, live: false, status: 'IN_WORK' })]
  fakeLab({ cabinet: technician, own: nobody, mine: { tasks } })
  server.use(http.get('*/web/l/tasks/4', () => HttpResponse.json({ task: tasks[3]!, stages: [] } satisfies Schemas['LabTeamViewsMyTask'])))
  const { user } = openLab()
  const fresh = within(await screen.findByRole('region', { name: /^Новое/ }))
  expect(fresh.getAllByRole('link').map((a) => /№ \d+/.exec(a.textContent!)![0])).toEqual(['№ 13', '№ 12', '№ 11'])
  expect(fresh.getAllByRole('link')[1]).toHaveTextContent('Просрочено')
  const off = within(screen.getByRole('region', { name: /^В работе/ })).getByRole('link')
  expect(off).toHaveTextContent('Клиника отменила')
  await user.click(off)
  expect(await screen.findByRole('status')).toHaveTextContent('делать не нужно')
  expect(screen.queryByRole('button', { name: 'Готово' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Добавить операцию' })).toBeNull()
})

test('Руководитель отдаёт работу: прошлая ставка и число зубов подставлены, сумма видна', async () => {
  const techs = [{ id: 7, name: 'Азамат', courier: false }, { id: 8, name: 'Бакыт', courier: false }]
  const rates = [{ techId: 8, operation: 'Каркас', rateSom: 400 }, { techId: 7, operation: 'Каркас', rateSom: 350 }]
  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, dueOn: '2099-02-10', status: 'ACCEPTED', makers: 'Бакыт ✓' }])] }, team: { techs, rates } })
  let body: unknown
  server.use(
    http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder())),
    http.post('*/web/l/my/5/12/tasks', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ techs, rates, unstaged: [], works: [], tasks: [labTask({ units: 2, rateSom: 400, amountSom: 800, techName: 'Бакыт' })] } satisfies Schemas['LabTeamViewsOrderTasks'])
    }),
  )
  const { user } = openLab('#/orders')
  const row = await workRow(12)
  expect(row).toHaveTextContent('Бакыт ✓')
  await user.click(row)
  const who = within(await screen.findByRole('region', { name: 'Кто делает' }))
  await user.click(who.getByRole('button', { name: 'Отдать технику' }))
  await user.type(who.getByLabelText('Что сделать'), 'каркас')
  expect(who.getByLabelText('Ставка за единицу, сом')).toHaveValue('350')
  await choose(user, 'Техник', 'Бакыт')
  expect(who.getByLabelText('Ставка за единицу, сом')).toHaveValue('400')
  expect(who.getByLabelText('Количество')).toHaveValue(2)
  expect(who.getByText('Технику: 800 сом')).toBeInTheDocument()
  await user.click(who.getByLabelText(/Срочно/))
  await user.click(who.getByRole('button', { name: 'Отдать технику' }))
  expect(await who.findByText(/2 × 400 = 800 сом/)).toBeInTheDocument()
  expect(body).toEqual({ techId: 8, operation: 'каркас', units: 2, rateSom: 400, urgent: true })
})

test('Техников ещё нет: из заказа — в «Персонал», завели — открыта карточка с приглашением', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  let sent: unknown
  server.use(
    http.post('*/web/l/team', async ({ request }) => {
      sent = await request.json()
      lab.techs = [labTech({ open: 0 })]
      return HttpResponse.json(lab.techs[0])
    }),
    http.get('*/web/l/team/7', () => HttpResponse.json(techPage({ tech: lab.techs[0]! }))),
  )
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Добавить человека' }))
  expect(await screen.findByText('Техников пока нет')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Добавить человека' }))
  await user.type(screen.getByLabelText('Имя'), 'Азамат')
  await user.type(screen.getByLabelText('Телефон'), '0700 000 982')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Азамат' })).toBeInTheDocument()
  expect(sent).toEqual({ name: 'Азамат', phone: '0700000982', role: 'TECHNICIAN', seesMoney: false, salarySom: 0 })
  // Ещё не входил — приглашение в WhatsApp на его номер, без данных нарядов
  const invite = decodeURIComponent((await screen.findByRole('link', { name: 'Пригласить в WhatsApp' })).getAttribute('href')!)
  expect(invite).toContain('996700000982')
  expect(invite).toContain('Войдите по этому номеру')
  // С http(s) — иначе в переписке это просто текст, а не ссылка
  expect(invite).toContain(`Ваши задания — на ${window.location.origin}/l.`)
  expect(screen.getByText('Сейчас без работы')).toBeInTheDocument()
})

test('Выплата: отправляем увиденную сумму; изменилась — ошибка словами и свежая сумма', async () => {
  const lab = fakeLab({ techs: [labTech({ dueSom: 1200, done: 10, inTime: 9 })] })
  let sent: unknown
  server.use(
    http.get('*/web/l/team/7', () => HttpResponse.json(techPage({ tech: lab.techs[0]!, tasks: [labTask({ status: 'DONE' })] }))),
    http.post('*/web/l/team/7/pay', async ({ request }) => {
      sent = await request.json()
      lab.techs = [labTech({ dueSom: 1500 })]
      return HttpResponse.json({ code: 'sum-changed', detail: 'Сумма изменилась — проверьте ещё раз' }, { status: 409 })
    }),
  )
  const { user } = openLab('#/team')
  const row = await screen.findByRole('link', { name: /Азамат/ })
  // Доля — про сданное: рядом с «просрочено: 1» голое «90% в срок» читалось как противоречие
  expect(row).toHaveTextContent(/сдано в срок: 90%1\s200 сомк выплате$/)
  await user.click(row)
  await user.click(await screen.findByRole('button', { name: /^Выплатить 1\s200 сом$/ }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Выплатить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Сумма изменилась')
  expect(sent).toEqual({ som: 1200, advanceSom: 0 })
  expect(await screen.findByRole('button', { name: /^Выплатить 1\s500 сом$/ })).toBeInTheDocument()
})

test('Техник добавил операцию: у него «Ждёт подтверждения», руководитель подтверждает со ставкой — даже когда срок прошёл', async () => {
  const late = addDays(todayIn(), -3)
  const added = labTask({ id: 2, operation: 'Модель', units: 2, rateSom: undefined, amountSom: undefined, proposed: true, status: 'IN_WORK', dueOn: late })
  const lab = fakeLab({ cabinet: technician, own: nobody, mine: { tasks: [labTask({ urgent: true, dueOn: todayIn() })] } })
  let sent: unknown
  server.use(
    http.get('*/web/l/tasks/1', () => HttpResponse.json({ task: lab.mine!.tasks[0]!, order: tishOrder(), stages: [] } satisfies Schemas['LabTeamViewsMyTask'])),
    http.post('*/web/l/tasks/1/operation', async ({ request }) => {
      sent = await request.json()
      lab.mine = { ...lab.mine!, tasks: [...lab.mine!.tasks, added] }
      return HttpResponse.json(lab.mine)
    }),
  )
  const first = openLab()
  const row = await screen.findByRole('link', { name: /№ 12/ })
  expect(row).toHaveTextContent('КаркасСегодня')
  expect(within(row).getByText('Срочно')).toBeInTheDocument()
  await first.user.click(row)
  await first.user.click(await screen.findByRole('button', { name: 'Добавить операцию' }))
  await first.user.type(screen.getByLabelText('Что сделать'), 'Модель')
  await first.user.clear(screen.getByLabelText('Количество'))
  await first.user.type(screen.getByLabelText('Количество'), '2')
  await first.user.click(screen.getByRole('button', { name: 'Добавить' }))
  expect(await screen.findByRole('link', { name: /Модель/ })).toHaveTextContent('Ждёт подтверждения')
  expect(sent).toEqual({ operation: 'Модель', units: 2 })
  first.view.unmount()

  fakeLab({ techs: [labTech({ proposed: 1 })] })
  let patch: unknown
  server.use(
    http.get('*/web/l/team/7', () => HttpResponse.json(techPage({ tech: labTech({ proposed: 1 }), tasks: [added], rates: [{ techId: 7, operation: 'модель', rateSom: 300 }] }))),
    http.patch('*/web/l/task/2', async ({ request }) => { patch = await request.json(); return new HttpResponse(null, { status: 204 }) }),
  )
  const { user } = openLab()
  // Число у «О лаборатории» в меню — сколько операций ждёт решения; оттуда — сразу «Персонал»
  await labReady()
  await user.click(labMenu().getByRole('link', { name: 'О лаборатории 1' }))
  await user.click(await screen.findByRole('link', { name: /ждёт подтверждения: 1/ }))
  await user.click(await screen.findByRole('button', { name: 'Подтвердить…' }))
  expect(screen.getByLabelText('Ставка за единицу, сом')).toHaveValue('300')
  expect(screen.getByLabelText('Срок')).toBeValid()
  await user.click(screen.getByRole('button', { name: 'Подтвердить' }))
  await waitForSlow(() => expect(patch).toEqual({ techId: 7, operation: 'Модель', units: 2, rateSom: 300, urgent: false }))
})

test('Количество по умолчанию: из наряда, по зубам, на всю челюсть — одна', () => {
  expect(unitsOf({ teeth: '36, 37, 38', works: [] })).toBe(3)
  expect(unitsOf({ teeth: undefined, works: [] })).toBe(1)
  expect(unitsOf({ teeth: undefined, works: [{ work: 'Коронка', teeth: '11, 12' }, { work: 'Каппа', quantity: 2 }] })).toBe(4)
})
