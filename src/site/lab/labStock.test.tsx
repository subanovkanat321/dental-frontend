import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { choose, fakeLab, labClient, labMenu, labOrder, labReady, labTech, menuItem, openLab, tishClinic, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { moved, preset } from './labReportTexts'

/** Склад (V585), отчёты, «Я на работе» (V586) и табло лаборатории. «Сейчас» — 11 ноября 2026, полдень по Бишкеку. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const plain = (e: Element) => e.textContent!.replace(/\s/g, ' ')
const region = (name: string) => screen.findByRole('region', { name: new RegExp(`^${name}`) })
type Stock = Schemas['LabStockViewsStock']

const screw = { id: 1, name: 'Винт M1.6', unit: 'шт', qty: 3, minQty: 4, buySom: 150, sellSom: 300 }
const abutment = { id: 2, name: 'Абатмент', unit: 'шт', qty: 5, sellSom: 4000 }

function stockServer(stock: Stock, sent: { what: string; body: unknown }[]) {
  const save = async (request: Request) => {
    const text = await request.text()
    sent.push({ what: `${request.method} ${new URL(request.url).pathname}`, body: text ? JSON.parse(text) : null })
  }
  const same = async ({ request }: { request: Request }) => { await save(request); return HttpResponse.json(stock) }
  server.use(
    http.get('*/web/l/stock', () => HttpResponse.json(stock)), http.post('*/web/l/stock', same), http.patch('*/web/l/stock/:id', same),
    http.post('*/web/l/stock/:id/moves', same), http.delete('*/web/l/stock/moves/:id', same),
  )
  return save
}

test('Склад: заканчивается — сверху; пришло — с суммой; отмена предупреждает о расходе; продажу отменяют в заказе', async () => {
  fakeLab({ own: { stockLow: 1 } })
  const sent: { what: string; body: unknown }[] = []
  stockServer({ items: [abutment, screw], moves: [
    { id: 9, itemId: 2, itemName: 'Абатмент', unit: 'шт', kind: 'SALE', qty: -1, som: 4000, at: '2026-11-10T05:00:00Z', orderId: 77, clientName: 'Улыбка' },
    { id: 8, itemId: 1, itemName: 'Винт M1.6', unit: 'шт', kind: 'IN', qty: 10, som: 1500, at: '2026-11-09T05:00:00Z' },
  ] }, sent)
  const { user } = openLab('#/stock')
  const items = await region('Позиции')
  expect(menuItem('Склад')).toHaveAttribute('aria-current', 'page')
  const rows = within(items).getAllByRole('button')
  expect(plain(rows[0]!)).toBe('Винт M1.6цена 300 сомзаканчивается3 шт')
  await user.click(rows[0]!)
  await user.click(within(items).getByRole('button', { name: 'Пришло' }))
  await user.type(within(items).getByRole('textbox', { name: 'Сколько, шт' }), '10')
  await user.type(within(items).getByRole('textbox', { name: /^Отдали за всё/ }), '1500')
  await user.click(within(items).getByRole('button', { name: 'Пришло' }))
  await waitFor(() => expect(sent).toEqual([{ what: 'POST /web/l/stock/1/moves', body: { kind: 'IN', qty: 10, som: 1500 } }]))
  const moves = await region('Что было')
  expect(within(moves).getByRole('link', { name: /Абатмент/ })).toHaveAttribute('href', '#/orders/own/77')
  await user.click(within(moves).getByRole('button', { name: 'Отменить: Винт M1.6' }))
  expect(plain(await screen.findByRole('alertdialog'))).toContain('Расход 1 500 сом тоже удалится')
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Отменить' }))
  await waitFor(() => expect(sent.at(-1)!.what).toBe('DELETE /web/l/stock/moves/8'))
})

test('Продажа: цена из склада, итог, больше остатка — видно сразу; дальше — заказ клиники', async () => {
  const lab = fakeLab({ own: { stockLow: 0, clients: [labClient()] } })
  const sent: { what: string; body: unknown }[] = []
  const save = stockServer({ items: [abutment, screw], moves: [] }, sent)
  server.use(http.post('*/web/l/stock/sales', async ({ request }) => {
    await save(request)
    const order = labOrder({ id: 78, number: 8, status: 'SHIPPED', work: 'Абатмент', priceSom: 8000 })
    lab.own.orders = [order]
    return HttpResponse.json(order)
  }))
  const { user } = openLab('#/stock?sell=1')
  await screen.findByRole('combobox', { name: 'Название 1' })
  await choose(user, 'Название 1', /^Абатмент/)
  const qty = screen.getByRole('textbox', { name: 'Сколько' })
  await user.clear(qty)
  await user.type(qty, '9')
  expect(screen.getByRole('alert')).toHaveTextContent('есть 5')
  await user.clear(qty)
  await user.type(qty, '2')
  expect(plain(await region('Что продаёте'))).toContain('Итого8 000 сом')
  await user.click(screen.getByRole('button', { name: 'Продать' }))
  await waitFor(() => expect(window.location.hash).toBe('#/orders/own/78'))
  expect(sent).toEqual([{ what: 'POST /web/l/stock/sales', body: { clientId: 3, lines: [{ itemId: 2, qty: 2, unitSom: 4000 }] } }])
})

test('Склад не ведут — пункта меню нет, вход из «Денег»; администратор без денег цен не вводит', async () => {
  const lab = fakeLab()
  stockServer({ items: [], moves: [] }, [])
  const { user } = openLab('#/money')
  await user.click(await screen.findByRole('link', { name: 'Склад' }))
  expect(await screen.findByRole('heading', { name: 'На складе пока пусто' })).toBeVisible()
  expect(menuItem('Деньги')).toHaveAttribute('aria-current', 'page')
  lab.cabinet = { ...lab.cabinet, role: 'ADMIN', money: false }
  await user.click(screen.getByRole('button', { name: 'Позиция' }))
  expect(await screen.findByRole('textbox', { name: /^Цена продажи/ })).toBeVisible()
})

test('Отчёт: итоги с прошлым периодом, клиники и техники таблицей, Excel за тот же период', async () => {
  fakeLab()
  const asked: string[] = []
  const total = { works: 4, doneSom: 20_000, gotSom: 5000, techsSom: 6000, spentSom: 900 }
  server.use(http.get('*/web/l/report', ({ request }) => {
    asked.push(new URL(request.url).search)
    return HttpResponse.json({ from: '2026-11', to: '2026-11', total, before: { ...total, works: 2 }, works: [{ name: 'Коронка', sale: false, units: 6, som: 20_000 }],
      clinics: [{ name: 'Улыбка', tish: false, works: 3, reworks: 1, doneSom: 20_000, gotSom: 5000 }, { name: 'Клиника-А', tish: true, works: 1, reworks: 0, doneSom: 0, gotSom: 0 }],
      techs: [{ name: 'Азамат', tasks: 3, units: 6, som: 4200, inTime: 3, days: 8 }] } satisfies Schemas['LabReportViewsReport'])
  }))
  const { user } = openLab('#/reports')
  const clinics = await screen.findByRole('row', { name: /^Улыбка/ })
  expect(plain(clinics)).toBe('Улыбка3120 0005 000')
  expect(plain(screen.getByText('Работ сдано · до этого 2').closest('.lab-tile')!)).toContain('4')
  expect(screen.getByText('−1 900 сом', { normalizer: (s) => s.replace(/\s/g, ' ') })).toBeVisible()
  expect(screen.getByRole('row', { name: /Азамат/ })).toHaveTextContent('8')
  await user.click(screen.getByRole('button', { name: '3 месяца' }))
  await waitFor(() => expect(asked.at(-1)).toBe('?from=2026-09&to=2026-11'))
  expect(screen.getByRole('link', { name: 'Скачать Excel' })).toHaveAttribute('href', '/web/l/report.xlsx?from=2026-09&to=2026-11&lang=ru')
})

test('Период: от месяца до года, концы не перекрещиваются', () => {
  expect(preset('year', '2026-11')).toEqual({ from: '2025-12', to: '2026-11' })
  expect(preset('prev', '2026-01')).toEqual({ from: '2025-12', to: '2025-12' })
  expect(moved({ from: '2026-03', to: '2026-05' }, { from: '2026-07' })).toEqual({ from: '2026-07', to: '2026-07' })
  expect(moved({ from: '2026-03', to: '2026-11' }, { from: '2025-06' })).toEqual({ from: '2025-06', to: '2026-05' })
  expect(moved({ from: '2025-01', to: '2025-06' }, { to: '2026-11' })).toEqual({ from: '2025-12', to: '2026-11' })
})

test('Техник отмечает приход и уход; руководитель видит, кто на месте', async () => {
  const lab = fakeLab({ cabinet: { technician: true, team: false }, mine: { shifts: [{ techId: 7, lab: 'Проба-Лаб' }] } })
  const sent: unknown[] = []
  server.use(http.post('*/web/l/shifts/7', async ({ request }) => {
    const { came } = await request.json() as { came: boolean }
    sent.push(came)
    lab.mine!.shifts = [{ techId: 7, lab: 'Проба-Лаб', cameAt: '2026-11-11T03:05:00Z', leftAt: came ? undefined : '2026-11-11T12:00:00Z' }]
    return HttpResponse.json(lab.mine)
  }))
  const { user } = openLab('#/mine')
  await user.click(await screen.findByRole('button', { name: 'Я на работе' }))
  expect(await screen.findByText('На работе с 9:05')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Ухожу' }))
  expect(await screen.findByText('9:05–18:00')).toBeVisible()
  expect(sent).toEqual([true, false])
})

test('«Техники»: на месте с 9:05', async () => {
  fakeLab({ techs: [labTech({ hereSince: '2026-11-11T03:05:00Z' })] })
  openLab('#/team')
  expect(await screen.findByText('на месте с 9:05')).toBeVisible()
})

test('Администратор на окладе видит свой «Заработок», без оклада и выплат — нет', async () => {
  const lab = fakeLab({ cabinet: { role: 'ADMIN', money: false, paid: true }, mine: { salarySom: 30_000, advanceSom: 5000 } })
  openLab('#/earned')
  expect(await screen.findByText('Оклад 30 000 сом в месяц', { normalizer: (s) => s.replace(/\s/g, ' ') })).toBeVisible()
  expect(menuItem('Заработок')).toBeInTheDocument()
  expect(labMenu().queryByRole('link', { name: 'Мои задания' })).toBeNull()
  lab.cabinet = { ...lab.cabinet, paid: false }
})

test('Табло: просрочено, сегодня, завтра — без цен и без готового', async () => {
  fakeLab({
    cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, dueOn: '2026-11-11', dueAt: '15:00', status: 'IN_WORK', priceSom: 7777 }])] },
    own: { clients: [labClient()], orders: [labOrder({ dueOn: '2026-11-09' }), labOrder({ id: 10, number: 5, dueOn: '2026-11-12', status: 'DONE' })] },
  })
  openLab('#/wall')
  expect(plain(await region('Просрочено'))).toContain('№ 4Улыбка9 ноя')
  expect(plain(await region('Сегодня'))).toContain('№ 12Клиника-А15:00')
  expect(await region('Завтра')).toHaveTextContent('Пусто')
  expect(document.body.textContent).not.toMatch(/сом|7\s?777/)
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('Без права на деньги отчётов нет', async () => {
  fakeLab({ cabinet: { role: 'ADMIN', money: false } })
  openLab('#/reports')
  await labReady()
  expect(screen.queryByRole('heading', { name: 'Отчёты' })).toBeNull()
})
