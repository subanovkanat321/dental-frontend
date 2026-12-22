import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { prevMonth } from '../lib/time'
import { AdSpendTile } from './AdSpendTile'

type Report = Schemas['AdSpendReport']

/** «Реклама: окупаемость»: таблица по источникам, затраты — прямо в строке. */
const report = (spend: number): Report => ({
  month: '2026-11',
  sources: [
    { sourceId: 11, emoji: '📱', title: 'Instagram', active: true, newPatients: 4, came: 3, returned: 1, revenueSom: 60_000, spendSom: spend,
      costPerPatientSom: spend ? spend / 4 : undefined, roiPercent: spend ? Math.round(((60_000 - spend) * 100) / spend) : undefined },
    { sourceId: 12, emoji: '🗺', title: '2ГИС', active: true, newPatients: 1, came: 1, returned: 0, revenueSom: 3_000, spendSom: 0 },
    { active: true, newPatients: 2, came: 0, returned: 0, revenueSom: 0, spendSom: 0 },
  ],
  total: { title: 'Всего', active: true, newPatients: 7, came: 4, returned: 1, revenueSom: 63_000, spendSom: spend, roiPercent: spend ? Math.round(((63_000 - spend) * 100) / spend) : undefined },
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
  expect(rows[1]).toHaveTextContent(/📱 Instagram43160\s000 сом/)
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

test('«Как в прошлом месяце» подставляет суммы прошлого месяца в пустые строки; сохраняет только «Сохранить»', async () => {
  const saved: unknown[] = []
  const months: string[] = []
  const prev: Report = { ...report(15_000), month: '2026-10',
    sources: [report(15_000).sources[0]!, { ...report(0).sources[1]!, spendSom: 5_000 }, report(0).sources[2]!] }
  server.use(
    http.get('*/api/ad-spend', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month')!
      months.push(month)
      return HttpResponse.json(month === '2026-10' ? prev : report(0))
    }),
    http.put('*/api/ad-spend', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json(report(20_000))
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><AdSpendTile initialMonth="2026-11" /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Реклама: окупаемость' })
  await userEvent.click(within(tile).getByRole('button', { name: /Как в прошлом месяце/ }))
  // Суммы октября — в полях, но ничего не сохранено
  const insta = await within(tile).findByRole('textbox', { name: /Instagram, сом \(из прошлого месяца/ })
  expect(insta).toHaveValue('15000')
  expect(within(tile).getByRole('textbox', { name: /2ГИС, сом \(из прошлого месяца/ })).toHaveValue('5000')
  expect(months).toEqual(['2026-11', '2026-10'])
  expect(saved).toEqual([])
  // Поправили одну сумму и сохранили — уходят обе
  await userEvent.clear(insta)
  await userEvent.type(insta, '20000')
  await userEvent.click(within(within(tile).getByRole('group', { name: 'Суммы из прошлого месяца' })).getByRole('button', { name: 'Сохранить' }))
  expect(await within(tile).findByRole('status')).toHaveTextContent('Затраты сохранены')
  expect(saved).toEqual([{ month: '2026-11', sourceId: 11, amountSom: 20_000 }, { month: '2026-11', sourceId: 12, amountSom: 5_000 }])
  expect(within(tile).queryByRole('group', { name: 'Суммы из прошлого месяца' })).not.toBeInTheDocument()
})

test('в прошлом месяце пусто — подсказка, ничего не сохраняется', async () => {
  const saved: unknown[] = []
  server.use(
    http.get('*/api/ad-spend', () => HttpResponse.json(report(0))),
    http.put('*/api/ad-spend', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json(report(0))
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><AdSpendTile initialMonth="2026-11" /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Реклама: окупаемость' })
  await userEvent.click(within(tile).getByRole('button', { name: /Как в прошлом месяце/ }))
  expect(await within(tile).findByRole('status')).toHaveTextContent('В прошлом месяце затрат на эти источники не вносили')
  expect(saved).toEqual([])
})

test('прошлый месяц для января — декабрь прошлого года', () => {
  expect(prevMonth('2026-01')).toBe('2025-12')
  expect(prevMonth('2026-11')).toBe('2026-10')
})

test('«Отменить» убирает подставленные суммы без сохранения', async () => {
  const saved: unknown[] = []
  server.use(
    http.get('*/api/ad-spend', ({ request }) =>
      HttpResponse.json(new URL(request.url).searchParams.get('month') === '2026-10' ? { ...report(15_000), month: '2026-10' } : report(0))),
    http.put('*/api/ad-spend', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json(report(0))
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><AdSpendTile initialMonth="2026-11" /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Реклама: окупаемость' })
  await userEvent.click(within(tile).getByRole('button', { name: /Как в прошлом месяце/ }))
  await within(tile).findByRole('textbox', { name: /Instagram, сом \(из прошлого месяца/ })
  await userEvent.click(within(within(tile).getByRole('group', { name: 'Суммы из прошлого месяца' })).getByRole('button', { name: 'Отменить' }))
  expect(within(tile).getByRole('textbox', { name: 'Затраты: 📱 Instagram, сом' })).toHaveValue('')
  expect(saved).toEqual([])
})
