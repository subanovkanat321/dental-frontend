import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { choose, fakeLab, labClient, labMenu, labOrder, labPrice, labReady, labStats, labTask, labTech, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/** Люди лаборатории (V583 бэкенда): администратор без денег, управляющий, курьер. Имена и номера вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const admin = { role: 'ADMIN', money: false } as const
/** Что присылает сервер тому, кто денег не видит. */
const veiled = { clients: [labClient({ url: undefined })], orders: [labOrder({ priceSom: undefined, status: 'DONE' })], prices: [labPrice('Коронка')] }

test('Администратор без денег: ни «Кассы», ни прайса, ни сайта; в заказе и клинике нет оплаты', async () => {
  fakeLab({ cabinet: admin, own: veiled, techs: [labTech()] })
  const { user } = openLab()
  await labReady()
  const names = labMenu().getAllByRole('link').map((a) => a.textContent)
  expect(names.join()).toMatch(/Сегодня.*Заказы.*Клиники.*О лаборатории.*Я/)
  expect(names.join()).not.toMatch(/Касса/)
  expect(screen.queryByText('Впишите свой прайс')).not.toBeInTheDocument()
  await user.click((await screen.findAllByRole('link', { name: /^№ 4/ }))[0]!)
  expect(await screen.findByRole('region', { name: 'Состояние' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Оплата' })).not.toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/сом/)
})

test('Адрес закрытого раздела открывает «Сегодня»', async () => {
  fakeLab({ cabinet: admin, own: veiled })
  openLab('#/money')
  await labReady()
  expect(labMenu().getByRole('link', { name: /^Сегодня/ })).toHaveAttribute('aria-current', 'page')
})

test('Администратор записывает заказ без цены: поля нет, сумму поставит сервер', async () => {
  fakeLab({ cabinet: admin, own: veiled })
  openLab('#/orders/new')
  expect(await screen.findByRole('spinbutton', { name: 'Количество' })).toBeInTheDocument()
  expect(screen.queryByText(/^Цена/)).not.toBeInTheDocument()
})

test('Руководитель добавляет администратора: номер обязателен, деньги — галочкой', async () => {
  fakeLab({ techs: [labTech()] })
  let sent: unknown
  server.use(http.post('*/web/l/team', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json(labTech({ id: 9, name: 'Нурия', role: 'ADMIN' }))
  }))
  const { user } = openLab('#/team')
  await user.click(await screen.findByRole('button', { name: 'Добавить человека' }))
  await user.type(screen.getByRole('textbox', { name: 'Имя' }), 'Нурия')
  expect(screen.queryByRole('checkbox', { name: /Видит деньги/ })).not.toBeInTheDocument()
  await choose(user, 'Кто это', 'Администратор')
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await user.type(screen.getByRole('textbox', { name: 'Телефон' }), '700000984')
  await user.click(screen.getByRole('checkbox', { name: /Видит деньги/ }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toEqual({ name: 'Нурия', phone: '+996700000984', role: 'ADMIN', seesMoney: true, salarySom: 0 }))
})

test('Управляющий не меняет другого управляющего, а роли даёт только техника и курьера', async () => {
  const boss = labTech({ id: 8, name: 'Эльвира', role: 'MANAGER' })
  fakeLab({ cabinet: { role: 'MANAGER', money: true }, techs: [boss] })
  server.use(http.get('*/web/l/team/8', () => HttpResponse.json({ tech: boss, tasks: [], payouts: [], stats: labStats(), rates: [], advanceSom: 0, shifts: [], salaryMonths: [] } satisfies Schemas['LabTeamViewsTechPage'])))
  const { user } = openLab('#/team')
  await user.click(await screen.findByRole('button', { name: 'Добавить человека' }))
  await user.click(screen.getByRole('combobox', { name: 'Кто это' }))
  expect(within(await screen.findByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Техник', 'Курьер'])
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('link', { name: /Эльвира/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Эльвира' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Начислено' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Убрать из списка' })).not.toBeInTheDocument()
})

test('Готовый заказ отправляют с курьером', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'DONE' })] }, techs: [labTech({ id: 5, name: 'Тимур', role: 'COURIER' })], team: { techs: [{ id: 5, name: 'Тимур', courier: true }] } })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders/9/tasks', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json({ tasks: [labTask({ kind: 'DELIVERY', techName: 'Тимур', operation: 'Отвезти работу' })], techs: [], rates: [], unstaged: [], works: [] } satisfies Schemas['LabTeamViewsOrderTasks'])
  }))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Отправить с курьером' }))
  expect(screen.queryByRole('button', { name: 'Отдать технику' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Отвезти работу' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(screen.getByRole('region', { name: 'Кто делает' })).getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(sent).toMatchObject({ techId: 5, operation: 'Отвезти работу', units: 1 }))
})

test('Курьер видит, куда ехать и кому звонить', async () => {
  const task = labTask({ kind: 'DELIVERY', operation: 'Отвезти работу', units: 1, rateSom: undefined, amountSom: undefined })
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { tasks: [task] } })
  server.use(http.get('*/web/l/tasks/1', () => HttpResponse.json({ task, stages: [], address: { address: 'ул. Пробная, 1', phone: '996700000973' } } satisfies Schemas['LabTeamViewsMyTask'])))
  openLab('#/mine/1')
  expect(await screen.findByText('ул. Пробная, 1')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Позвонить' })).toHaveAttribute('href', 'tel:+996700000973')
  expect(screen.getByRole('link', { name: 'На карте' })).toHaveAttribute('href', expect.stringContaining('2gis.kg/search/'))
  expect(screen.queryByText('ставка не указана')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Добавить операцию' })).not.toBeInTheDocument()
})

test('Оклад с авансом: сколько удержат и сколько на руки; сдельная — за вычетом аванса', async () => {
  const tech = labTech({ salarySom: 30000, dueSom: 7000 })
  const page: Schemas['LabTeamViewsTechPage'] = { tech, tasks: [], payouts: [{ paidAt: '2026-11-05T05:00:00Z', tasks: 0, som: 5000, id: 4, kind: 'ADVANCE', note: 'до пятницы', advanceSom: 0 }], stats: labStats(), rates: [], advanceSom: 5000, shifts: [], salaryMonths: ['2026-10', '2026-11'] }
  fakeLab({ techs: [tech] })
  let sent: unknown
  server.use(http.get('*/web/l/team/7', () => HttpResponse.json(page)), http.post('*/web/l/team/7/payouts', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json(page)
  }))
  const { user } = openLab('#/team/7')
  const due = within(await screen.findByRole('region', { name: 'Начислено' }))
  expect(due.getByRole('button', { name: /^Выплатить 2\s000 сом$/ })).toBeInTheDocument()
  // Прошлые выплаты свёрнуты: в заголовке — последняя
  const paid = screen.getByRole('button', { name: /^Выплаты/ })
  expect(paid).toHaveTextContent(/5\s000 сом · 5 ноября/)
  await user.click(paid)
  expect(screen.getByRole('region', { name: /^Выплаты/ })).toHaveTextContent(/5\s000 сом.*Аванс · до пятницы/)
  await user.click(due.getByRole('button', { name: 'Оклад, аванс, премия' }))
  // 11 ноября: оклад обычно платят за прошлый месяц
  expect(due.getByRole('combobox', { name: 'За какой месяц' })).toHaveTextContent('Октябрь')
  expect(due.getByText(/Удержим аванс 5\s000 сом, на руки — 25\s000 сом/)).toBeInTheDocument()
  await user.click(due.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toEqual({ kind: 'SALARY', som: 30000, month: '2026-10', advanceSom: 5000 }))
  expect(await due.findByRole('button', { name: 'Оклад, аванс, премия' })).toBeInTheDocument()
})
