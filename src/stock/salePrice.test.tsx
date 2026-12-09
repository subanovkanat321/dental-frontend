import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { SalePriceField } from './SalePriceField'

type Supply = Schemas['SupplyView']

const brush: Supply = { id: 7, name: 'Щётка зубная', unit: 'шт', quantity: 5, minQuantity: 0, low: false }

test('«Продавать пациентам»: цена за единицу уходит на сервер, пусто — «Не продаётся»', async () => {
  const sent: unknown[] = []
  server.use(http.put('*/api/supplies/7/sale-price', async ({ request }) => {
    sent.push(await request.json())
    return HttpResponse.json({ ...brush, salePriceSom: 500 } satisfies Supply)
  }))
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><SalePriceField supply={brush} /></QueryClientProvider>)
  expect(screen.getByLabelText('Продажа пациентам')).toHaveTextContent('Не продаётся пациентам')
  await user.click(screen.getByRole('button', { name: 'Продавать пациентам' }))
  await user.type(screen.getByLabelText(/Цена продажи пациенту/), '500')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(sent).toEqual([{ salePriceSom: 500 }])
})

test('продаётся — цена в карточке материала', () => {
  render(<QueryClientProvider client={new QueryClient()}><SalePriceField supply={{ ...brush, salePriceSom: 500 }} /></QueryClientProvider>)
  expect(screen.getByLabelText('Продажа пациентам')).toHaveTextContent(/Продаётся пациентам: 500 сом за шт/)
})
