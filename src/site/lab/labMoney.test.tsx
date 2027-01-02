import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { fakeLab, labClient, labOrder, labPrice, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { debtorsOf } from './labOwnTexts'
import { unitPrices } from './labPrice'

/** «Деньги» лаборатории (V582): свои цены клиник, расходы, причина новой суммы, себестоимость. «Сейчас» — 11 ноября 2026, полдень. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const crown = labPrice('Коронка', 10_000)
const splint = labPrice('Капа', 2500)
const region = (name: string | RegExp) => screen.getByRole('region', { name })
const plain = (e: Element) => e.textContent!.replace(/\s/g, ' ')

test('Цены для клиники: скидка на весь прайс, правка одной, взять у другой; уходят только отличия', async () => {
  const lab = fakeLab({ own: { clients: [labClient(), labClient({ id: 4, name: 'Дент', prices: [{ priceId: splint.id, som: 2000 }] })], prices: [crown, splint] } })
  const sent: unknown[] = []
  server.use(http.put('*/web/l/own/clients/3/prices', async ({ request }) => {
    const body = await request.json() as Schemas['LabMoneyViewsOwnPrices']
    sent.push(body)
    lab.own.clients = lab.own.clients.map((c) => c.id === 3 ? { ...c, prices: body.prices } : c)
    return HttpResponse.json(lab.own.clients[0])
  }))
  const { user } = openLab('#/clinics/own/3/prices')
  const price = await screen.findByRole('textbox', { name: 'Цены для клиники: Коронка' })
  expect(screen.getByRole('link', { name: 'Прайс PDF' })).toHaveAttribute('href', '/web/l/prices.pdf?lang=ru&client=3')
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '−15 %' }))
  // 2500 − 15 % = 2125: до десятков
  expect((screen.getByRole('textbox', { name: 'Цены для клиники: Капа' }) as HTMLInputElement).value.replace(/\s/g, '')).toBe('2130')
  await user.clear(price)
  await user.type(price, '9000')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(sent).toEqual([{ prices: [{ priceId: crown.id, som: 9000 }, { priceId: splint.id, som: 2130 }] }]))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull())
  await user.click(screen.getByRole('combobox', { name: 'Взять цены другой клиники' }))
  await user.click(await screen.findByRole('option', { name: 'Дент' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(sent[1]).toEqual({ prices: [{ priceId: splint.id, som: 2000 }] }))
})

test('Своя цена клиники важнее прошлой и общей; нет её — как раньше', () => {
  const own = { ...fakeLab({ own: { prices: [crown], orders: [labOrder({ clientId: 3, work: 'Коронка', priceSom: 7000 })] } }).own }
  own.clients = [labClient({ prices: [{ priceId: crown.id, som: 8500 }] }), labClient({ id: 4 })]
  expect(unitPrices(own, 3, 'Коронка')).toEqual([{ from: 'own', each: 8500 }, { from: 'price', each: 10_000 }])
  expect(unitPrices(own, 4, 'Коронка')[0]).toMatchObject({ from: 'price', each: 10_000 })
})

test('Кому напомнить: кто ждёт дольше — первым, кому писали на днях — в конце', () => {
  const now = Date.parse('2026-11-11T06:00:00Z')
  const c = (id: number, dueSince: string, remindedAt?: string) => labClient({ id, dueSom: 1000, dueSince, remindedAt })
  const list = [c(1, '2026-11-01T00:00:00Z'), c(2, '2026-08-01T00:00:00Z', '2026-11-10T00:00:00Z'), c(3, '2026-09-01T00:00:00Z', '2026-10-01T00:00:00Z'), labClient({ id: 4 })]
  expect(debtorsOf(list, now).map((x) => x.id)).toEqual([3, 1, 2])
})

test('Расходы: записать, увидеть в итоге месяца, удалить', async () => {
  const month = { month: '2026-11', works: 1, doneSom: 5000, tishSom: 0, gotSom: 5000, techsSom: 1000, spentSom: 0 }
  const lab = fakeLab({ own: { clients: [labClient({ dueSom: 500 })], orders: [labOrder()] }, money: { months: [month], receipts: [], expenses: [] } })
  const calls: unknown[] = []
  server.use(
    http.post('*/web/l/expenses', async ({ request }) => {
      const body = await request.json() as { som: number; category: 'RENT'; spentOn: string }
      calls.push(body)
      const row = { id: 1, ...body }
      lab.money = { ...lab.money, months: [{ ...month, spentSom: body.som }], expenses: [row] }
      return HttpResponse.json(row)
    }),
    http.delete('*/web/l/expenses/1', () => { lab.money = { ...lab.money, months: [month], expenses: [] }; return new HttpResponse(null, { status: 204 }) }),
  )
  const { user } = openLab('#/money')
  // Расходов за месяц ещё нет — «0 сом», без минуса: «−0 сом» читается как ошибка
  expect(plain(await screen.findByRole('region', { name: 'По месяцам' }))).toMatch(/Техникам−1 000 сом.*Расходы0 сом/)
  await user.click(await screen.findByRole('button', { name: 'Записать расход' }))
  expect(screen.getByRole('button', { name: 'Записать' })).toBeDisabled()
  await user.type(screen.getByRole('textbox', { name: 'Сумма, сом' }), '1500')
  await user.click(screen.getByRole('button', { name: 'Аренда' }))
  await user.click(screen.getByRole('button', { name: 'Записать' }))
  await waitFor(() => expect(calls).toEqual([{ som: 1500, category: 'RENT', spentOn: '2026-11-11' }]))
  await waitFor(() => expect(plain(region('По месяцам'))).toMatch(/Расходы−1 500 сом.*Осталось за месяц.*2 500 сом/))
  await user.click(await screen.findByRole('button', { name: /^Удалить расход: Аренда/ }))
  await user.click(await screen.findByRole('button', { name: 'Удалить' }))
  await waitFor(() => expect(within(region('Расходы')).queryByRole('listitem')).toBeNull())
})

test('Сумма заказа изменилась — спросит почему; не изменилась — не спросит', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ dueOn: '2026-11-20' })] } })
  let sent: Record<string, unknown> = {}
  server.use(http.patch('*/web/l/own/orders/9', async ({ request }) => {
    sent = await request.json() as Record<string, unknown>
    lab.own.orders = [labOrder({ priceSom: 5000, priceChanges: [{ wasSom: 6000, som: 5000, reason: 'Скидка', at: '2026-11-11T06:00:00Z' }] })]
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9/edit')
  const price = await screen.findByLabelText('Цена за единицу, сом')
  expect(screen.queryByRole('region', { name: 'Почему изменилась сумма' })).toBeNull()
  await user.clear(price)
  await user.type(price, '5000')
  await user.click(within(region('Почему изменилась сумма')).getByRole('button', { name: 'Скидка' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(plain(await screen.findByRole('group', { name: 'Сумму меняли' }))).toMatch(/6 000 сом → 5 000 сом 11 ноября · Скидка/)
  expect(sent).toMatchObject({ priceReason: 'Скидка' })
})

test('Сколько останется: с материалами и честно без них', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ cost: { materialSom: 1800, materialsFull: true, techsSom: 1200, reworkSom: 0 } })] } })
  const { user, view } = openLab('#/orders/own/9')
  // Итог — в заголовке, расчёт — по нажатию
  const title = await screen.findByRole('button', { name: /^Сколько останется/ })
  expect(plain(title)).toMatch(/3 000 сом/)
  await user.click(title)
  expect(plain(screen.getByRole('region', { name: /^Сколько останется/ }))).toMatch(/Останется3 000 сом$/)
  view.unmount()
  lab.own.orders = [labOrder({ cost: { materialsFull: false, techsSom: 1200, reworkSom: 0 } })]
  openLab('#/orders/own/9')
  // Раскрыли один раз — так и остаётся
  expect(plain(await screen.findByRole('region', { name: /^Сколько останется/ }))).toMatch(/Останется, без материалов4 800 сом$/)
})
