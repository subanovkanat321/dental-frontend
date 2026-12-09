import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { addDays, todayIn } from '../lib/time'
import { waitForSlow } from '../test/wait'
import { expiryOf } from './expiry'

type Supply = Schemas['SupplyView']

beforeEach(() => { window.location.hash = '/stock' })
afterEach(() => { window.location.hash = '' })

const today = todayIn()

test('«годен до» словами: просрочен, сегодня, через N дней (до 30 — в фильтр), дальше — дата', () => {
  expect(expiryOf(addDays(today, -1), today)).toEqual({ text: 'просрочен', tone: 'bad', soon: true })
  expect(expiryOf(today, today)?.text).toBe('истекает сегодня')
  expect(expiryOf(addDays(today, 1), today)?.text).toBe('истекает через 1 день')
  expect(expiryOf(addDays(today, 12), today)?.text).toBe('истекает через 12 дней')
  expect(expiryOf(addDays(today, 22), today)?.text).toBe('истекает через 22 дня')
  expect(expiryOf(addDays(today, 31), today)).toMatchObject({ tone: 'hint', soon: false })
  expect(expiryOf(undefined, today)).toBeNull()
})

test('склад: «просрочен» / «истекает через N дней» под названием, фильтр «Срок годности»; срок у поставки и в карточке', async () => {
  const stock: Supply[] = [
    { id: 1, name: 'Перчатки', unit: 'уп', quantity: 12, minQuantity: 3, low: false },
    { id: 2, name: 'Анестетик', unit: 'карп.', quantity: 8, minQuantity: 5, low: false, expiresOn: addDays(today, 10) },
    { id: 3, name: 'Гель', unit: 'шт', quantity: 2, minQuantity: 1, low: false, expiresOn: addDays(today, -2) },
    { id: 4, name: 'Композит', unit: 'шт', quantity: 4, minQuantity: 1, low: false, expiresOn: addDays(today, 200) },
  ]
  const moves: unknown[] = []
  const expiries: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/supplies', () => HttpResponse.json(stock)),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([
      { delta: 8, reason: 'DELIVERY', createdAt: '2026-10-20T05:00:00Z', expiresOn: addDays(today, 10) },
    ])),
    http.post('*/api/supplies/:id/move', async ({ request, params }) => {
      moves.push(await request.json())
      return HttpResponse.json(stock.find((s) => s.id === Number(params.id)))
    }),
    http.put('*/api/supplies/:id/expiry', async ({ request, params }) => {
      const body = (await request.json()) as { expiresOn?: string }
      expiries.push(body)
      const s = stock.find((x) => x.id === Number(params.id))!
      s.expiresOn = body.expiresOn
      return HttpResponse.json(s)
    }),
  )
  renderApp()
  const table = await screen.findByRole('table', { name: 'Материалы' })
  expect(within(table).getByRole('row', { name: /Анестетик/ })).toHaveTextContent('истекает через 10 дней')
  expect(within(table).getByRole('row', { name: /Гель/ })).toHaveTextContent('просрочен')
  // Далёкий срок в списке не шумит
  expect(within(table).getByRole('row', { name: /Композит/ })).not.toHaveTextContent('годен')

  await userEvent.click(screen.getByLabelText(/Срок годности \(2\)/))
  const names = within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)
  expect(names).toEqual([expect.stringContaining('Анестетик'), expect.stringContaining('Гель')])

  // Карточка: срок, история с «годен до», поставка со сроком
  await userEvent.click(within(table).getByRole('button', { name: 'Анестетик' }))
  const panel = await screen.findByRole('complementary', { name: 'Материал' })
  expect(panel).toHaveTextContent(/Годен до \d\d\.\d\d\.\d{4} — истекает через 10 дней/)
  expect(await within(panel).findByText(/годен до \d\d\.\d\d\.\d{4}/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Пришла поставка' }))
  expect(within(panel).getByText('Годен до — необязательно')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Принять поставку' }))
  await waitForSlow(() => expect(moves).toEqual([expect.objectContaining({ delta: 1, reason: 'DELIVERY' })]))

  // Снять срок вручную
  await userEvent.click(within(panel).getByRole('button', { name: 'Изменить срок годности' }))
  const form = within(panel).getByRole('form', { name: 'Срок годности' })
  await userEvent.click(within(form).getByRole('button', { name: 'Снять срок' }))
  await waitForSlow(() => expect(expiries).toEqual([{}]))
})
