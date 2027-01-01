import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { LabForm } from './LabOrderDialog'
import { LabIncoming } from './LabIncoming'

type Incoming = Schemas['LabClientViewsIncoming']

const order: Schemas['LabClientViewsClientOrder'] = { number: 4, work: 'Коронка', paidSom: 0, paid: false, unread: 0, priceSom: 6000, status: 'DONE', statusAt: '2026-11-10T05:00:00Z', mark: 'К-12', doctor: 'Врач Пробный', works: [{ work: 'Коронка', teeth: '36' }] }
const incoming = (more: Partial<Incoming> = {}): Incoming => ({ id: 7, labName: 'Дент-Арт Проба', clientName: 'Улыбка', joined: false, at: '2026-11-10T05:00:00Z', orders: [order], ...more })

test('Лаборатория записала заказ: «Да, наша» — и заказы видны с состоянием', async () => {
  const user = userEvent.setup()
  let list = [incoming(), incoming({ id: 8, clientName: 'Улыбка · Айбек' })]
  const sent: unknown[] = []
  server.use(
    http.get('*/api/labs/incoming', () => HttpResponse.json(list)),
    http.post('*/api/labs/incoming/7', async ({ request }) => {
      sent.push(await request.json())
      list = [incoming({ joined: true })]
      return HttpResponse.json({ labId: 1, name: 'Дент-Арт Проба', added: true })
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><LabIncoming /></QueryClientProvider>)
  // Две строки одной лаборатории — вопрос один, заказы вместе
  expect(await screen.findByRole('heading', { name: /записала для вас 2 заказа/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Да, наша' }))
  expect(await screen.findByRole('heading', { name: /Записала лаборатория 1/ })).toBeInTheDocument()
  expect(screen.getByText('Готово')).toBeInTheDocument()
  expect(screen.getByText(/Коронка, 36/)).toHaveTextContent(/Врач Пробный · 6.000 сом/)
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Не наша' })).toBeNull())
  expect(sent).toEqual([{ ours: true }])
})

test('Новая лаборатория: есть в Tish — одной кнопкой, без названия и номера; уже добавленных не предлагаем', async () => {
  const user = userEvent.setup()
  const lab: Schemas['LabView'] = { id: 31, name: 'Керамика Проба', archived: false, boardLink: false, notified: true }
  const saved = vi.fn()
  const codes: unknown[] = []
  server.use(
    http.get('*/api/labs/sites', () => HttpResponse.json([
      { code: 'kp', name: 'Керамика Проба', city: 'Ош', works: 3, added: false, test: false }, { code: 'da', name: 'Дент-Арт Проба', works: 1, added: true, test: false },
    ] satisfies Schemas['LabPageViewsCard'][])),
    http.post('*/api/labs/invite', async ({ request }) => { codes.push(await request.json()); return HttpResponse.json({ labId: 31, name: lab.name, added: true }) }),
    http.get('*/api/labs', () => HttpResponse.json([lab])),
  )
  render(<QueryClientProvider client={new QueryClient()}><LabForm onSaved={saved} /></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: '＋ Керамика Проба, Ош' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith(lab))
  expect(codes).toEqual([{ code: 'kp' }])
  expect(screen.queryByRole('button', { name: /Дент-Арт/ })).toBeNull()
})
