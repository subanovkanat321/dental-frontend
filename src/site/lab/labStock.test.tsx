import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { choose, fakeLab, labClient, labMenu, labOrder, labPrice, labReady, labTech, menuItem, openLab, tishClinic, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { change, moved, preset } from './labReportTexts'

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
  // Что было — нужно редко: свёрнуто
  await user.click(await screen.findByRole('button', { name: /^Что было/ }))
  const moves = await region('Что было')
  expect(within(moves).getByRole('link', { name: /Абатмент/ })).toHaveAttribute('href', '#/orders/own/77')
  await user.click(within(moves).getByRole('button', { name: 'Отменить: Винт M1.6' }))
  expect(plain(await screen.findByRole('alertdialog'))).toContain('Расход 1 500 сом тоже удалится')
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Отменить' }))
  await waitFor(() => expect(sent.at(-1)!.what).toBe('DELETE /web/l/stock/moves/8'))
})

test('Норма: в прайсе говорят «1 диск на 20 зубов», на складе видно, на сколько хватит, партия и за какой заказ ушло', async () => {
  const crown = labPrice('Коронка', 9000, 5)
  fakeLab({ own: { stockLow: 0, prices: [crown] } })
  const sent: { what: string; body: unknown }[] = []
  const save = stockServer({ items: [{ id: 3, name: 'Диск циркония', unit: 'шт', qty: 2, enough: 33, lot: 'Z-15' }, screw], moves: [
    { id: 11, itemId: 3, itemName: 'Диск циркония', unit: 'шт', kind: 'OUT', qty: -1, at: '2026-11-10T05:00:00Z', orderId: 77, orderNumber: 7 },
    { id: 12, itemId: 3, itemName: 'Диск циркония', unit: 'шт', kind: 'OUT', qty: -1, at: '2026-11-10T04:00:00Z', labId: 5, orderNumber: 12 },
    { id: 10, itemId: 3, itemName: 'Диск циркония', unit: 'шт', kind: 'IN', qty: 4, lot: 'Z-15', at: '2026-11-09T05:00:00Z' },
  ] }, sent)
  server.use(http.put('*/web/l/prices/:id', async ({ request }) => { await save(request); return HttpResponse.json([crown]) }))
  const { user, view } = openLab(`#/prices/${crown.id}`)
  const norms = within(await region('Списывать со склада'))
  await user.click(norms.getByRole('button', { name: 'Материал' }))
  await user.clear(norms.getByRole('textbox', { name: /на сколько/i }))
  await user.type(norms.getByRole('textbox', { name: /на сколько/i }), '20')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ what: `PUT /web/l/prices/${crown.id}`, body: { norms: [{ itemId: 3, qty: 1, works: 20 }] } }))
  view.unmount()

  const stock = openLab('#/stock')
  const items = await region('Позиции')
  const disk = within(items).getByRole('button', { name: /Диск циркония/ })
  expect(plain(disk)).toContain('хватит примерно на 33')
  expect(plain(disk)).toContain('партия Z-15')
  await stock.user.click(await screen.findByRole('button', { name: /^Что было/ }))
  const moves = await region('Что было')
  expect(within(moves).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#/orders/own/77', '#/orders/tish/5/12'])
  expect(plain(moves)).toContain('По норме')
  await stock.user.click(disk)
  await stock.user.click(within(items).getByRole('button', { name: 'Пришло' }))
  await stock.user.type(within(items).getByRole('textbox', { name: 'Сколько, шт' }), '2')
  await stock.user.type(within(items).getByRole('textbox', { name: 'Партия' }), 'Z-16')
  await stock.user.click(within(items).getByRole('button', { name: 'Пришло' }))
  await waitFor(() => expect(sent.at(-1)).toEqual({ what: 'POST /web/l/stock/3/moves', body: { kind: 'IN', qty: 2, lot: 'Z-16' } }))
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

test('Склад ещё не ведут: он в меню, внутри — с чего начать', async () => {
  const lab = fakeLab()
  stockServer({ items: [], moves: [] }, [])
  const { user } = openLab('#/money')
  await labReady()
  await user.click(menuItem('Склад'))
  expect(await screen.findByRole('heading', { name: 'На складе пока пусто' })).toBeVisible()
  expect(menuItem('Склад')).toHaveAttribute('aria-current', 'page')
  lab.cabinet = { ...lab.cabinet, role: 'ADMIN', money: false }
  await user.click(screen.getByRole('button', { name: 'Позиция' }))
  expect(await screen.findByRole('textbox', { name: /^Цена продажи/ })).toBeVisible()
})

test('Отчёт: разница с прошлым периодом, сортировка, клиника раскрывается, Excel за тот же период', async () => {
  fakeLab({ own: { clients: [labClient({ dueSom: 7000 })], orders: [] } })
  const asked: string[] = [], opened: string[] = []
  const total = { works: 4, doneSom: 20_000, gotSom: 5000, techsSom: 6000, spentSom: 900 }
  const clinic = { tish: false, reworks: 0, gotSom: 0 }
  server.use(
    http.get('*/web/l/report', ({ request }) => {
      asked.push(new URL(request.url).search)
      return HttpResponse.json({ from: '2026-11', to: '2026-11', total, before: { ...total, works: 2, doneSom: 16_000 },
        works: [{ name: 'Коронка', sale: false, units: 6, som: 20_000, beforeSom: 0 }],
        clinics: [{ ...clinic, id: 1, name: 'Улыбка', works: 3, reworks: 1, doneSom: 15_000, gotSom: 5000, beforeSom: 20_000, profitSom: 9000 },
          { ...clinic, id: 1, name: 'Клиника-А', tish: true, works: 1, doneSom: 5000, beforeSom: 0 }],
        techs: [{ id: 7, name: 'Азамат', tasks: 3, units: 6, som: 4200, inTime: 3, days: 8, beforeSom: 4200 }], reworks: { count: 0, before: 0, lab: 0, clinic: 0, costSom: 0, chargedSom: 0, reasons: [] } } satisfies Schemas['LabReportViewsReport'])
    }),
    http.get('*/web/l/report/clinics/:id', ({ request, params }) => {
      opened.push(`${params.id as string}${new URL(request.url).search}`)
      return HttpResponse.json({ works: [{ name: 'Коронка', sale: false, units: 2, som: 15_000, beforeSom: 0 }],
        orders: [{ id: 9, number: 4, on: '2026-11-03', text: 'Коронка (К-1)', som: 15_000, paidSom: 5000, rework: false }] } satisfies Schemas['LabReportViewsClinicDetail'])
    }),
  )
  const { user } = openLab('#/reports')
  expect(plain(await screen.findByRole('row', { name: /Улыбка/ }))).toBe('›Улыбка15 000↓ 25 %9 0005 00031')
  expect(plain(screen.getByRole('row', { name: /Клиника-А/ }))).toContain('5 000новое——1')
  expect(plain(screen.getByText('Сдано работ: 4 · до этого 16 000 сом', { normalizer: (x) => x.replace(/\s/g, ' ') }).closest('.lab-tile')!)).toContain('20 000 сом↑ 25 %')
  expect(screen.getByText('−1 900 сом', { normalizer: (x) => x.replace(/\s/g, ' ') })).toBeVisible()
  // Столько же, сколько до этого, — без процентов
  expect(plain(screen.getByRole('row', { name: /Азамат/ }))).toBe('›Азамат4 2003638')

  const table = within((await screen.findAllByRole('region', { name: /^По клиникам/ }))[0]!)
  const names = () => table.getAllByRole('row').slice(1).map((r) => plain(r).slice(1, 5))
  expect(names()).toEqual(['Улыб', 'Клин'])
  await user.click(within(table.getByRole('columnheader', { name: /^Клиника/ })).getByRole('button'))
  expect(names()).toEqual(['Клин', 'Улыб'])
  expect(table.getByRole('columnheader', { name: /^Клиника/ })).toHaveAttribute('aria-sort', 'ascending')
  // Пустая прибыль — в конце и по убыванию, и по возрастанию
  await user.click(table.getByRole('button', { name: /^Прибыль/ }))
  expect(names()).toEqual(['Улыб', 'Клин'])
  await user.click(table.getByRole('button', { name: /^Прибыль/ }))
  expect(names()).toEqual(['Улыб', 'Клин'])

  // Телефон: заголовков нет — та же сортировка списком, у чисел подписи, пустые «—» спрятаны
  await choose(user, 'По клиникам: Сортировка', 'Клиника')
  expect(names()).toEqual(['Клин', 'Улыб'])
  const empty = table.getAllByRole('cell').filter((c) => c.textContent === '—')
  expect(empty.map((c) => c.className)).toEqual(empty.map(() => 'is-none'))
  expect(table.getAllByRole('cell').every((c) => c.dataset.label)).toBe(true)

  await user.click(table.getByRole('button', { name: /Улыбка/ }))
  expect(await table.findByRole('link', { name: '№ 4' })).toHaveAttribute('href', '#/orders/own/9')
  expect(opened).toEqual(['1?tish=false&from=2026-11&to=2026-11'])

  await user.click(screen.getByRole('button', { name: '3 месяца' }))
  await waitFor(() => expect(asked.at(-1)).toBe('?from=2026-09&to=2026-11'))
  expect(screen.getByRole('link', { name: 'Скачать Excel' })).toHaveAttribute('href', '/web/l/report.xlsx?from=2026-09&to=2026-11&lang=ru')
})

test('Разница с прошлым периодом', () => {
  expect([change(120, 100), change(80, 100), change(100, 100), change(50, 0), change(0, 0), change(0, 100)]).toEqual([20, -20, null, 'new', null, -100])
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
