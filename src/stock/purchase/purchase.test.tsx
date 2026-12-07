import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { readDeepLink } from '../../lib/deepLink'
import { findSub, me, renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

type List = Schemas['PurchaseViewsPurchaseList']
type Item = Schemas['PurchaseViewsDraftItem']

afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

// Поставщики и материалы вымышленные; пациентов в «Заказе» нет вовсе
const dent: Schemas['PurchaseViewsSupplierView'] = { id: 7, name: 'Дент-Маркет', phone: '996555111222', note: 'доставка в тот же день', archived: false }
const composite: Item = { supplyId: 11, name: 'Композит Filtek A2', unit: 'шт', quantity: 1, minQuantity: 2, low: true, wanted: false, usedMonth: 6,
  suggested: 7, toOrder: 7, lastPriceSom: 300 }
const gloves: Item = { supplyId: 12, name: 'Перчатки M', unit: 'уп', quantity: 3, minQuantity: 2, low: false, wanted: true, usedMonth: 0,
  suggested: 1, toOrder: 2, orderQuantity: 2 }
const message = 'Здравствуйте! Заказ от «Стоматология «Тест»»:\n• Композит Filtek A2 — 7 шт\n• Перчатки M — 2 уп\nДоставка: ул. Тестовая, 1. Спасибо!'
const draft: List = {
  count: 3,
  groups: [
    { supplierId: 7, supplierName: 'Дент-Маркет', supplierPhone: '996555111222', supplierWhatsapp: '996555111222', supplierNote: 'доставка в тот же день', items: [composite, gloves], message },
    { items: [{ ...composite, supplyId: 13, name: 'Иглы карпульные', toOrder: 3, suggested: 3, lastPriceSom: undefined }] },
  ],
  orders: [],
}
const sentOrder: Schemas['PurchaseViewsOrderView'] = {
  id: 40, supplierId: 7, supplierName: 'Дент-Маркет', supplierPhone: '996555111222', status: 'SENT', sentAt: '2026-11-10T04:00:00Z', number: 12,
  items: [
    { id: 401, supplyId: 11, name: 'Композит Filtek A2', unit: 'шт', quantity: 5, lastPriceSom: 300, outOfStock: false },
    { id: 402, supplyId: 12, name: 'Перчатки M', unit: 'уп', quantity: 2, outOfStock: false },
  ],
}

function backend(list: List) {
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/purchases', () => HttpResponse.json(list)),
    http.get('*/api/purchases/count', () => HttpResponse.json({ count: list.count } satisfies Schemas['PurchaseViewsCount'])),
    http.get('*/api/suppliers', () => HttpResponse.json([dent])),
    http.put('*/api/supplies/:id/order', async ({ params, request }) => {
      calls.push({ path: `order ${params.id}`, body: await request.json() })
      return HttpResponse.json({ id: Number(params.id), name: 'x', unit: 'шт', quantity: 1, minQuantity: 2, low: true, orderWanted: false } satisfies Schemas['SupplyView'])
    }),
    http.post('*/api/purchases', async ({ request }) => {
      const body = await request.json() as Schemas['PurchaseViewsSend']
      calls.push({ path: 'send', body })
      // Текст — как у сервера: из присланных позиций и количеств
      const lines = (body.items ?? []).map((it) => {
        const item = list.groups.flatMap((g) => g.items).find((x) => x.supplyId === it.supplyId)
        return `• ${item?.name ?? `материал ${it.supplyId}`} — ${it.quantity} ${item?.unit ?? 'шт'}`
      })
      const text = `Здравствуйте! Заказ от «Стоматология «Тест»»:\n${lines.join('\n')}\nДоставка: ул. Тестовая, 1. Спасибо!`
      return HttpResponse.json({ order: sentOrder, text } satisfies Schemas['PurchaseViewsSent'], { status: 201 })
    }),
    http.post('*/api/purchases/:id/link', ({ params }) => {
      calls.push({ path: `link ${params.id}` })
      return HttpResponse.json({ url: 'https://tish.kg/o#' + 'a'.repeat(43), expiresAt: '2027-01-09T04:00:00Z',
        text: `${message}\n\nЗаказ № 12 — посмотреть и отметить: https://tish.kg/o#${'a'.repeat(43)}` } satisfies Schemas['PurchaseViewsLink'])
    }),
    http.post('*/api/purchases/:id/receive', async ({ params, request }) => {
      calls.push({ path: `receive ${params.id}`, body: await request.json() })
      return HttpResponse.json({ ...sentOrder, status: 'RECEIVED' } satisfies Schemas['PurchaseViewsOrderView'])
    }),
  )
  return calls
}

test('ссылка утреннего «Пора заказать» ведёт в «Склад → Заказ»', () => {
  expect(readDeepLink('?screen=purchase')).toEqual({ page: 'stock', tab: 'purchase' })
  expect(readDeepLink('?screen=purchase&doctor=2')).toEqual({ page: 'stock', tab: 'purchase' })
})

test('«Склад → Заказ»: по поставщикам, число у подраздела, «Отправить в WhatsApp» — готовый текст', async () => {
  window.location.hash = '/stock'
  const calls = backend(draft)
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  // Число у подраздела — позиций к заказу
  await userEvent.click(await findSub('Заказ · 3'))

  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(group).toHaveTextContent('доставка в тот же день')
  expect(group).toHaveTextContent('осталось 1 шт · мин. 2за месяц ушло 6 · прошлая цена 300 сом/шт')
  expect(group).toHaveTextContent('2 поз.≈ 2 100 сом')
  expect(within(group).getByLabelText('Сколько заказать: Композит Filtek A2')).toHaveValue('7')
  expect(group).toHaveTextContent('осталось 3 уп · мин. 2 · вручную')
  // Без поставщика — выбрать «где берём», отправить нельзя
  const none = screen.getByRole('region', { name: 'Без поставщика' })
  expect(within(none).getByRole('combobox', { name: 'Поставщик: Иглы карпульные' })).toBeInTheDocument()
  expect(within(none).queryByRole('button', { name: /^Отправить в WhatsApp/ })).toBeNull()

  await userEvent.click(within(group).getByRole('button', { name: /^Отправить в WhatsApp/ }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'send', body: { supplierId: 7, items: [{ supplyId: 11, quantity: 7 }, { supplyId: 12, quantity: 2 }] } }))
  await waitForSlow(() => expect(open).toHaveBeenCalled())
  const url = decodeURIComponent(String(open.mock.calls[0]![0]))
  expect(url).toContain('996555111222')
  expect(url).toContain('• Композит Filtek A2 — 7 шт')
  expect(url).toContain('Доставка: ул. Тестовая, 1. Спасибо!')
})

test('WhatsApp поставщика на другом номере — заказ уходит туда, в заголовке телефон', async () => {
  window.location.hash = '/stock/purchase'
  backend({ ...draft, groups: [{ ...draft.groups[0]!, supplierWhatsapp: '996700222333' }] })
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(group).toHaveTextContent('+996 555 111 222')
  await userEvent.click(within(group).getByRole('button', { name: /^Отправить в WhatsApp/ }))
  await waitForSlow(() => expect(open).toHaveBeenCalled())
  const url = String(open.mock.calls[0]![0])
  expect(url).toContain('phone=996700222333')
  expect(url).not.toContain('996555111222')
})

test('количество можно поправить: сохраняется своё, 0 — не заказываем', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend(draft)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  const field = within(group).getByLabelText('Сколько заказать: Композит Filtek A2')
  await userEvent.clear(field)
  await userEvent.type(field, '4{Enter}')
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 11', body: { supplierId: 7, wanted: false, quantity: 4 } }))

  await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Перчатки M' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Как предложено: 1' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 12', body: { supplierId: 7, wanted: true } }))
})

test('«Пришло»: по позициям, своё количество и цена — сумма за позицию', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend({ count: 0, groups: [], orders: [sentOrder] })
  renderApp()
  const waiting = await screen.findByRole('region', { name: 'Отправлено — ждём' })
  const card = within(waiting).getByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(card).toHaveTextContent('«Дент-Маркет» · № 12')
  expect(card).toHaveTextContent('отправлен 10 ноября')
  expect(within(card).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Композит Filtek A25 шт', 'Перчатки M2 уп'])
  await userEvent.click(within(waiting).getByRole('button', { name: 'Пришло: Дент-Маркет' }))

  const dialog = await screen.findByRole('dialog', { name: 'Пришло: «Дент-Маркет»' })
  // Пришло 4 композита (по прошлой цене 300), перчаток не было
  const composite = within(dialog).getByLabelText('Пришло: Композит Filtek A2')
  expect(composite).toHaveValue(5)
  await userEvent.clear(composite)
  await userEvent.type(composite, '4')
  await userEvent.clear(within(dialog).getByLabelText('Пришло: Перчатки M'))
  await userEvent.type(within(dialog).getByLabelText('Пришло: Перчатки M'), '0')
  expect(dialog).toHaveTextContent('Итого: 1 200 сом')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Принять на склад' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'receive 40', body: { items: [
    { itemId: 401, received: 4, costSom: 1200 }, { itemId: 402, received: 0 },
  ] } }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('поставщик отметил «Доставлено» по ссылке: статус в списке, «Принять на склад» — цены поставщика, «нет в наличии» — 0', async () => {
  window.location.hash = '/stock/purchase'
  const delivered: Schemas['PurchaseViewsOrderView'] = {
    ...sentOrder, supplierStatus: 'DELIVERED', supplierEta: '2026-11-12', supplierComment: 'Перчаток нет, будут через неделю',
    supplierAt: '2026-11-11T08:20:00Z',
    items: [{ ...sentOrder.items[0]!, supplierPriceSom: 320 }, { ...sentOrder.items[1]!, outOfStock: true }],
  }
  const calls = backend({ count: 0, groups: [], orders: [delivered] })
  renderApp()
  const waiting = await screen.findByRole('region', { name: 'Отправлено — ждём' })
  expect(waiting).toHaveTextContent('«Дент-Маркет» · № 12')
  expect(within(waiting).getByText('Доставлено')).toHaveClass('purchase-status', 'is-delivered')
  expect(waiting).toHaveTextContent('Поставщик: срок 12 ноября · отметил 11 ноября, 14:20')
  expect(waiting).toHaveTextContent('Перчатки Mнет в наличии2 уп')
  expect(waiting).toHaveTextContent('«Перчаток нет, будут через неделю»')
  await userEvent.click(within(waiting).getByRole('button', { name: 'Принять на склад: Дент-Маркет' }))

  const dialog = await screen.findByRole('dialog', { name: 'Принять на склад: «Дент-Маркет»' })
  expect(dialog).toHaveTextContent('«Перчаток нет, будут через неделю»')
  expect(within(dialog).getByLabelText('Пришло: Композит Filtek A2')).toHaveValue(5)
  expect(within(dialog).getByLabelText('Цена: Композит Filtek A2')).toHaveValue(320)
  expect(within(dialog).getByLabelText('Пришло: Перчатки M')).toHaveValue(0)
  expect(dialog).toHaveTextContent('нет в наличии')
  expect(dialog).toHaveTextContent('Итого: 1 600 сом')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Принять на склад' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'receive 40', body: { items: [
    { itemId: 401, received: 5, costSom: 1600 }, { itemId: 402, received: 0 },
  ] } }))
})

test('«⋯ → Ссылка для поставщика»: новая ссылка и письмо с ней — скопировать или в WhatsApp', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend({ count: 0, groups: [], orders: [sentOrder] })
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  const waiting = await screen.findByRole('region', { name: 'Отправлено — ждём' })
  await userEvent.click(within(waiting).getByRole('button', { name: 'Ещё: заказ у Дент-Маркет' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Ссылка для поставщика' }))
  const dialog = await screen.findByRole('dialog', { name: 'Ссылка для «Дент-Маркет»' })
  await waitForSlow(() => expect(dialog).toHaveTextContent('Заказ № 12 — посмотреть и отметить: https://tish.kg/o#'))
  expect(calls).toContainEqual({ path: 'link 40' })
  await userEvent.click(within(dialog).getByRole('button', { name: /^Отправить в WhatsApp/ }))
  await waitForSlow(() => expect(open).toHaveBeenCalled())
  expect(decodeURIComponent(String(open.mock.calls[0]![0]))).toContain('Заказ № 12 — посмотреть и отметить')
})

test('комментарий поставщику уходит с заказом и виден в тексте; под текстом — про ссылку', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend(draft)
  vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  await userEvent.click(within(group).getByRole('button', { name: '＋ Комментарий' }))
  await userEvent.type(within(group).getByLabelText('Комментарий поставщику'), 'после 14:00')
  await userEvent.click(within(group).getByRole('button', { name: /Текст заказа/ }))
  expect(group).toHaveTextContent('Комментарий: после 14:00')
  expect(group).toHaveTextContent('Заказ № … — посмотреть и отметить: ссылка появится при отправке')
  await userEvent.click(within(group).getByRole('button', { name: /^Отправить в WhatsApp/ }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'send', body: {
    supplierId: 7, items: [{ supplyId: 11, quantity: 7 }, { supplyId: 12, quantity: 2 }], note: 'после 14:00',
  } }))
})

test('карточка материала: где берём и цены у поставщиков — дешевле сверху', async () => {
  window.location.hash = '/stock'
  backend({ count: 0, groups: [], orders: [] })
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([{ id: 11, name: 'Композит Filtek A2', unit: 'шт', quantity: 5, minQuantity: 2, low: false,
      orderWanted: false, supplierId: 7, supplierName: 'Дент-Маркет' }] satisfies Schemas['SupplyView'][])),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([])),
    http.get('*/api/supplies/:id/prices', () => HttpResponse.json({
      suppliers: [
        { supplierId: 8, supplierName: 'Медсклад', priceSom: 280, day: '2026-10-02', deliveries: 1 },
        { supplierId: 7, supplierName: 'Дент-Маркет', priceSom: 300, day: '2026-11-10', deliveries: 3 },
      ],
      entries: [],
    } satisfies Schemas['PurchaseViewsPriceHistory'])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Композит Filtek A2' }))
  const panel = screen.getByRole('complementary', { name: 'Материал' })
  await userEvent.click(within(panel).getByRole('button', { name: /Заказ и цены/ }))
  const prices = await within(panel).findByRole('region', { name: 'Цены у поставщиков' })
  const rows = within(prices).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Медсклад · 2 октября280 сом/шт')
  expect(within(rows[0]!).getByText('280 сом/шт')).toHaveClass('cheapest')
  expect(rows[1]).toHaveTextContent('Дент-Маркет · 10 ноября300 сом/шт')
})

test('«Поставщики»: закрыть — ✕ в шапке; одно поле номера, WhatsApp на другом — по ссылке', async () => {
  window.location.hash = '/stock'
  backend(draft)
  const saved: unknown[] = []
  server.use(http.post('*/api/suppliers', async ({ request }) => {
    saved.push(await request.json())
    return HttpResponse.json({ id: 8, name: 'Мед-Склад', phone: '996700000001', archived: false } satisfies Schemas['PurchaseViewsSupplierView'], { status: 201 })
  }))
  renderApp()
  await userEvent.click(await findSub('Заказ · 3'))
  await userEvent.click(await screen.findByRole('button', { name: 'Поставщики' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поставщики' })
  // Закрыть — ✕ в шапке листа, «Готово» текстом больше нет
  expect(within(dialog).getByRole('button', { name: 'Закрыть' })).toHaveClass('x-btn')
  expect(within(dialog).queryByRole('button', { name: 'Готово' })).toBeNull()
  // Номер в списке — как везде в приложении: «+996 555 111 222»
  expect(dialog).toHaveTextContent('+996 555 111 222 · доставка в тот же день')

  await userEvent.click(within(dialog).getByRole('button', { name: '＋ Поставщик' }))
  const form = within(dialog).getByRole('group', { name: 'Новый поставщик' })
  await userEvent.type(within(form).getByLabelText('Название'), 'Мед-Склад')
  // Стандартное поле телефона: страна (Кыргызстан, +996) и номер без кода
  expect(within(form).getByRole('combobox', { name: 'Код страны' })).toHaveTextContent('+996')
  await userEvent.type(within(form).getByLabelText('Телефон / WhatsApp'), '700 000 001')
  // Как у лаборатории: второе поле — только по ссылке
  expect(within(form).queryByLabelText('WhatsApp')).toBeNull()
  await userEvent.click(within(form).getByRole('button', { name: '＋ WhatsApp на другом номере' }))
  await userEvent.type(within(form).getByLabelText('WhatsApp'), '700 000 009')
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить поставщика' }))
  // Как другие формы (phoneFromInput): «+996 …» — сервер нормализует и проверяет
  await waitForSlow(() => expect(saved).toEqual([{ name: 'Мед-Склад', phone: '+996700000001', whatsapp: '+996700000009' }]))
  expect(await within(dialog).findByRole('button', { name: '＋ Поставщик' })).toBeInTheDocument()
})

test('«Поставщики»: «Изменить» — номер в поле без +996, сохраняется тем же форматом', async () => {
  window.location.hash = '/stock'
  backend(draft)
  const saved: unknown[] = []
  server.use(http.put('*/api/suppliers/7', async ({ request }) => {
    saved.push(await request.json())
    return HttpResponse.json(dent)
  }))
  renderApp()
  await userEvent.click(await findSub('Заказ · 3'))
  await userEvent.click(await screen.findByRole('button', { name: 'Поставщики' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поставщики' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Изменить' }))
  const form = within(dialog).getByRole('group', { name: 'Поставщик Дент-Маркет' })
  expect(within(form).getByLabelText('Телефон / WhatsApp')).toHaveValue('555 111 222')
  expect(within(form).queryByLabelText('WhatsApp')).toBeNull()
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(saved).toEqual([{ name: 'Дент-Маркет', phone: '+996555111222', note: 'доставка в тот же день' }]))
})

test('«Поставщики»: WhatsApp на другом номере — в списке и сразу открытым полем при «Изменить»', async () => {
  window.location.hash = '/stock'
  backend(draft)
  server.use(http.get('*/api/suppliers', () => HttpResponse.json([{ ...dent, whatsapp: '996700222333' }] satisfies Schemas['PurchaseViewsSupplierView'][])))
  renderApp()
  await userEvent.click(await findSub('Заказ · 3'))
  await userEvent.click(await screen.findByRole('button', { name: 'Поставщики' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поставщики' })
  expect(dialog).toHaveTextContent('+996 555 111 222 · WhatsApp +996 700 222 333 · доставка в тот же день')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Изменить' }))
  const form = within(dialog).getByRole('group', { name: 'Поставщик Дент-Маркет' })
  expect(within(form).getByLabelText('WhatsApp')).toHaveValue('700 222 333')
  expect(within(form).queryByRole('button', { name: '＋ WhatsApp на другом номере' })).toBeNull()
})

test('«Поставщики»: список пуст — подсказка и сразу форма, без лишнего «＋ Поставщик»', async () => {
  window.location.hash = '/stock'
  backend(draft)
  server.use(http.get('*/api/suppliers', () => HttpResponse.json([])))
  renderApp()
  await userEvent.click(await findSub('Заказ · 3'))
  await userEvent.click(await screen.findByRole('button', { name: 'Поставщики' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поставщики' })
  expect(await within(dialog).findByRole('group', { name: 'Новый поставщик' })).toBeInTheDocument()
  expect(within(dialog).getByText('Склады, у которых берёте материалы: номер — для заказа в WhatsApp и звонка.')).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: '＋ Поставщик' })).toBeNull()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog', { name: 'Поставщики' })).toBeNull())
})

// Степпер количества и «＋ В заказ» с галочками (владелец 2026-12-07: «когда заказываем, сделай удобнее, добавь + −»)
const orderCalls = (calls: { path: string; body?: unknown }[], id: number) => calls.filter((c) => c.path === `order ${id}`)

test('«＋» и «−» меняют количество сразу, на сервер — одним запросом после паузы; итог группы считает', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend(draft)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(group).toHaveTextContent('2 позиции · 7 шт + 2 уп · ≈ 2 100 сом по прошлым ценам')
  const plus = within(group).getByRole('button', { name: 'Увеличить количество Композит Filtek A2' })
  await userEvent.click(plus)
  await userEvent.click(plus)
  expect(within(group).getByLabelText('Сколько заказать: Композит Filtek A2')).toHaveValue('9')
  expect(group).toHaveTextContent('2 позиции · 9 шт + 2 уп · ≈ 2 700 сом')
  await userEvent.click(within(group).getByRole('button', { name: 'Уменьшить количество Композит Filtek A2' }))
  expect(within(group).getByLabelText('Сколько заказать: Композит Filtek A2')).toHaveValue('8')
  await waitForSlow(() => expect(orderCalls(calls, 11)).toEqual([{ path: 'order 11', body: { supplierId: 7, wanted: false, quantity: 8 } }]))
})

test('на 1 «−» становится «убрать из заказа», ниже 1 не опускается; «Вернуть» возвращает', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend(draft)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  await userEvent.click(within(group).getByRole('button', { name: 'Уменьшить количество Перчатки M' }))
  expect(within(group).getByLabelText('Сколько заказать: Перчатки M')).toHaveValue('1')
  expect(within(group).queryByRole('button', { name: 'Уменьшить количество Перчатки M' })).toBeNull()
  await userEvent.click(within(group).getByRole('button', { name: 'Убрать из заказа: Перчатки M' }))
  // Добавлено вручную, не ниже порога — убираем из списка (как «Не заказывать в этот раз»)
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 12', body: { supplierId: 7, wanted: false } }))
  const undo = within(group).getByRole('status')
  expect(undo).toHaveTextContent('Убрано из заказа: Перчатки M')
  await userEvent.click(within(undo).getByRole('button', { name: 'Вернуть' }))
  // Было 1 — столько и вернули; 1 = «как предложено», поэтому без своего числа
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 12', body: { supplierId: 7, wanted: true } }))
})

test('чип «на месяц» ставит предложенное число, «до минимума» — сколько не хватает до порога', async () => {
  window.location.hash = '/stock/purchase'
  const edited = { ...composite, toOrder: 4, orderQuantity: 4 }
  const calls = backend({ ...draft, groups: [{ ...draft.groups[0]!, items: [edited, gloves] }] })
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(within(group).getByRole('button', { name: 'до минимума: 1' })).toHaveAttribute('aria-pressed', 'false')
  const month = within(group).getByRole('button', { name: 'на месяц: 7' })
  expect(month).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(month)
  expect(within(group).getByLabelText('Сколько заказать: Композит Filtek A2')).toHaveValue('7')
  expect(month).toHaveAttribute('aria-pressed', 'true')
  // 7 = предложенное: своё число сбрасываем, сервер и дальше считает по расходу
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 11', body: { supplierId: 7, wanted: false } }))
})

test('комментарий свёрнут ссылкой; текст в WhatsApp — с новым количеством, даже до паузы сохранения', async () => {
  window.location.hash = '/stock/purchase'
  const calls = backend(draft)
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  expect(within(group).queryByRole('textbox', { name: 'Комментарий поставщику' })).toBeNull()
  await userEvent.click(within(group).getByRole('button', { name: '＋ Комментарий' }))
  expect(within(group).getByRole('textbox', { name: 'Комментарий поставщику' })).toHaveFocus()

  await userEvent.click(within(group).getByRole('button', { name: 'Увеличить количество Композит Filtek A2' }))
  await userEvent.click(within(group).getByRole('button', { name: 'Текст заказа: Дент-Маркет' }))
  expect(group).toHaveTextContent('• Композит Filtek A2 — 8 шт')
  await userEvent.click(within(group).getByRole('button', { name: /^Отправить в WhatsApp/ }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'send', body: { supplierId: 7, items: [{ supplyId: 11, quantity: 8 }, { supplyId: 12, quantity: 2 }] } }))
  await waitForSlow(() => expect(open).toHaveBeenCalled())
  expect(decodeURIComponent(String(open.mock.calls[0]![0]))).toContain('• Композит Filtek A2 — 8 шт')
  // Число ушло в заказе — отдельное сохранение после паузы не нужно
  await new Promise((r) => setTimeout(r, 900))
  expect(orderCalls(calls, 11)).toEqual([])
})

test('«Поставщик не выбран»: при двух позициях «Всем сразу» в шапке переносит все её позиции', async () => {
  window.location.hash = '/stock/purchase'
  const needles = draft.groups[1]!.items[0]!
  const calls = backend({ ...draft, groups: [draft.groups[0]!, { items: [needles, { ...needles, supplyId: 14, name: 'Слюноотсосы' }] }] })
  renderApp()
  const none = await screen.findByRole('region', { name: 'Без поставщика' })
  // У строк — свой выбор, в шапке — «всем сразу»
  expect(within(none).getByRole('combobox', { name: 'Поставщик: Слюноотсосы' })).toBeInTheDocument()
  expect(within(none).getByRole('combobox', { name: 'Поставщик для всех позиций группы' })).toHaveTextContent('Всем сразу: выбрать поставщика')
  await userEvent.click(within(none).getByRole('combobox', { name: 'Поставщик для всех позиций группы' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Дент-Маркет' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 13', body: { supplierId: 7, wanted: false } }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 14', body: { supplierId: 7, wanted: false } }))
})

// Скриншот владельца 2026-12-07: «Поставщик не выбран · 0 поз.», зачёркнутые «Бумажные штифты · закончился · мин. 0», два выбора
// «где берём» и пустое «⋯». Материал вымышленный
const paper: Item = { supplyId: 31, name: 'Бумажные штифты', unit: 'уп', quantity: 0, minQuantity: 0, low: true, wanted: false, usedMonth: 0,
  suggested: 1, orderQuantity: 0, toOrder: 0 }
const lonely: List = { count: 0, groups: [{ items: [paper] }], orders: [] }

function dismissBackend(list: List) {
  const calls = backend(list)
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([{ id: 31, name: 'Бумажные штифты', unit: 'уп', quantity: 0, minQuantity: 0, low: true }] satisfies Schemas['SupplyView'][])),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([])),
    http.post('*/api/supplies/:id/order/dismiss', ({ params }) => {
      calls.push({ path: `dismiss ${params.id}` })
      return HttpResponse.json({ id: Number(params.id), name: 'x', unit: 'уп', quantity: 0, minQuantity: 0, low: true, dismissed: true } satisfies Schemas['SupplyView'])
    }),
    http.delete('*/api/supplies/:id/order/dismiss', ({ params }) => {
      calls.push({ path: `undismiss ${params.id}` })
      return HttpResponse.json({ id: Number(params.id), name: 'x', unit: 'уп', quantity: 0, minQuantity: 0, low: true, dismissed: false } satisfies Schemas['SupplyView'])
    }),
  )
  return calls
}

test('группа без поставщика с одной зачёркнутой позицией: один выбор поставщика, понятный счётчик, «Вернуть в заказ»', async () => {
  window.location.hash = '/stock/purchase'
  const calls = dismissBackend(lonely)
  renderApp()
  const none = await screen.findByRole('region', { name: 'Без поставщика' })
  // Выбор поставщика — только в строке, шапочного нет
  expect(within(none).getAllByRole('combobox')).toHaveLength(1)
  expect(within(none).getByRole('combobox', { name: 'Поставщик: Бумажные штифты' })).toBeInTheDocument()
  expect(none).toHaveTextContent('1 поз. · 1 не заказываем')
  expect(none).not.toHaveTextContent('0 поз.')
  await userEvent.click(within(none).getByRole('button', { name: 'Вернуть в заказ' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 31', body: { wanted: false } }))
})

test('«⋯ → Убрать из списка» у зачёркнутой позиции без поставщика: запрос, «Вернуть» на 6 с — снова в списке', async () => {
  window.location.hash = '/stock/purchase'
  const calls = dismissBackend(lonely)
  renderApp()
  const none = await screen.findByRole('region', { name: 'Без поставщика' })
  await userEvent.click(within(none).getByRole('button', { name: 'Ещё: Бумажные штифты' }))
  const item = screen.getByRole('menuitem', { name: /^Убрать из списка/ })
  expect(item).toHaveTextContent('вернётся, когда материал пополнят и он снова закончится')
  // Мин. 0 — потому и возвращается: рядом «Поставить минимум»
  expect(screen.getByRole('menuitem', { name: /^Поставить минимум/ })).toBeInTheDocument()
  await userEvent.click(item)
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'dismiss 31' }))
  const undo = screen.getByRole('status')
  expect(undo).toHaveTextContent('Убрано из списка: Бумажные штифты')
  await userEvent.click(within(undo).getByRole('button', { name: 'Вернуть' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'undismiss 31' }))
  // Своё количество (0 — «не в этот раз») вернули как было
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 31', body: { wanted: false, quantity: 0 } }))
})

test('«⋯ → Поставить минимум» открывает карточку материала прямо в «Заказе»', async () => {
  window.location.hash = '/stock/purchase'
  dismissBackend(lonely)
  renderApp()
  const none = await screen.findByRole('region', { name: 'Без поставщика' })
  await userEvent.click(within(none).getByRole('button', { name: 'Ещё: Бумажные штифты' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Поставить минимум/ }))
  const panel = await screen.findByRole('complementary', { name: 'Материал' })
  expect(panel).toHaveTextContent('Бумажные штифты')
  expect(panel).toHaveTextContent('мин. 0 уп')
})

test('«Убрать из списка» есть у любой позиции с поставщиком; «Поставить минимум» — только при мин. 0', async () => {
  window.location.hash = '/stock/purchase'
  const calls = dismissBackend(draft)
  renderApp()
  const group = await screen.findByRole('region', { name: 'Заказ у Дент-Маркет' })
  await userEvent.click(within(group).getByRole('button', { name: 'Ещё: Композит Filtek A2' }))
  expect(screen.queryByRole('menuitem', { name: /^Поставить минимум/ })).toBeNull()
  await userEvent.click(screen.getByRole('menuitem', { name: /^Убрать из списка/ }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'dismiss 11' }))
  expect(screen.getByRole('status')).toHaveTextContent('Убрано из списка: Композит Filtek A2')
})

test('сегменты «К заказу · Ждём · Пришло»: счётчик «Ждём» сразу, статусы поставщика бейджами, «Пришло» — короче', async () => {
  window.location.hash = '/stock/purchase'
  const accepted = { ...sentOrder, id: 41, number: 13, supplierName: 'Мед-Склад', supplierStatus: 'ACCEPTED', supplierAt: '2026-11-11T03:00:00Z' }
  const shipping = { ...sentOrder, id: 42, number: 14, supplierName: 'Стом-Опт', supplierStatus: 'SHIPPING', supplierEta: '2026-11-14', supplierAt: '2026-11-12T03:00:00Z' }
  const done: Schemas['PurchaseViewsOrderView'] = { ...sentOrder, id: 39, number: 11, status: 'RECEIVED', closedAt: '2026-11-09T06:00:00Z',
    items: [{ ...sentOrder.items[0]!, received: 5 }] }
  backend({ ...draft, orders: [sentOrder, accepted, shipping, done] })
  renderApp()
  const tabs = await screen.findByRole('group', { name: 'Заказы' })
  expect(within(tabs).getByRole('button', { name: 'К заказу · 3' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(tabs).getByRole('button', { name: 'Пришло · 1' })).toBeInTheDocument()
  // Пока «К заказу» — отправленных под карточками нет
  expect(screen.queryByRole('region', { name: 'Отправлено — ждём' })).toBeNull()
  await userEvent.click(within(tabs).getByRole('button', { name: 'Ждём · 3' }))
  const waiting = screen.getByRole('region', { name: 'Отправлено — ждём' })
  expect(within(waiting).getByRole('region', { name: 'Заказ у Дент-Маркет' })).toHaveTextContent('Отправлено')
  expect(within(within(waiting).getByRole('region', { name: 'Заказ у Мед-Склад' })).getByText('Принял')).toHaveClass('is-accepted')
  const road = within(waiting).getByRole('region', { name: 'Заказ у Стом-Опт' })
  expect(within(road).getByText('В пути')).toHaveClass('is-shipping')
  expect(road).toHaveTextContent('«Стом-Опт» · № 14отправлен 10 ноября')
  expect(road).toHaveTextContent('срок 14 ноября')
  expect(within(road).getByRole('button', { name: 'Пришло: Стом-Опт' })).toBeInTheDocument()
  await userEvent.click(within(road).getByRole('button', { name: 'Ещё: заказ у Стом-Опт' }))
  expect(screen.getByRole('menuitem', { name: 'Ссылка для поставщика' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Отменить заказ' })).toBeInTheDocument()
  // «＋ В заказ» и карточки поставщиков — только в «К заказу»
  expect(screen.queryByRole('button', { name: '＋ В заказ' })).toBeNull()

  await userEvent.click(within(tabs).getByRole('button', { name: 'Пришло · 1' }))
  const came = screen.getByRole('region', { name: 'Пришло от Дент-Маркет' })
  expect(came).toHaveTextContent('Композит Filtek A2 — 5 шт')
  expect(came).toHaveTextContent('Пришло 9 ноября')
  expect(within(came).queryByRole('listitem')).toBeNull()
})

// «＋ В заказ»: материалы, которых нет в списке; вымышленные
const bur: Schemas['SupplyView'] = { id: 21, name: 'Бор алмазный', unit: 'шт', quantity: 0, minQuantity: 2, low: false, supplierId: 7, supplierName: 'Дент-Маркет' }
const masks: Schemas['SupplyView'] = { id: 22, name: 'Маски', unit: 'уп', quantity: 3, minQuantity: 2, low: false }
const cotton: Schemas['SupplyView'] = { id: 23, name: 'Валики ватные', unit: 'уп', quantity: 5, minQuantity: 1, low: false }
const med: Schemas['PurchaseViewsSupplierView'] = { id: 8, name: 'Мед-Склад', phone: '996700000088', whatsapp: '996700000088', archived: false }
const others: Schemas['PurchaseViewsSupplierView'][] = [3, 4, 5].map((id) => ({ id, name: `Склад ${id}`, archived: false }))

function addBackend(suppliers: Schemas['PurchaseViewsSupplierView'][]) {
  const calls = backend({ count: 0, groups: [], orders: [] })
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([bur, masks, cotton])),
    http.get('*/api/suppliers', () => HttpResponse.json(suppliers)),
  )
  return calls
}

test('«＋ В заказ»: несколько материалов галочками, у каждого количество и поставщик; окно не закрывается после выбора', async () => {
  window.location.hash = '/stock/purchase'
  const calls = addBackend([dent, med])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ В заказ' }))
  const dialog = await screen.findByRole('dialog', { name: 'Добавить в заказ' })
  await userEvent.type(within(dialog).getByRole('searchbox', { name: 'Найти материал' }), 'бор')
  expect(within(dialog).queryByRole('checkbox', { name: /Маски/ })).toBeNull()
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Бор алмазный/ }))
  // Предложено: до двух минимумов минус остаток (расхода склад не присылает); поставщик — «где берём» материала
  expect(within(dialog).getByLabelText('Сколько заказать: Бор алмазный')).toHaveValue('4')
  expect(within(dialog).getByRole('combobox', { name: 'Поставщик: Бор алмазный' })).toHaveTextContent('Дент-Маркет')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Увеличить количество Бор алмазный' }))
  await userEvent.clear(within(dialog).getByRole('searchbox', { name: 'Найти материал' }))
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Маски/ }))
  // Своего поставщика у масок нет — первый в списке клиники
  expect(within(dialog).getByRole('combobox', { name: 'Поставщик: Маски' })).toHaveTextContent('Дент-Маркет')
  expect(within(dialog).getByRole('checkbox', { name: /Бор алмазный/ })).toBeChecked()

  await userEvent.click(within(dialog).getByRole('button', { name: 'Добавить в заказ (2)' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 22', body: { supplierId: 7, wanted: true, quantity: 1 } }))
  expect(calls).toContainEqual({ path: 'order 21', body: { supplierId: 7, wanted: true, quantity: 5 } })
  await waitForSlow(() => expect(screen.queryByRole('dialog', { name: 'Добавить в заказ' })).toBeNull())
})

test('выбор поставщика: поиск не закрывает список, найденный — назначается; «Заказать сразу» — у каждого поставщика своя отправка', async () => {
  window.location.hash = '/stock/purchase'
  const calls = addBackend([dent, med, ...others])
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ В заказ' }))
  const dialog = await screen.findByRole('dialog', { name: 'Добавить в заказ' })
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Бор алмазный/ }))
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Маски/ }))
  await userEvent.click(within(dialog).getByRole('combobox', { name: 'Поставщик: Маски' }))
  const search = await screen.findByRole('searchbox', { name: 'Поиск в списке' })
  await userEvent.type(search, 'мед')
  expect(screen.getByRole('listbox', { name: 'Поставщик: Маски' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'Склад 3' })).toBeNull()
  await userEvent.click(screen.getByRole('option', { name: 'Мед-Склад' }))
  expect(within(dialog).getByRole('combobox', { name: 'Поставщик: Маски' })).toHaveTextContent('Мед-Склад')

  await userEvent.click(within(dialog).getByRole('button', { name: 'Заказать сразу' }))
  const groups = await screen.findByRole('dialog', { name: 'Заказать у поставщиков' })
  expect(calls).toContainEqual({ path: 'order 22', body: { supplierId: 8, wanted: true, quantity: 1 } })
  await userEvent.click(within(groups).getByRole('button', { name: 'Отправить: Мед-Склад' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'send', body: { supplierId: 8, items: [{ supplyId: 22, quantity: 1 }] } }))
  await waitForSlow(() => expect(open).toHaveBeenCalledTimes(1))
  expect(String(open.mock.calls[0]![0])).toContain('996700000088')
  expect(groups).toHaveTextContent('Отправлено')
  expect(within(groups).getByRole('button', { name: 'Отправить: Дент-Маркет' })).toBeInTheDocument()
})

test('«Заказать сразу» у одного поставщика — сразу WhatsApp, окно закрывается', async () => {
  window.location.hash = '/stock/purchase'
  const calls = addBackend([dent])
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ В заказ' }))
  const dialog = await screen.findByRole('dialog', { name: 'Добавить в заказ' })
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Бор алмазный/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Заказать сразу' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'send', body: { supplierId: 7, items: [{ supplyId: 21, quantity: 4 }] } }))
  await waitForSlow(() => expect(open).toHaveBeenCalled())
  await waitForSlow(() => expect(screen.queryByRole('dialog', { name: 'Добавить в заказ' })).toBeNull())
})

test('«＋ В заказ» без поставщиков — «Новый поставщик» прямо в окне, он и назначается', async () => {
  window.location.hash = '/stock/purchase'
  const calls = addBackend([])
  server.use(http.post('*/api/suppliers', async ({ request }) => {
    const body = await request.json() as Schemas['PurchaseViewsSupplierDraft']
    calls.push({ path: 'supplier', body })
    return HttpResponse.json({ id: 9, name: body.name ?? '', phone: body.phone, whatsapp: body.whatsapp, archived: false } satisfies Schemas['PurchaseViewsSupplierView'])
  }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ В заказ' }))
  const dialog = await screen.findByRole('dialog', { name: 'Добавить в заказ' })
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Маски/ }))
  expect(within(dialog).getByRole('button', { name: 'Добавить в заказ (1)' })).toBeDisabled()
  const form = within(dialog).getByRole('group', { name: 'Новый поставщик' })
  await userEvent.type(within(form).getByLabelText(/Название/), 'Тест-Дент')
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить поставщика' }))
  await waitForSlow(() => expect(within(dialog).getByRole('combobox', { name: 'Поставщик: Маски' })).toHaveTextContent('Тест-Дент'))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Добавить в заказ (1)' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'order 22', body: { supplierId: 9, wanted: true, quantity: 1 } }))
})
