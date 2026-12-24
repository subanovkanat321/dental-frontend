import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Supply = Schemas['SupplyView']

beforeEach(() => {
  window.location.hash = '/stock'
})
afterEach(() => {
  window.location.hash = ''
})

const glove: Supply = { id: 1, name: 'Перчатки', unit: 'уп', quantity: 12, minQuantity: 3, low: false }
const anesthetic: Supply = { id: 2, name: 'Анестетик', unit: 'карп.', quantity: 2, minQuantity: 5, low: true, kind: 'MATERIAL' }
const brush: Supply = { id: 5, name: 'Щётка зубная', unit: 'шт', quantity: 8, minQuantity: 2, low: false, kind: 'GOODS', salePriceSom: 450, unitCostSom: 300 }
const paste: Supply = { id: 6, name: 'Паста', unit: 'шт', quantity: 1, minQuantity: 2, low: true, kind: 'GOODS' }

function backend(list: Supply[]) {
  const stock = list.map((s) => ({ ...s }))
  const created: unknown[] = []
  const updated: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/supplies', () => HttpResponse.json(stock)),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([])),
    http.post('*/api/supplies', async ({ request }) => {
      const body = (await request.json()) as Schemas['SupplyControllerCreate']
      created.push(body)
      const s: Supply = { id: 77, name: body.name, unit: body.unit, quantity: body.quantity ?? 0, minQuantity: body.minQuantity ?? 0, low: false, kind: body.kind }
      stock.push(s)
      return HttpResponse.json(s, { status: 201 })
    }),
    http.put('*/api/supplies/:id', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['SupplyControllerUpdate']
      updated.push(body)
      const s = stock.find((x) => x.id === Number(params.id))!
      s.kind = body.kind ?? s.kind
      return HttpResponse.json(s)
    }),
  )
  return { created, updated }
}

const names = (table: HTMLElement) => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)

test('вкладки «Материалы · N» и «Товары · N»: каждая — только свой вид; фильтр «заканчивается» и поиск — внутри вкладки', async () => {
  backend([glove, anesthetic, brush, paste])
  renderApp()
  const materials = await screen.findByRole('table', { name: 'Материалы' })
  expect(names(materials)).toEqual(['Анестетик', 'Перчатки'])
  const tabs = screen.getByRole('group', { name: 'Что на складе' })
  expect(within(tabs).getByRole('button', { name: 'Материалы · 2' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText(/Только заканчивается \(1\)/)).toBeInTheDocument()

  await userEvent.click(within(tabs).getByRole('button', { name: 'Товары · 2' }))
  const goods = await screen.findByRole('table', { name: 'Товары' })
  expect(names(goods)).toEqual(['Паста', 'Щётка зубная'])
  // Цена и наценка; без цены — «нет цены»; у товара нет «−1» (уходит продажей)
  expect(goods).toHaveTextContent('450 сом')
  expect(goods).toHaveTextContent('+150 сом · +50 %')
  expect(goods).toHaveTextContent('нет цены')
  expect(within(goods).queryByRole('button', { name: /Списать 1/ })).not.toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('Поиск товара'), 'щёт')
  expect(names(goods)).toEqual(['Щётка зубная'])
})

test('«＋ Новый товар» во вкладке «Товары» — вид GOODS сразу; в «Материалах» — MATERIAL', async () => {
  const { created } = backend([glove, brush])
  renderApp()
  await screen.findByRole('table', { name: 'Материалы' })
  await userEvent.click(screen.getByRole('button', { name: /^Товары · 1/ }))
  await userEvent.click(screen.getByRole('button', { name: '＋ Новый товар' }))
  const panel = screen.getByRole('complementary', { name: 'Новый товар' })
  await userEvent.type(within(panel).getByLabelText('Название'), 'Ирригатор')
  await userEvent.click(within(panel).getByRole('button', { name: 'Добавить' }))
  await waitForSlow(() => expect(created).toEqual([expect.objectContaining({ name: 'Ирригатор', kind: 'GOODS' })]))
})

test('карточка: «Материал / Товар» одним нажатием; цена продажи — только у товара', async () => {
  const { updated } = backend([glove, brush])
  renderApp()
  const table = await screen.findByRole('table', { name: 'Материалы' })
  await userEvent.click(within(table).getByRole('button', { name: 'Перчатки' }))
  const panel = screen.getByRole('complementary', { name: 'Материал' })
  expect(within(panel).queryByLabelText('Продажа пациентам')).not.toBeInTheDocument()
  await userEvent.click(within(within(panel).getByRole('group', { name: 'Вид' })).getByRole('button', { name: 'Товар' }))
  await waitForSlow(() => expect(updated).toEqual([{ name: 'Перчатки', unit: 'уп', minQuantity: 3, kind: 'GOODS' }]))
  // Позиция стала товаром — открыта вкладка «Товары», в карточке — цена продажи
  const card = await screen.findByRole('complementary', { name: 'Товар' })
  expect(within(card).getByLabelText('Продажа пациентам')).toHaveTextContent('без цены не продаётся')
  expect(screen.getByRole('button', { name: /^Товары · 2/ })).toHaveAttribute('aria-pressed', 'true')
})

test('остатки внесены, а списание выключено — подсказка руководителю включает его одним нажатием', async () => {
  const saved: unknown[] = []
  backend([glove])
  const view = (autoSpend: boolean): Schemas['StockSettingsView'] => ({ autoSpend, buyers: 'ADMIN_RECEPTION' })
  server.use(http.get('*/api/supplies/settings', () => HttpResponse.json(view(false))),
    http.put('*/api/supplies/settings', async ({ request }) => {
      saved.push(await request.json())
      return HttpResponse.json(view(true))
    }))
  renderApp()
  const hint = await screen.findByRole('complementary', { name: 'Подсказка: списывать материалы само' })
  await userEvent.setup().click(within(hint).getByRole('button', { name: 'Включить' }))
  await waitForSlow(() => expect(hint).not.toBeInTheDocument())
  expect(saved).toEqual([{ autoSpend: true }])
})
