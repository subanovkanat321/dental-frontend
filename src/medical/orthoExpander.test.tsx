import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { OrthoExpanderSection } from './OrthoExpander'

type Expander = Schemas['OrthoExpandersExpander']
const scheme: Expander = { id: 1, startedOn: '2026-11-01', perDay: 2, total: 28, mmPerTurn: 0.25, done: 12, today: 0, behind: 3,
  days: [{ day: '2026-11-10', turns: 2 }] }

const show = (readOnly = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <OrthoExpanderSection patientId={7} readOnly={readOnly} />
  </QueryClientProvider>)

test('назначить: раз в день, всего и мм; считается срок', async () => {
  const sent: Schemas['OrthoExpandersExpanderRequest'][] = []
  server.use(http.put('*/api/patients/7/ortho/expander', async ({ request }) => {
    sent.push((await request.json()) as Schemas['OrthoExpandersExpanderRequest'])
    return HttpResponse.json({ expander: { ...scheme, done: 0, behind: 0, days: [] } } satisfies Schemas['OrthoExpandersView'])
  }))
  const user = userEvent.setup()
  show()
  await user.click(await screen.findByRole('button', { name: '＋ Расширитель' }))
  const sheet = screen.getByRole('dialog', { name: 'Расширитель' })
  await user.click(within(sheet).getByRole('button', { name: '2' }))
  await user.type(within(sheet).getByLabelText('Всего поворотов'), '28')
  expect(within(sheet).getByRole('status')).toHaveTextContent('Расширение ≈ 7 мм за 14 дней')
  await user.click(within(sheet).getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Сделано 0 из 28')).toBeInTheDocument()
  expect(screen.getByText(/Отметок от пациента пока нет/)).toBeInTheDocument()
  expect(sent).toEqual([{ startedOn: '2026-11-11', perDay: 2, total: 28, mmPerTurn: 0.25 }])
})

test('видно отставание; число поворотов отправляется, только если врач его поправил', async () => {
  const sent: Schemas['OrthoExpandersExpanderRequest'][] = []
  server.use(
    http.get('*/api/patients/7/ortho/expander', () => HttpResponse.json({ expander: scheme } satisfies Schemas['OrthoExpandersView'])),
    http.put('*/api/patients/7/ortho/expander', async ({ request }) => {
      sent.push((await request.json()) as Schemas['OrthoExpandersExpanderRequest'])
      return HttpResponse.json({ expander: scheme } satisfies Schemas['OrthoExpandersView'])
    }))
  const user = userEvent.setup()
  show()
  expect(await screen.findByText(/Отстают от схемы на 3 поворота/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Изменить' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('button', { name: 'Изменить' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Изменить' }))
  await user.clear(screen.getByLabelText(/Уже сделано/))
  await user.type(screen.getByLabelText(/Уже сделано/), '15')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await screen.findByRole('button', { name: 'Изменить' })
  expect(sent.map((b) => b.done)).toEqual([undefined, 15])
})

test('ассистент: без кнопок, а если расширителя нет — раздела нет', async () => {
  server.use(http.get('*/api/patients/7/ortho/expander', () => HttpResponse.json({ expander: scheme } satisfies Schemas['OrthoExpandersView'])))
  show(true)
  expect(await screen.findByText('Сделано 12 из 28')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
