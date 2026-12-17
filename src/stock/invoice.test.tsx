import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

// Сжатие фото — на холсте браузера, в jsdom его нет: отдаём файл как есть
vi.mock('../medical/thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

/**
 * «📷 Приход по накладной»: черновик от ИИ (сервер подменён MSW) — позиции сопоставлены со складом («На складе», «Похоже
 * на»), правка количества и суммы, новый материал, снятая галочка, поставщик из накладной и «Оформить приход».
 * Накладная и поставщик вымышленные.
 */
type Supply = Schemas['SupplyView']

const gloves: Supply = { id: 1, name: 'Перчатки нитрил', unit: 'уп', quantity: 2, minQuantity: 1, low: false }
const anesthetic: Supply = { id: 2, name: 'Убистезин форте', unit: 'шт', quantity: 5, minQuantity: 2, low: false }

const draft: Schemas['InvoicePhotosDraft'] = {
  supplierName: 'ОсОО Дентал Маркет', deliveredOn: '2026-12-15', totalSom: 7350, files: 1, pages: 1, cut: false,
  rows: [
    { name: 'Перчатки нитрил', quantity: 3, unit: 'уп', priceSom: 450, sumSom: 1350,
      match: { id: 1, name: 'Перчатки нитрил', unit: 'уп', quantity: 2, kind: 'MATERIAL', exact: true } },
    { name: 'Ubistesin forte 4%', quantity: 1, unit: 'уп', priceSom: 5000, sumSom: 5000,
      match: { id: 2, name: 'Убистезин форте', unit: 'шт', quantity: 5, kind: 'MATERIAL', exact: false } },
    { name: 'Матрицы металлические', quantity: 20, unit: 'шт', priceSom: 50, sumSom: 1000 },
    { name: 'Доставка', quantity: 1, unit: 'шт', priceSom: 300, sumSom: 300 },
  ],
}

beforeEach(() => {
  window.location.hash = '/stock'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/supplies', () => HttpResponse.json([gloves, anesthetic])),
    http.get('*/api/suppliers', () => HttpResponse.json([{ id: 9, name: 'Склад Бишкек', archived: false }] satisfies Schemas['PurchaseViewsSupplierView'][])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('приход по накладной: сопоставление, правка, новый материал и «Оформить приход»', async () => {
  const user = userEvent.setup()
  let saved: Schemas['InvoiceControllerSave'] | null = null
  server.use(
    http.post('*/api/supplies/invoice', () => HttpResponse.json(draft)),
    http.post('*/api/supplies/invoice/save', async ({ request }) => {
      saved = await request.json() as Schemas['InvoiceControllerSave']
      return HttpResponse.json({ lines: 3, created: 1, costSom: 6750, summary: 'x' } satisfies Schemas['InvoicePhotosReceived'])
    }),
  )
  renderApp()
  await user.click(await waitForSlow(() => screen.findByRole('button', { name: '📷 Приход по накладной' })))
  const panel = await screen.findByRole('complementary', { name: 'Приход по накладной' })
  await user.upload(within(panel).getByLabelText('Фото или PDF накладной'), new File(['x'], 'накладная.jpg', { type: 'image/jpeg' }))
  const list = await within(panel).findByRole('list', { name: 'Позиции накладной' })

  expect(within(list).getByText('На складе: «Перчатки нитрил», сейчас 2 уп')).toBeInTheDocument()
  expect(within(list).getByText(/Похоже на «Убистезин форте»/)).toBeInTheDocument()
  // В накладной упаковка, на складе штуки — подсказка; вписали 50 шт
  expect(within(list).getByText('В накладной — уп, на складе — шт: впишите количество в «шт»')).toBeInTheDocument()
  const qty = within(list).getByRole('spinbutton', { name: 'Количество: Ubistesin forte 4%' })
  await user.clear(qty)
  await user.type(qty, '50')
  expect(within(list).getByText(/100 сом за ед\./)).toBeInTheDocument()

  // Новый материал — название правится; «Доставку» не принимаем
  const name = within(list).getByRole('textbox', { name: 'Название: Матрицы металлические' })
  await user.clear(name)
  await user.type(name, 'Матрицы')
  await user.click(within(list).getByRole('checkbox', { name: 'Принять: Доставка' }))
  expect(within(panel).getByText(/Сумма отмеченных: 7\s350 сом · итог накладной: 7\s350 сом/)).toBeInTheDocument()

  // Пустое количество — оформить нельзя
  await user.clear(qty)
  expect(within(panel).getByRole('button', { name: 'Оформить приход (3)' })).toBeDisabled()
  await user.type(qty, '50')

  expect(within(panel).getByRole('combobox', { name: 'Поставщик' })).toHaveTextContent('ОсОО Дентал Маркет (добавить в поставщики)')
  await user.click(within(panel).getByRole('button', { name: 'Оформить приход (3)' }))
  expect(await within(panel).findByText(/Приход оформлен: позиций — 3, новых на складе — 1, на сумму 6\s750 сом/)).toBeInTheDocument()
  expect(saved).toEqual({
    deliveredOn: '2026-12-15',
    supplierName: 'ОсОО Дентал Маркет',
    items: [
      { supplyId: 1, quantity: 3, costSom: 1350 },
      { supplyId: 2, quantity: 50, costSom: 5000 },
      { name: 'Матрицы', unit: 'шт', kind: 'MATERIAL', quantity: 20, costSom: 1000 },
    ],
  })
})

test('приход по накладной: другой материал и поставщик из списка; без ключа ИИ — текст сервера', async () => {
  const user = userEvent.setup()
  let saved: Schemas['InvoiceControllerSave'] | null = null
  let calls = 0
  server.use(
    http.post('*/api/supplies/invoice', () => {
      calls++
      return calls === 1
        ? HttpResponse.json({ status: 409, code: 'ai-unavailable', detail: 'ИИ не подключён на сервере — оформите приход вручную' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
        : HttpResponse.json({ ...draft, rows: draft.rows!.slice(2, 3) })
    }),
    http.post('*/api/supplies/invoice/save', async ({ request }) => {
      saved = await request.json() as Schemas['InvoiceControllerSave']
      return HttpResponse.json({ lines: 1, created: 0, costSom: 1000, summary: 'x' } satisfies Schemas['InvoicePhotosReceived'])
    }),
  )
  renderApp()
  await user.click(await waitForSlow(() => screen.findByRole('button', { name: '📷 Приход по накладной' })))
  const panel = await screen.findByRole('complementary', { name: 'Приход по накладной' })
  const input = within(panel).getByLabelText('Фото или PDF накладной')
  await user.upload(input, new File(['x'], 'накладная.jpg', { type: 'image/jpeg' }))
  expect(await within(panel).findByRole('alert')).toHaveTextContent('ИИ не подключён на сервере')
  await user.upload(input, new File(['x'], 'накладная.jpg', { type: 'image/jpeg' }))
  const list = await within(panel).findByRole('list', { name: 'Позиции накладной' })
  await choose(within(list).getByRole('combobox', { name: 'Куда: Матрицы металлические' }), 'Перчатки нитрил')
  await choose(within(panel).getByRole('combobox', { name: 'Поставщик' }), 'Склад Бишкек')
  await user.click(within(panel).getByRole('button', { name: 'Оформить приход (1)' }))
  expect(await within(panel).findByText(/Приход оформлен: позиций — 1/)).toBeInTheDocument()
  expect(saved).toEqual({ deliveredOn: '2026-12-15', supplierId: 9, items: [{ supplyId: 1, quantity: 20, costSom: 1000 }] })
})

test('приход по накладной: ассистенту кнопки нет — в накладной деньги', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, doctorId: undefined, assistantOf: [{ id: 1, fullName: 'Айгерим Садыкова' }] })))
  renderApp()
  expect(await waitForSlow(() => screen.findByRole('table', { name: 'Материалы' }))).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '📷 Приход по накладной' })).not.toBeInTheDocument()
})
