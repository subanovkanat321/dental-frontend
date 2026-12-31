import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { fakeLab, labClient, labOrder, labReady, labStats, labTask, labTech, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'

/** Экраны лаборатории одной лентой (владелец, 2026-12-31): длинное и редкое свёрнуто, на виду — то, что нужно каждый день. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const numbers = (box: Pick<typeof screen, 'queryAllByRole'>) => box.queryAllByRole('listitem').map((li) => /№ (\d+)/.exec(li.textContent ?? '')?.[1])

test('Страница клиники: все её врачи кнопками; нажали — только его заказы, ещё раз — снова все', async () => {
  const doctors = ['Пробный Азамат', 'Образцова Жылдыз', 'Вымышленный Тимур']
  fakeLab({ own: { clients: [labClient({ doctors })], orders: [labOrder({ doctor: doctors[0] }), labOrder({ id: 10, number: 5, doctor: doctors[1] }), labOrder({ id: 11, number: 6 })] } })
  const { user } = openLab('#/clinics/own/3')
  const chips = within(await screen.findByRole('group', { name: 'Врачи клиники' }))
  expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual(['Все врачи3', 'Пробный Азамат1', 'Образцова Жылдыз1', 'Вымышленный Тимур0'])
  const main = within(screen.getByRole('main'))
  expect(numbers(main)).toEqual(['4', '5', '6'])
  await user.click(chips.getByRole('button', { name: /^Образцова/ }))
  expect(numbers(main)).toEqual(['5'])
  await user.click(chips.getByRole('button', { name: /^Вымышленный/ }))
  expect(numbers(main)).toEqual([])
  expect(main.getByText('У этого врача заказов пока нет.')).toBeInTheDocument()
  await user.click(chips.getByRole('button', { name: /^Вымышленный/ }))
  expect(numbers(main)).toEqual(['4', '5', '6'])
})

test('«Сегодня»: работы много — долги и загрузка свёрнуты, главное видно в заголовке; раскрыли — запомнилось', async () => {
  const orders = Array.from({ length: 7 }, (_, i) => labOrder({ id: 20 + i, number: 20 + i, dueOn: '2026-11-11', status: 'IN_WORK' }))
  fakeLab({ own: { clients: [labClient({ dueSom: 6000 })], orders: [...orders, labOrder({ status: 'DONE' })], money: { dueSom: 6000, monthSom: 0, workingSom: 0 } }, techs: [labTech({ open: 2, overdue: 1 }), labTech({ id: 8, name: 'Бакыт', open: 0 })] })
  const { user, view } = openLab()
  await labReady()
  const debts = await screen.findByRole('button', { name: /^Вам должны 6\s000 сом/ })
  expect(debts).toHaveAttribute('aria-expanded', 'false')
  expect(debts).toHaveTextContent('Улыбка')
  expect(screen.getByRole('button', { name: /^Загрузка техников/ })).toHaveTextContent(/Азамат 1/)
  await user.click(debts)
  expect(within(screen.getByRole('region', { name: /^Вам должны/ })).getByRole('link', { name: 'Напомнить' })).toBeInTheDocument()
  view.unmount()
  openLab()
  expect(await screen.findByRole('button', { name: /^Вам должны/ })).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('button', { name: /^Загрузка техников/ })).toHaveAttribute('aria-expanded', 'false')
})

test('Страница техника: «Готово» — в строке, остальное под «⋯»; длинный список — первые шесть и «Показать ещё»', async () => {
  const tasks = Array.from({ length: 8 }, (_, i) => labTask({ id: 31 + i, number: 31 + i }))
  const done = Array.from({ length: 3 }, (_, i) => labTask({ id: 51 + i, number: 51 + i, status: 'DONE' }))
  fakeLab({ techs: [labTech({ open: 8, dueSom: 3600 })] })
  server.use(http.get('*/web/l/team/7', () => HttpResponse.json({ tech: labTech({ open: 8, dueSom: 3600 }), tasks: [...tasks, ...done], payouts: [], stats: labStats(), rates: [], advanceSom: 0, shifts: [], salaryMonths: [] } satisfies Schemas['LabTeamViewsTechPage'])))
  const { user } = openLab('#/team/7')
  const now = within(await screen.findByRole('region', { name: /^В работе/ }))
  expect(numbers(now)).toEqual(['31', '32', '33', '34', '35', '36'])
  expect(now.getAllByRole('button', { name: /Готово$/ })).toHaveLength(6)
  expect(now.queryByRole('button', { name: 'Изменить' })).toBeNull()
  await user.click(now.getAllByRole('button', { name: /: подробности$/ })[0]!)
  expect(now.getByRole('button', { name: 'Изменить' })).toBeInTheDocument()
  await user.click(now.getByRole('button', { name: 'Показать ещё 2' }))
  expect(numbers(now)).toHaveLength(8)
  // Сданное и не оплаченное — свёрнуто, сумма в заголовке
  const unpaid = screen.getByRole('button', { name: /^Готово, не оплачено/ })
  expect(unpaid).toHaveTextContent(/3.*3\s600 сом/)
  expect(unpaid).toHaveAttribute('aria-expanded', 'false')
})
