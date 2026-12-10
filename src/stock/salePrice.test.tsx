import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { SalePriceField } from './SalePriceField'

type Supply = Schemas['SupplyView']

const brush: Supply = { id: 7, name: 'Щётка зубная', unit: 'шт', quantity: 5, minQuantity: 0, low: false }

test('«Указать цену продажи»: цена за единицу уходит на сервер, без цены — подсказка «не продаётся»', async () => {
  const sent: unknown[] = []
  server.use(http.put('*/api/supplies/7/sale-price', async ({ request }) => {
    sent.push(await request.json())
    return HttpResponse.json({ ...brush, salePriceSom: 500 } satisfies Supply)
  }))
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><SalePriceField supply={brush} /></QueryClientProvider>)
  expect(screen.getByLabelText('Продажа пациентам')).toHaveTextContent('без цены не продаётся')
  await user.click(screen.getByRole('button', { name: '🛍 Указать цену продажи' }))
  await user.type(screen.getByLabelText(/Цена продажи пациенту/), '500')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(sent).toEqual([{ salePriceSom: 500 }])
})

test('цена и наценка в карточке товара', () => {
  render(<QueryClientProvider client={new QueryClient()}><SalePriceField supply={{ ...brush, salePriceSom: 500, unitCostSom: 300 }} /></QueryClientProvider>)
  expect(screen.getByLabelText('Продажа пациентам')).toHaveTextContent(/Цена продажи: 500 сом за шт/)
  expect(screen.getByLabelText('Продажа пациентам')).toHaveTextContent(/закупка ≈ 300 сом, наценка \+200 сом/)
})
