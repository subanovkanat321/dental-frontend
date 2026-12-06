import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { SupplierOrderPage } from './SupplierOrderPage'

/** Заказ поставщику по ссылке /o#<секрет> (V337 бэкенда). Клиника, адрес и поставщик вымышленные. */
const TOKEN = 'o'.repeat(43)
type Page = Schemas['SupplierOrderViewsPage']

const page: Page = {
  state: 'OPEN', clinicName: 'Стоматология «Тест»', clinicAddress: 'ул. Тестовая, 1', clinicPhone: '996312000111', number: 12,
  sentAt: '2026-12-06T04:00:00Z', note: 'после 14:00', expiresAt: '2027-02-04T04:00:00Z',
  items: [
    { id: 501, name: 'Адгезив (бонд)', unit: 'шт', quantity: 10, outOfStock: false },
    { id: 502, name: 'Перчатки M', unit: 'уп', quantity: 3, outOfStock: false },
  ],
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

function backend(start: Page) {
  const sent: { body: unknown; web: string | null }[] = []
  server.use(
    http.get(`*/web/o/${TOKEN}`, () => HttpResponse.json(start)),
    http.patch(`*/web/o/${TOKEN}`, async ({ request }) => {
      const body = await request.json() as Schemas['SupplierOrderViewsUpdate']
      sent.push({ body, web: request.headers.get('X-Dental-Web') })
      return HttpResponse.json({
        ...start, status: body.status ?? start.status, eta: body.eta, comment: body.comment, updatedAt: '2026-12-06T08:20:00Z',
        items: start.items.map((i) => {
          const m = body.items?.find((x) => x.id === i.id)
          return m ? { ...i, priceSom: m.priceSom, outOfStock: Boolean(m.outOfStock) } : i
        }),
      } satisfies Page)
    }),
  )
  return sent
}

test('/o#<секрет>: заказ без входа — клиника, адрес, телефон клиники, позиции, комментарий', async () => {
  window.history.replaceState(null, '', `/o#${TOKEN}`)
  backend(page)
  render(<SupplierOrderPage />)
  expect(await screen.findByRole('heading', { name: /Заказ № 12/ })).toHaveTextContent('от 6 декабря')
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
  expect(screen.getByText('ул. Тестовая, 1')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Позвонить в клинику/ })).toHaveAttribute('href', 'tel:+996312000111')
  expect(screen.getByRole('region', { name: 'Комментарий клиники' })).toHaveTextContent('после 14:00')
  const items = screen.getByRole('region', { name: 'Позиции' })
  expect(items).toHaveTextContent('Адгезив (бонд) — 10 шт')
  // Количество — только текстом: поставщик его не меняет
  expect(within(items).queryByRole('spinbutton', { name: /Количество/ })).toBeNull()
  expect(screen.getByRole('link', { name: 'Принимайте заказы клиник в Tish — бесплатно' })).toHaveAttribute('href', '/')
})

test('«Принял» с ценой и «нет в наличии» — сохраняется сразу, с заголовком сайта', async () => {
  window.history.replaceState(null, '', `/o#${TOKEN}`)
  const sent = backend(page)
  render(<SupplierOrderPage />)
  await userEvent.type(await screen.findByLabelText('Цена за шт, сом: Адгезив (бонд)'), '450')
  await userEvent.click(screen.getByRole('button', { name: 'Нет в наличии: Перчатки M' }))
  expect(screen.getByRole('region', { name: 'Позиции' })).toHaveTextContent('Итого по вашим ценам: 4 500 сом')
  await userEvent.click(screen.getByRole('button', { name: 'Принял' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ web: '1', body: { status: 'ACCEPTED', eta: null, comment: null, items: [
    { id: 501, priceSom: 450, outOfStock: false }, { id: 502, priceSom: null, outOfStock: true },
  ] } })
  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено — клиника видит.')
  expect(screen.getByRole('button', { name: 'Принял' })).toHaveAttribute('aria-pressed', 'true')
})

test('срок «Завтра» и комментарий — «Сохранить»; по-кыргызски', async () => {
  window.history.replaceState(null, '', `/o#${TOKEN}`)
  const sent = backend({ ...page, status: 'ACCEPTED' })
  render(<SupplierOrderPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('heading', { name: /Буйрутма № 12/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Эртең' }))
  await userEvent.type(screen.getByLabelText('Клиникага комментарийиңиз'), 'Түштөн кийин')
  await userEvent.click(screen.getByRole('button', { name: 'Сактоо' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  const body = sent[0]!.body as Schemas['SupplierOrderViewsUpdate']
  expect(body.status).toBeNull()
  expect(body.eta).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(body.comment).toBe('Түштөн кийин')
})

test('отменённый клиникой — «Заказ отменён клиникой», отмечать нечего; устаревшая ссылка — «Ссылка устарела»', async () => {
  window.history.replaceState(null, '', `/o#${TOKEN}`)
  backend({ ...page, state: 'CANCELLED', items: [], clinicAddress: undefined, note: undefined })
  const { unmount } = render(<SupplierOrderPage />)
  expect(await screen.findByRole('heading', { name: 'Заказ отменён клиникой' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Принял' })).toBeNull()
  unmount()
  server.use(http.get(`*/web/o/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<SupplierOrderPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела')
})
