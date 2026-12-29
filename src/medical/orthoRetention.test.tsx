import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { OrthoRetentionSection } from './OrthoRetention'

type View = Schemas['OrthoRetentionView']
const view: View = { retention: { removedOn: '2026-08-05', upper: 'BONDED', checks: [
  { months: 1, day: '2026-09-05', done: true }, { months: 3, day: '2026-11-05', done: false },
  { months: 6, day: '2027-02-05', done: false }, { months: 12, day: '2027-08-05', done: false }] } }

const show = (readOnly = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <OrthoRetentionSection patientId={7} readOnly={readOnly} />
  </QueryClientProvider>)

test('сняли брекеты: дата и ретейнеры уходят на сервер, видны четыре контроля', async () => {
  const sent: unknown[] = []
  server.use(http.put('*/api/patients/7/ortho/retention', async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(view) }))
  const user = userEvent.setup()
  show()
  await user.click(await screen.findByRole('button', { name: 'Сняли брекеты' }))
  const top = within(screen.getByRole('group', { name: 'Ретейнер сверху' }))
  await user.click(top.getByRole('button', { name: 'Капа' }))
  await user.click(top.getByRole('button', { name: 'Несъёмный' }))
  const low = within(screen.getByRole('group', { name: 'Ретейнер снизу' })).getByRole('button', { name: 'Пластинка' })
  await user.click(low)
  await user.click(low)
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  const checks = within(await screen.findByRole('list', { name: 'Контроль' })).getAllByRole('listitem')
  expect(checks.map((c) => c.textContent)).toEqual(['1 мес.✓ был', '3 мес.пора', '6 мес.05.02.2027', '12 мес.05.08.2027'])
  expect(sent).toEqual([{ removedOn: '2026-11-11', upper: 'BONDED' }])
})

test('только просмотр: контроль виден, кнопок нет', async () => {
  server.use(http.get('*/api/patients/7/ortho/retention', () => HttpResponse.json(view)))
  show(true)
  expect(await screen.findByText('Ретейнер: верх — несъёмный, низ — нет')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
