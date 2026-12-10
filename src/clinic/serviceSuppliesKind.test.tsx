import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { ServiceSupplies } from './ServiceSupplies'

test('нормы услуги — только материалы; старая строка с товаром подписана «Товар — не списывается на приёме»', async () => {
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([
      { id: 3, name: 'Анестетик', unit: 'карп.', quantity: 5, minQuantity: 1, low: false, kind: 'MATERIAL' },
      { id: 8, name: 'Щётка зубная', unit: 'шт', quantity: 5, minQuantity: 1, low: false, kind: 'GOODS' },
      { id: 9, name: 'Паста', unit: 'шт', quantity: 5, minQuantity: 1, low: false, kind: 'GOODS' },
    ] satisfies Schemas['SupplyView'][])),
    http.get('*/api/service-types/:id/supplies', () => HttpResponse.json([
      { supplyId: 8, name: 'Щётка зубная', unit: 'шт', quantity: 1, inStock: 5, kind: 'GOODS' },
    ] satisfies Schemas['ServiceSuppliesItem'][])),
  )
  render(<QueryClientProvider client={new QueryClient()}><ServiceSupplies serviceId={1} /></QueryClientProvider>)
  const box = await screen.findByRole('region', { name: 'Материалы по умолчанию' })
  expect(await within(box).findByText(/Товар — не списывается на приёме/)).toBeInTheDocument()
  await userEvent.click(await within(box).findByLabelText('Добавить материал'))
  const options = within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent ?? '')
  expect(options.join('|')).toContain('Анестетик')
  expect(options.join('|')).not.toMatch(/Паста|Щётка/)
})
