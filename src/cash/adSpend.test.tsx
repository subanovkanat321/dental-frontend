import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { AdSpendTile } from './AdSpendTile'

type Report = Schemas['AdSpendReport']

/** «Реклама: окупаемость»: таблица по источникам, затраты — прямо в строке. */
const report = (spend: number): Report => ({
  month: '2026-11',
  sources: [
    { sourceId: 11, emoji: '📱', title: 'Instagram', active: true, newPatients: 4, revenueSom: 60_000, spendSom: spend,
      costPerPatientSom: spend ? spend / 4 : undefined, roiPercent: spend ? Math.round(((60_000 - spend) * 100) / spend) : undefined },
    { sourceId: 12, emoji: '🗺', title: '2ГИС', active: true, newPatients: 1, revenueSom: 3_000, spendSom: 0 },
    { active: true, newPatients: 2, revenueSom: 0, spendSom: 0 },
  ],
  total: { title: 'Всего', active: true, newPatients: 7, revenueSom: 63_000, spendSom: spend, roiPercent: spend ? Math.round(((63_000 - spend) * 100) / spend) : undefined },
})

test('затраты вносят в строке — цена пациента и окупаемость пересчитаны сервером', async () => {
  const saved: unknown[] = []
  server.use(
    http.get('*/api/ad-spend', ({ request }) => {
      expect(new URL(request.url).searchParams.get('month')).toBe('2026-11')
      return HttpResponse.json(report(0))
    }),
    http.put('*/api/ad-spend', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json(report(20_000))
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><AdSpendTile initialMonth="2026-11" /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Реклама: окупаемость' })
  const rows = within(within(tile).getByRole('table', { name: 'Окупаемость по источникам' })).getAllByRole('row')
  expect(rows[1]).toHaveTextContent(/📱 Instagram460\s000 сом/)
  expect(rows[3]).toHaveTextContent('Не указано')
  expect(within(rows[3]!).queryByRole('textbox')).not.toBeInTheDocument()

  const input = within(tile).getByRole('textbox', { name: 'Затраты: 📱 Instagram, сом' })
  await userEvent.type(input, '20000{Enter}')
  expect(saved).toEqual([{ month: '2026-11', sourceId: 11, amountSom: 20_000 }])
  const after = within(within(tile).getByRole('table', { name: 'Окупаемость по источникам' })).getAllByRole('row')
  expect(after[1]).toHaveTextContent(/5\s000 сом\+200%/)
  expect(within(tile).getByLabelText('Итог рекламы')).toHaveTextContent(/затраты 20\s000 сом · новых 7 · окупаемость \+215%/)
  expect(within(tile).getByRole('status')).toHaveTextContent('Затраты сохранены')
})

test('не руководитель (403) — плитки нет', async () => {
  render(<QueryClientProvider client={new QueryClient()}><AdSpendTile initialMonth="2026-11" /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Реклама: окупаемость' })).not.toBeInTheDocument()
})
