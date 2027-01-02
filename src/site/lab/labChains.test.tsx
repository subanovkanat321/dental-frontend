import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { choose, fakeLab, labClient, labOrder, labPrice, labStage, labStep, labTask, labTech, openLab, plain, tishClinic, tishOrder, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/** Этапы работы (V566 бэкенда) на экранах: прайс, заказ, список заказов, очередь техника. Имена и номера вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

type OrderTasks = Schemas['LabTeamViewsOrderTasks']
const techs = [labTech({ id: 7, name: 'Азамат' }), labTech({ id: 8, name: 'Бакыт', phone: '996700000983' })]
const choices = [{ id: 7, name: 'Азамат', courier: false }, { id: 8, name: 'Бакыт', courier: false }]
const agree = async (user: ReturnType<typeof openLab>['user'], name: string) => user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }))
const who = () => within(screen.getByRole('region', { name: 'Кто делает' }))

test('Прайс → работа: готовая цепочка, ставка и техник, раздел; сохранили — в прайсе видно число этапов', async () => {
  const crown = labPrice('Коронка циркониевая', 9000, 5)
  const lab = fakeLab({ own: { prices: [crown, labPrice('Капа', 2500, 2, undefined, { per: 'WORK', section: 'Съёмные' })] }, techs })
  const { user } = openLab('#/prices')
  // Разделы — карточками; работа без раздела — в конце
  expect((await screen.findAllByRole('region')).map((r) => r.getAttribute('aria-label')).filter(Boolean)).toEqual(expect.arrayContaining(['Съёмные', 'Без раздела']))
  expect(screen.getByRole('link', { name: 'Капа: этапы и подробности' })).toHaveTextContent('Этапы · за работу')
  await user.click(screen.getByRole('link', { name: 'Коронка циркониевая: этапы и подробности' }))
  await user.click(await screen.findByRole('button', { name: /^Металлокерамика/ }))
  const stages = within(screen.getByRole('region', { name: /^Этапы/ }))
  expect(stages.getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)).toEqual(['Модель', 'Каркас', 'Примерка', 'Керамика', 'Глазурь'])
  await user.click(stages.getByRole('button', { name: /Каркас/ }))
  await user.type(stages.getByLabelText('Ставка технику, сом'), '400')
  await user.click(stages.getByRole('button', { name: 'Бакыт' }))
  expect(stages.getByRole('button', { name: /Каркас/ })).toHaveTextContent('Бакыт')
  await user.click(stages.getByRole('checkbox', { name: 'Делают одновременно с предыдущим этапом' }))
  expect(plain(stages.getByRole('status').textContent!)).toBe('За один зуб техникам — 400 сом · вам остаётся 8 600 сом, без материалов')
  // Раздел — из уже заведённых, одним нажатием
  await user.click(screen.getByRole('button', { name: 'Съёмные' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(lab.sent).toHaveLength(1))
  expect(lab.sent[0]).toEqual({ what: `PUT price ${crown.id}`, body: {
    name: 'Коронка циркониевая', priceSom: 9000, per: 'UNIT', days: 5, section: 'Съёмные', norms: [], stages: [
      { name: 'Модель', kind: 'WORK', per: 'UNIT', withPrev: false, techs: [] }, { name: 'Каркас', kind: 'WORK', rateSom: 400, per: 'UNIT', withPrev: true, techs: [{ techId: 8 }] },
      { name: 'Примерка', kind: 'FITTING', per: 'WORK', withPrev: false, techs: [] }, { name: 'Керамика', kind: 'WORK', per: 'UNIT', withPrev: false, techs: [] }, { name: 'Глазурь', kind: 'WORK', per: 'UNIT', withPrev: false, techs: [] },
    ] } })
  await user.click(await screen.findByRole('link', { name: 'Прайс', current: false }))
  expect(await screen.findByRole('link', { name: 'Коронка циркониевая: этапы и подробности' })).toHaveTextContent('5 этапов')
})

test('Ошибка этапа — у своего этапа, он раскрыт; работу можно удалить из прайса', async () => {
  const crown = labPrice('Коронка', 9000, 5, undefined, { stages: [labStage('Каркас'), labStage('Керамика')] })
  const lab = fakeLab({ own: { prices: [crown] }, techs })
  server.use(http.put('*/web/l/prices/:id', () => HttpResponse.json({ status: 422, errors: [{ field: 'stages[1].name', message: 'Назовите этап' }] }, { status: 422 })))
  const { user } = openLab(`#/prices/${crown.id}`)
  await user.click(await screen.findByRole('button', { name: /Керамика/ }))
  await user.clear(screen.getByLabelText('Название этапа'))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  const error = await screen.findByRole('alert')
  expect(error).toHaveTextContent('Назовите этап')
  expect(within(error.closest('li')!).getByLabelText('Название этапа')).toBeInvalid()
  await user.click(screen.getByRole('button', { name: 'Удалить работу из прайса' }))
  await agree(user, 'Удалить')
  expect(await screen.findByRole('button', { name: 'Взять готовый список работ' })).toBeInTheDocument()
  expect(lab.sent).toEqual([{ what: `DELETE price ${crown.id}`, body: null }])
})

test('Заказ: путь работы — кто делает сейчас и кто ждёт; «Готово» открывает следующий этап, закрытые заранее — с вопросом', async () => {
  const start = [labStep(0, 'Каркас', { techName: 'Бакыт', techId: 8, status: 'DONE', startedAt: '2026-11-10T05:00:00Z', spentMin: 80 }), labStep(1, 'Керамика', { techName: 'Азамат', techId: 7 }), labStep(2, 'Глазурь', { waiting: true, waitsFor: 'Керамика', techId: undefined, techName: undefined })]
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK', steps: { done: 1, total: 3, now: [{ name: 'Керамика', tech: 'Азамат', working: false }] } })] }, techs, team: { tasks: start, techs: choices } })
  const sent: unknown[] = []
  server.use(
    http.post('*/web/l/task/101/status', async ({ request }) => {
      sent.push(await request.json())
      lab.team = { ...lab.team, tasks: [start[0]!, { ...start[1]!, status: 'DONE' }, { ...start[2]!, waiting: false, waitsFor: undefined }] }
      return new HttpResponse(null, { status: 204 })
    }),
    http.patch('*/web/l/own/orders/9/status', async ({ request }) => {
      const { status } = await request.json() as { status: 'DONE' }
      lab.own = { ...lab.own, orders: [{ ...lab.own.orders[0]!, status }] }
      return HttpResponse.json(lab.own.orders[0])
    }),
    http.post('*/web/l/own/orders/9/tasks/finish', () => { sent.push('finish'); return HttpResponse.json(lab.team) }),
  )
  const { user } = openLab('#/orders')
  const row = await workRow(4)
  expect(row).toHaveTextContent('Керамика — Азамат')
  expect(row.closest('li')).toHaveTextContent('1 из 3')
  await user.click(row)
  const who = within(await screen.findByRole('region', { name: 'Кто делает' }))
  const items = () => who.getAllByRole('listitem').map((li) => plain(li.textContent!))
  expect(items()[0]).toContain('Бакыт · 500 сом · заняло 1 ч 20 мин')
  expect(items()[2]).toContain('свободная работа')
  // Кнопка — только у того, что делают сейчас
  await user.click(who.getByRole('button', { name: 'Готово' }))
  await waitForSlow(() => expect(sent).toEqual([{ status: 'DONE' }]))
  await waitFor(() => expect(within(who.getAllByRole('listitem')[2]!).getByRole('button', { name: 'Готово' })).toBeInTheDocument())
  // Заказ закрыли, а глазурь не отмечена — спросили про этапы
  await user.click(within(screen.getByRole('group', { name: 'Состояние' })).getByRole('button', { name: /Готово$/ }))
  await agree(user, 'Отметить готовыми')
  await waitForSlow(() => expect(sent).toEqual([{ status: 'DONE' }, 'finish']))
})

test('Путь работы: начатый этап — «в работе 40 мин» строкой, без второй плашки; не начатый — плашка «Новое»', async () => {
  const going = labStep(0, 'Каркас', { techName: 'Бакыт', techId: 8, status: 'IN_WORK', startedAt: '2026-11-11T05:20:00Z', spentMin: 40, running: true })
  const fresh = labStep(1, 'Покраска', { techName: 'Азамат', techId: 7, line: 1 })
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK', steps: { done: 0, total: 2, now: [{ name: 'Каркас', tech: 'Бакыт', working: true }] } })] }, techs, team: { tasks: [going, fresh], techs: choices } })
  openLab('#/orders/own/9')
  const who = within(await screen.findByRole('region', { name: 'Кто делает' }))
  const [first, second] = who.getAllByRole('listitem')
  // Всё строкой через «·»: кто, сколько, сколько уже в работе
  expect(plain(first!.textContent!)).toContain('Бакыт · 500 сом · в работе 40 мин')
  expect(within(first!).queryByText('В работе')).toBeNull()
  expect(within(second!).getByText('Новое')).toBeInTheDocument()
})

test('«Техники всё сдали — отметьте статус»: пока клинике не сказали «Готово»; сказали — подсказки нет', async () => {
  const done = [labStep(0, 'Каркас', { techName: 'Бакыт', techId: 8, status: 'DONE' }), labStep(1, 'Керамика', { techName: 'Азамат', techId: 7, status: 'DONE' })]
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK', steps: { done: 2, total: 2, now: [], ready: 'DONE' } })] }, techs, team: { tasks: done, techs: choices } })
  const first = openLab('#/orders/own/9')
  expect(await screen.findByText(/^Техники всё сдали/)).toBeInTheDocument()
  first.view.unmount()
  lab.own = { ...lab.own, orders: [{ ...lab.own.orders[0]!, status: 'DONE' }] }
  openLab('#/orders/own/9')
  await screen.findByRole('region', { name: 'Кто делает' })
  await waitFor(() => expect(who().getAllByRole('listitem')).toHaveLength(2))
  expect(screen.queryByText(/^Техники всё сдали/)).toBeNull()
})

test('Примерка прошла: в строке списка — короткое «Примерили» (в 130 пикселей длинное не входит), полное — в подсказке', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'FITTING_READY', steps: { done: 1, total: 3, now: [{ name: 'Примерка', working: false }], ready: 'FITTING' } })] }, techs })
  openLab('#/orders')
  const button = await screen.findByRole('button', { name: '№ 4: Примерка прошла' })
  expect(button).toHaveTextContent(/^Примерили$/)
  expect(button).toHaveAttribute('title', 'Примерка прошла')
})

test('Наряд без этапов: разложить по работе прайса, подходящая уже выбрана', async () => {
  const works = [{ id: 31, name: 'Коронка металлокерамическая', courier: false }, { id: 32, name: 'Коронка циркониевая', courier: false }]
  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, status: 'ACCEPTED' }])] }, techs, team: { techs: choices, works, unstaged: [{ line: 0, work: 'Коронка циркониевая 36, 37', priceId: 32 }] } })
  let body: unknown
  server.use(
    http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder({ status: 'ACCEPTED' }))),
    http.post('*/web/l/my/5/12/stages', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ tasks: [labStep(0, 'Моделирование', { techId: undefined, techName: undefined })], techs: choices, rates: [], works, unstaged: [] } satisfies OrderTasks)
    }),
  )
  const { user } = openLab('#/orders/tish/5/12')
  const who = within(await screen.findByRole('region', { name: 'Кто делает' }))
  await user.click(who.getByRole('button', { name: 'Разложить по этапам' }))
  expect(who.getByRole('combobox', { name: /по каким этапам/ })).toHaveTextContent('Коронка циркониевая')
  await user.click(who.getByRole('button', { name: 'Разложить по этапам' }))
  expect(await who.findByText('Моделирование')).toBeInTheDocument()
  expect(body).toEqual({ line: 0, priceId: 32 })
})

test('Техник: берёт свободную работу, начинает, ставит на паузу и сдаёт; что придёт позже — отдельно', async () => {
  const free = labStep(1, 'Керамика', { techId: undefined, techName: undefined })
  const later = labTask({ id: 9, number: 15, step: 3, operation: 'Глазурь', waiting: true, waitsFor: 'Керамика' })
  const lab = fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат', tasks: [later], free: [free] } })
  let task = { ...free, techId: 7, techName: 'Азамат' }
  const sent: string[] = []
  const stages: Schemas['LabStepViewsMate'][] = [{ name: 'Каркас', tech: 'Бакыт', status: 'DONE', mine: false, open: false, current: false },
    { name: 'Керамика', tech: 'Азамат', status: 'NEW', mine: true, open: true, current: true }, { name: 'Глазурь', tech: 'Азамат', status: 'NEW', mine: true, open: false, current: false }]
  const answer = () => HttpResponse.json({ task, order: tishOrder(), stages } satisfies Schemas['LabTeamViewsMyTask'])
  server.use(
    http.post('*/web/l/tasks/101/take', () => { sent.push('take'); lab.mine = { ...lab.mine!, free: [], tasks: [task, later] }; return answer() }),
    http.get('*/web/l/tasks/101', answer),
    http.post('*/web/l/tasks/101/status', async ({ request }) => {
      const { status } = await request.json() as { status: 'IN_WORK' | 'PAUSED' | 'DONE' }
      sent.push(status)
      task = { ...task, status: status === 'DONE' ? 'DONE' : 'IN_WORK', startedAt: '2026-11-11T05:00:00Z', running: status === 'IN_WORK', spentMin: 40 }
      return answer()
    }),
  )
  const { user } = openLab()
  expect(within(await screen.findByRole('region', { name: /^Скоро у вас/ })).getByRole('link')).toHaveTextContent('после: Керамика')
  await user.click(screen.getByRole('button', { name: '№ 12: Взять себе' }))
  await waitForSlow(() => expect(screen.queryByRole('region', { name: /^Свободные работы/ })).toBeNull())
  await user.click(within(await screen.findByRole('region', { name: /^Новое/ })).getByRole('link'))
  // Путь работы: кто делал до него и что будет дальше
  const path = within(await screen.findByRole('region', { name: 'Этапы работы' }))
  expect(path.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['КаркасБакыт', '2Керамикавы', '3Глазурьвы'])
  expect(path.getAllByRole('listitem').map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null])
  await user.click(screen.getByRole('button', { name: 'Начать' }))
  await user.click(await screen.findByRole('button', { name: 'Пауза' }))
  expect(await screen.findByText('пауза · 40 мин')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Продолжить' }))
  expect(await screen.findByText(/в работе 40 мин/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  // Сдал — обратно в список, к следующему
  expect(await screen.findByRole('heading', { level: 1, name: 'Мои задания' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Керамика — готово')
  expect(sent).toEqual(['take', 'IN_WORK', 'PAUSED', 'IN_WORK', 'DONE'])
})

test('«Сегодня»: этапы дошли до примерки — «Сообщите клинике»; новый заказ — видно, по каким этапам пойдёт', async () => {
  const crown = labPrice('Коронка', 6000, 5, undefined, { stages: [labStage('Каркас'), labStage('Примерка', { kind: 'FITTING' }), labStage('Керамика')] })
  fakeLab({ own: { clients: [labClient()], prices: [crown], orders: [labOrder({ status: 'IN_WORK', dueOn: '2026-11-11', steps: { done: 1, total: 3, now: [{ name: 'Примерка', working: false }], ready: 'FITTING' } })] }, techs })
  const { user } = openLab()
  const tell = within(await screen.findByRole('region', { name: /^Сообщите клинике/ }))
  expect(tell.getByRole('link', { name: /Готово к примерке — написать$/ })).toBeInTheDocument()
  // Тот же заказ второй раз — в «Срочном» — не повторяется
  expect(screen.getAllByRole('link', { name: /^№ 4(?![\d:])/ })).toHaveLength(1)
  await user.click(screen.getAllByRole('link', { name: /Новый заказ/ })[0]!)
  await screen.findByRole('combobox', { name: 'Что сделать' })
  await choose(user, 'Что сделать', /^Коронка/)
  expect(screen.getByText('Пойдёт по этапам: Каркас → Примерка → Керамика')).toBeInTheDocument()
})
