import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { GoodsBox } from './GoodsBox'

type Sale = Schemas['GoodsServiceSaleView']
type Goods = Schemas['GoodsServiceGoods']

const a = appointment(41, 1, '10:00', 'Вымышленный Пациент', { status: 'DONE', paidSom: 3000, paymentMethod: 'CARD' })

test('«＋ Товар»: выбрать щётку, 2 шт., итог — подсказка; продать и отменить', async () => {
  // Цену и сумму считает сервер — тест отвечает тем, что он бы вернул
  let sales: Sale[] = []
  const sent: unknown[] = []
  const goods: Goods[] = [
    { id: 7, name: 'Щётка зубная', unit: 'шт', priceSom: 500, quantity: 5 },
    { id: 8, name: 'Ирригатор', unit: 'шт', priceSom: 6000, quantity: 0 },
  ]
  server.use(
    http.get('*/api/appointments/41/goods', () => HttpResponse.json(sales)),
    http.get('*/api/appointments/41/goods/options', () => HttpResponse.json(goods)),
    http.post('*/api/appointments/41/goods', async ({ request }) => {
      sent.push(await request.json())
      sales = [{ id: 90, name: 'Щётка зубная', qty: 2, priceSom: 500, amountSom: 1000, method: 'CARD', by: 'Айпери', at: '2026-12-09T05:00:00Z', cancellable: true }]
      return HttpResponse.json(sales)
    }),
    http.delete('*/api/goods-sales/90', () => {
      sales = []
      return HttpResponse.json(sales)
    }),
  )
  window.confirm = vi.fn(() => true)
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><GoodsBox appointment={a} /></QueryClientProvider>)

  await user.click(await screen.findByRole('button', { name: '＋ Товар' }))
  const form = await screen.findByRole('form', { name: 'Продать товар' })
  // В наличии одна щётка — она уже выбрана, сумма — на кнопке
  expect(await within(form).findByLabelText('Сумма товара')).toHaveTextContent(/Щётка зубная × 1 = 500 сом/)
  expect(within(form).getByRole('button', { name: 'Продать — 500 сом' })).toBeEnabled()
  await choose(within(form).getByLabelText('Товар'), '7')
  await user.clear(within(form).getByLabelText('Сколько, шт'))
  await user.type(within(form).getByLabelText('Сколько, шт'), '2')
  // Способ — как у оплаты приёма (карта)
  expect(within(form).getByRole('button', { name: 'Карта' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(form).getByLabelText('Сумма товара')).toHaveTextContent(/Щётка зубная × 2 = 1\s000 сом/)
  expect(within(form).getByLabelText('Сумма товара')).toHaveTextContent('в процент врача не входит')
  await user.click(within(form).getByRole('button', { name: /^Продать — 1\s000 сом$/ }))

  const list = await screen.findByRole('list', { name: 'Проданные товары' })
  expect(list).toHaveTextContent(/Щётка зубная × 2 — 1\s000 сом · карта · Айпери/)
  // Цену в запросе не отправляем — её берёт сервер со склада
  expect(sent).toEqual([{ supplyId: 7, qty: 2, method: 'CARD' }])

  await user.click(within(list).getByRole('button', { name: 'Отменить продажу: Щётка зубная' }))
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Товар вернётся на склад'))
  expect(await screen.findByRole('button', { name: '＋ Товар' })).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Проданные товары' })).not.toBeInTheDocument()
})

test('товаров для продажи нет — подсказка, где задать цену', async () => {
  server.use(
    http.get('*/api/appointments/41/goods', () => HttpResponse.json([])),
    http.get('*/api/appointments/41/goods/options', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><GoodsBox appointment={a} /></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: '＋ Товар' }))
  expect(await screen.findByRole('note')).toHaveTextContent('вкладка «Товары»')
})

test('карточка приёма (2026-12-11): без своей ссылки «＋ Товар» и без продаж — пусто; «⋯ → Продать товар» открывает форму', async () => {
  server.use(
    http.get('*/api/appointments/41/goods', () => HttpResponse.json([])),
    http.get('*/api/appointments/41/goods/options', () => HttpResponse.json([])),
  )
  const client = new QueryClient()
  const { rerender } = render(<QueryClientProvider client={client}><GoodsBox appointment={a} addLink={false} adding={false} onAdding={() => {}} /></QueryClientProvider>)
  await waitFor(() => expect(client.getQueryData(['goods-sales', 41])).toEqual([]))
  expect(screen.queryByRole('button', { name: '＋ Товар' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Товары')).not.toBeInTheDocument()
  rerender(<QueryClientProvider client={client}><GoodsBox appointment={a} addLink={false} adding onAdding={() => {}} /></QueryClientProvider>)
  expect(await screen.findByRole('note')).toHaveTextContent('вкладка «Товары»')
})

test('«Оплату принимает только регистратура»: врач видит проданное, но не продаёт и не отменяет', async () => {
  const sold: Sale[] = [{ id: 91, name: 'Паста зубная', qty: 1, priceSom: 300, amountSom: 300, method: 'CASH', by: 'Айпери', at: '2026-12-09T05:00:00Z', cancellable: true }]
  server.use(http.get('*/api/appointments/41/goods', () => HttpResponse.json(sold)))
  render(<QueryClientProvider client={new QueryClient()}><GoodsBox appointment={a} readOnly /></QueryClientProvider>)

  const list = await screen.findByRole('list', { name: 'Проданные товары' })
  expect(within(list).getByText(/Паста зубная × 1/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Отменить продажу: Паста зубная' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '＋ Товар' })).not.toBeInTheDocument()
})
