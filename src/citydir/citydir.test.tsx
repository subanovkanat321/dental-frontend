import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { findSub, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Entry = Schemas['CityDirectoryViewsEntryView']

afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

// Записи вымышленные: тест проверяет экран, а не настоящий справочник
const branch = (address: string, phones: string[]): Schemas['CityDirectoryViewsBranchView'] => ({
  address, district: 'Ленинский район', hours: 'Пн–Пт 9–18', phones, sourceUrl: 'https://2gis.kg/bishkek/firm/1',
})
const base = {
  city: 'Бишкек', delivery: false, wholesale: false, clinicLab: false, active: true, onSite: false, updatedAt: '2026-12-01T00:00:00Z', inSuppliers: false, inLabs: false,
} as const
const shop: Entry = {
  ...base, id: 1, kinds: ['INSTRUMENTS', 'MATERIALS'], name: 'Тест-Склад Бета', what: 'боры и пломбировочные материалы', rating: 4.8, reviews: 55,
  delivery: true, wholesale: true, whatsapp: '996700000002', phone: '996312000002', site: 'instagram.com/test.sklad',
  branches: [branch('улица Тестовая, 1', ['996312000002', '996700000002'])],
}
const network: Entry = {
  ...base, id: 2, kinds: ['MATERIALS'], name: 'Тест-Сеть Гамма', what: 'материалы', rating: 4.3, reviews: 23, whatsapp: '996555000003',
  phone: '996555000003', inSuppliers: true,
  branches: [branch('улица Первая, 2', ['996555000003']), branch('улица Вторая, 3', ['996555000004']), branch('улица Третья, 4', [])],
}
const lab: Entry = {
  ...base, id: 3, kinds: ['LAB'], name: 'Тест-Лаб Альфа', what: 'зуботехническая лаборатория', clinicLab: true, whatsapp: '996555000001',
  phone: '996555000001', branches: [branch('улица Лабораторная, 5', ['996555000001'])],
}

function backend(o: { suppliers?: Schemas['PurchaseViewsSupplierView'][]; created?: boolean } = {}) {
  const copies: { id: string; body: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/purchases', () => HttpResponse.json({ count: 0, groups: [], orders: [] } satisfies Schemas['PurchaseViewsPurchaseList'])),
    http.get('*/api/purchases/count', () => HttpResponse.json({ count: 0 } satisfies Schemas['PurchaseViewsCount'])),
    http.get('*/api/suppliers', () => HttpResponse.json(o.suppliers ?? [])),
    http.get('*/api/labs', () => HttpResponse.json([] satisfies Schemas['LabView'][])),
    http.get('*/api/lab-orders/debts', () => HttpResponse.json({ totalSom: 0, labs: [], comingSom: 0 } satisfies Schemas['LabControllerDebts'])),
    http.get('*/api/lab-orders', () => HttpResponse.json([] satisfies Schemas['LabOrderView'][])),
    http.get('*/api/directory/cities', () => HttpResponse.json(
      { city: 'Бишкек', clinicCity: 'Бишкек', cities: [{ city: 'Бишкек', entries: 3, delivery: 1 }] } satisfies Schemas['CityDirectoryViewsCities'])),
    http.get('*/api/directory', () => HttpResponse.json([shop, network, lab] satisfies Entry[])),
    http.post('*/api/directory/:id/copy', async ({ params, request }) => {
      const body = (await request.json()) as Schemas['CityDirectoryViewsCopy']
      copies.push({ id: String(params.id), body })
      const entry = [shop, network, lab].find((e) => e.id === Number(params.id))!
      return HttpResponse.json({ to: body.to!, id: 70, name: entry.name, created: o.created ?? true } satisfies Schemas['CityDirectoryViewsCopied'],
        { status: o.created === false ? 200 : 201 })
    }),
  )
  return copies
}

test('«Склад → Заказ»: пустой список — подсказка; справочник: поставщики, чипы, поиск, WhatsApp на мобильный, «＋ Добавить к себе»', async () => {
  window.location.hash = '/stock/purchase'
  const copies = backend()
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Возьмите из справочника города' }))
  const sheet = await screen.findByRole('dialog', { name: '🏙 Справочник: Бишкек' })
  const list = await within(sheet).findByRole('list', { name: 'Справочник' })
  // Из «Склада» — поставщики; лаборатория без других видов сюда не попадает, пока не выбрали «Лаборатории»
  expect(list).toHaveTextContent('Тест-Склад Бета')
  expect(list).toHaveTextContent('Тест-Сеть Гамма')
  expect(list).not.toHaveTextContent('Тест-Лаб Альфа')
  const card = within(list).getByText('Тест-Склад Бета').closest('li')!
  expect(card).toHaveTextContent('★ 4,8 (55 отзывов)')
  expect(card).toHaveTextContent('доставка')
  expect(card).toHaveTextContent('опт')
  expect(card).toHaveTextContent('Ленинский район · улица Тестовая, 1')
  expect(card).toHaveTextContent('Пн–Пт 9–18')
  expect(within(card).getByRole('link', { name: 'Позвонить' })).toHaveAttribute('href', 'tel:+996312000002')
  expect(within(card).getByRole('link', { name: '2ГИС' })).toHaveAttribute('href', 'https://2gis.kg/bishkek/firm/1')
  // WhatsApp — на мобильный, не на городской
  await userEvent.click(within(card).getByRole('button', { name: 'WhatsApp' }))
  expect(String(open.mock.calls[0]![0])).toContain('wa.me/996700000002')
  // Сеть — одной карточкой с точками; уже в поставщиках — «✓ уже у вас»
  const net = within(list).getByText('Тест-Сеть Гамма').closest('li')!
  expect(within(net).getByRole('list', { name: 'Точки: 3' }).children).toHaveLength(3)
  expect(net).toHaveTextContent('✓ уже у вас')
  expect(within(net).queryByRole('button', { name: '＋ Добавить к себе' })).toBeNull()

  // Поиск и чипы
  await userEvent.type(within(sheet).getByRole('searchbox', { name: 'Поиск по справочнику' }), 'боры')
  expect(list).not.toHaveTextContent('Тест-Сеть Гамма')
  await userEvent.clear(within(sheet).getByRole('searchbox', { name: 'Поиск по справочнику' }))
  await userEvent.click(within(sheet).getByRole('button', { name: 'Лаборатории' }))
  expect(await within(sheet).findByText('Тест-Лаб Альфа')).toBeInTheDocument()
  expect(within(sheet).getByText('клиника со своей лабораторией')).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Материалы' }))
  expect(within(sheet).queryByText('Тест-Лаб Альфа')).toBeNull()

  const again = (await within(sheet).findByText('Тест-Склад Бета')).closest('li')!
  await userEvent.click(within(again).getByRole('button', { name: '＋ Добавить к себе' }))
  await waitForSlow(() => expect(copies).toEqual([{ id: '1', body: { to: 'SUPPLIER' } }]))
  expect(await within(again).findByText('✓ добавили в поставщики')).toBeInTheDocument()
})

test('повтор: сервер ответил «уже было» — «✓ уже в ваших поставщиках»; «Добавьте вручную» — форма поставщика', async () => {
  window.location.hash = '/stock/purchase'
  backend({ created: false, suppliers: [{ id: 9, name: 'Свой склад', archived: false }] })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '🏙 Справочник города' }))
  const sheet = await screen.findByRole('dialog', { name: '🏙 Справочник: Бишкек' })
  const card = (await within(sheet).findByText('Тест-Склад Бета')).closest('li')!
  await userEvent.click(within(card).getByRole('button', { name: '＋ Добавить к себе' }))
  expect(await within(card).findByText('✓ уже в ваших поставщиках')).toBeInTheDocument()

  await userEvent.click(within(sheet).getByRole('button', { name: 'Добавьте вручную' }))
  const own = await screen.findByRole('dialog', { name: 'Поставщики' })
  expect(within(own).getByRole('textbox', { name: /Название/ })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: /🏙 Справочник/ })).toBeNull()
})

test('«Лаборатория»: справочник открывается на лабораториях, «Добавить к себе» — в лаборатории; пустой список — подсказка', async () => {
  window.location.hash = '/lab'
  const copies = backend()
  renderApp()
  expect(await screen.findByText(/Лабораторий в списке пока нет/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '🏙 Справочник города' }))
  const sheet = await screen.findByRole('dialog', { name: '🏙 Справочник: Бишкек' })
  expect(within(sheet).getByRole('button', { name: 'Лаборатории' })).toHaveAttribute('aria-pressed', 'true')
  const list = await within(sheet).findByRole('list', { name: 'Справочник' })
  expect(list).toHaveTextContent('Тест-Лаб Альфа')
  expect(list).not.toHaveTextContent('Тест-Склад Бета')
  await userEvent.click(within(list).getByRole('button', { name: '＋ Добавить к себе' }))
  await waitForSlow(() => expect(copies).toEqual([{ id: '3', body: { to: 'LAB' } }]))
  expect(await within(list).findByText('✓ добавили в лаборатории')).toBeInTheDocument()
})

test('«Платформа → Настройки → Справочник»: грузится при раскрытии, «Скрыть» — та же запись с active: false', async () => {
  window.location.hash = '/platform'
  const puts: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true } satisfies Schemas['BookingViewsMe'])),
    http.get('*/api/platform/clinics', () => HttpResponse.json([])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements', () => HttpResponse.json([])),
    http.get('*/api/platform/directory', () => HttpResponse.json([shop, { ...lab, active: false }] satisfies Entry[])),
    http.put('*/api/platform/directory/:id', async ({ request }) => {
      const body = (await request.json()) as Schemas['CityDirectoryViewsEntryDraft']
      puts.push(body)
      return HttpResponse.json({ ...shop, active: body.active ?? true } satisfies Entry)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Настройки'))
  const box = await screen.findByRole('region', { name: 'Справочник' })
  await user.click(within(box).getByRole('button', { name: /^Справочник/ }))
  const items = await within(box).findByRole('list', { name: 'Записи справочника' })
  expect(items).toHaveTextContent('Тест-Склад Бета')
  expect(items).toHaveTextContent('скрыта')
  expect(box).toHaveTextContent('скрыто 1')
  const row = within(items).getByText('Тест-Склад Бета').closest('li')!
  await user.click(within(row).getByRole('button', { name: 'Скрыть' }))
  await waitForSlow(() => expect(puts).toHaveLength(1))
  expect(puts[0]).toMatchObject({ name: 'Тест-Склад Бета', active: false, kinds: ['INSTRUMENTS', 'MATERIALS'],
    branches: [{ address: 'улица Тестовая, 1', phones: ['996312000002', '996700000002'] }] })

  // Правка: форма с точкой и телефонами через запятую
  await user.click(within(row).getByRole('button', { name: 'Изменить' }))
  const form = await within(box).findByRole('form', { name: 'Изменить «Тест-Склад Бета»' })
  expect(within(form).getByRole('textbox', { name: 'Телефоны через запятую' })).toHaveValue('996312000002, 996700000002')
  // На сайт — только по отметке: справочник начинался с карточек 2ГИС, их публиковать нельзя
  const onSite = within(form).getByRole('switch', { name: 'Показывать на tish.kg/clinics' })
  expect(onSite).not.toBeChecked()
  await user.click(onSite)
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(puts).toHaveLength(2))
  expect(puts[1]).toMatchObject({ name: 'Тест-Склад Бета', onSite: true })
})

test('клиника в Оше: сразу Ош, чипы городов; «Из других городов с доставкой: Бишкек» — Бишкек только с доставкой', async () => {
  window.location.hash = '/stock/purchase'
  backend()
  const oshShop: Entry = { ...shop, id: 11, city: 'Ош', name: 'Тест-Ош Склад', delivery: false, whatsapp: '996555000011', branches: [branch('улица Масалиева, 3', ['996555000011'])] }
  const asked: (string | null)[] = []
  server.use(
    http.get('*/api/directory/cities', () => HttpResponse.json({
      city: 'Ош', clinicCity: 'Ош', cities: [{ city: 'Ош', entries: 1, delivery: 0 }, { city: 'Бишкек', entries: 3, delivery: 1 }],
    } satisfies Schemas['CityDirectoryViewsCities'])),
    http.get('*/api/directory', ({ request }) => {
      const city = new URL(request.url).searchParams.get('city')
      asked.push(city)
      return HttpResponse.json((city === 'Бишкек' ? [shop, network, lab] : [oshShop]) satisfies Entry[])
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '🏙 Справочник города' }))
  const sheet = await screen.findByRole('dialog', { name: '🏙 Справочник: Ош' })
  const cities = within(sheet).getByRole('group', { name: 'Город' })
  expect(within(cities).getByRole('button', { name: /Ош/ })).toHaveAttribute('aria-pressed', 'true')
  const list = await within(sheet).findByRole('list', { name: 'Справочник' })
  expect(list).toHaveTextContent('Тест-Ош Склад')
  expect(list).not.toHaveTextContent('Тест-Склад Бета')
  expect(asked[0]).toBeNull()

  await userEvent.click(within(sheet).getByRole('button', { name: 'Бишкек — 1' }))
  expect(await screen.findByRole('dialog', { name: '🏙 Справочник: Бишкек' })).toBeInTheDocument()
  expect(within(cities).getByRole('button', { name: '🚚 с доставкой' })).toHaveAttribute('aria-pressed', 'true')
  const away = await within(sheet).findByRole('list', { name: 'Справочник' })
  await waitForSlow(() => expect(away).toHaveTextContent('Тест-Склад Бета'))
  expect(away).not.toHaveTextContent('Тест-Сеть Гамма')
  await userEvent.click(within(cities).getByRole('button', { name: '🚚 с доставкой' }))
  expect(away).toHaveTextContent('Тест-Сеть Гамма')
  expect(asked).toContain('Бишкек')
})

test('«Платформа → Справочник → Загрузить список»: проверка — новые, дополним, ошибки по строкам; «Добавить» — тот же список', async () => {
  window.location.hash = '/platform'
  const calls: { url: string; text: string | null; city: string | null }[] = []
  const report: Schemas['CityDirectoryViewsImportReport'] = {
    fresh: 2, merged: 1, existing: 0, errors: 1, saved: false, rows: [
      { lines: [2, 3], name: 'Тест-Ош Дент', city: 'Ош', kinds: ['LAB'], branches: 2, status: 'NEW' },
      { lines: [4], name: 'Тест-Ош Склад', city: 'Ош', kinds: ['MATERIALS'], branches: 1, status: 'NEW' },
      { lines: [5], name: 'Тест-Ош Плохой', city: 'Ош', kinds: [], branches: 0, status: 'ERROR', message: 'Строка 5: номер в формате 0555 123 456' },
      { lines: [6], name: 'Тест-Ош Старый', city: 'Ош', kinds: ['LAB'], branches: 1, status: 'MERGE', message: 'Уже в справочнике — добавим точек: 1' },
    ],
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true } satisfies Schemas['BookingViewsMe'])),
    http.get('*/api/platform/clinics', () => HttpResponse.json([])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements', () => HttpResponse.json([])),
    http.get('*/api/platform/directory', () => HttpResponse.json([shop] satisfies Entry[])),
    http.post('*/api/platform/directory/import/preview', async ({ request }) => {
      const form = await request.formData()
      calls.push({ url: 'preview', text: form.get('text') as string | null, city: form.get('city') as string | null })
      return HttpResponse.json(report)
    }),
    http.post('*/api/platform/directory/import', async ({ request }) => {
      const form = await request.formData()
      calls.push({ url: 'import', text: form.get('text') as string | null, city: form.get('city') as string | null })
      return HttpResponse.json({ ...report, saved: true })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Настройки'))
  const box = await screen.findByRole('region', { name: 'Справочник' })
  await user.click(within(box).getByRole('button', { name: /^Справочник/ }))
  await user.click(await within(box).findByRole('button', { name: 'Загрузить список' }))
  const panel = within(box).getByRole('group', { name: 'Загрузить список' })
  expect(panel).toHaveTextContent('Название, Тип, Что делают, Телефон, Адрес, Район, Часы, Сайт, Рейтинг, Отзывов, Доставка, Опт, Ссылка, Город')
  await user.click(within(panel).getByRole('textbox', { name: 'Список' }))
  await user.paste('Название\tТип\tАдрес\tГород\nТест-Ош Дент\tЛаборатория\tулица, 1\tОш')
  await user.click(within(panel).getByRole('button', { name: 'Проверить' }))
  const stats = await within(panel).findByLabelText('Итог проверки')
  expect(stats).toHaveTextContent('Новых: 2')
  expect(stats).toHaveTextContent('дополним точками: 1')
  expect(stats).toHaveTextContent('с ошибкой: 1')
  const table = within(panel).getByRole('table', { name: 'Проверка списка' })
  // Ошибки — первыми
  expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Строка 5: номер в формате')
  expect(table).toHaveTextContent('Добавим · 2 точки')
  expect(table).toHaveTextContent('Уже есть — добавим 1 точку')
  await user.click(within(panel).getByRole('button', { name: 'Добавить 2 и дополнить 1' }))
  expect(await within(panel).findByRole('status')).toHaveTextContent('Добавлено записей: 2, дополнено точками: 1.')
  expect(calls.map((c) => c.url)).toEqual(['preview', 'import'])
  expect(calls[1]!.text).toContain('Тест-Ош Дент')
  expect(calls[1]!.city).toBe('Бишкек')
})

const tishLab = (code: string, name: string, over: Partial<Schemas['LabPageViewsCard']> = {}): Schemas['LabPageViewsCard'] => ({ code, name, works: 0, added: false, test: false, ...over })

test('«Лаборатории в Tish» — над карточками 2ГИС: город, поиск, страница и «＋ Добавить к себе» по коду', async () => {
  window.location.hash = '/lab'
  backend()
  let labs = [
    tishLab('dent-art', 'Дент-Арт Проба', { city: 'Бишкек', address: 'ул. Пробная, 12', works: 14, fromSom: 800, photo: '/web/lab-photos/1' }),
    tishLab('osh-lab', 'Ош-Лаб Проба', { city: 'Ош', works: 2 }),
    tishLab('no-city', 'Керамика Проба', { added: true, test: true }),
  ]
  const invited: unknown[] = []
  server.use(
    http.get('*/api/labs/sites', () => HttpResponse.json(labs)),
    http.post('*/api/labs/invite', async ({ request }) => {
      invited.push(await request.json())
      labs = labs.map((l) => ({ ...l, added: true }))
      return HttpResponse.json({ labId: 7, name: 'Дент-Арт Проба', added: true } satisfies Schemas['LabClientViewsJoined'])
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Справочник города/ }))
  const sheet = within(await screen.findByRole('dialog', { name: '🏙 Справочник: Бишкек' }))
  const ours = within(await sheet.findByRole('region', { name: 'Лаборатории в Tish' }))
  // Другой город не показываем, без города — видна везде
  expect(ours.getAllByRole('listitem').map((li) => within(li).getByText(/Проба$/).textContent)).toEqual(['Дент-Арт Проба', 'Керамика Проба'])
  const first = within(ours.getAllByRole('listitem')[0]!)
  expect(first.getByText(/14 работ в прайсе · от 800/)).toBeInTheDocument()
  expect(first.getByRole('link', { name: 'Прайс и фото работ' })).toHaveAttribute('href', '/lab/dent-art')
  // Показали лабораторию для проверки — клиника не примет её за настоящую
  expect(ours.getAllByText('Пример для знакомства — работ не делает')).toHaveLength(1)
  await userEvent.click(first.getByRole('button', { name: '＋ Добавить к себе' }))
  expect(await first.findByText('✓ уже у вас')).toBeInTheDocument()
  expect(invited).toEqual([{ code: 'dent-art' }])
  // Поиск — общий со списком 2ГИС; инструментам лаборатории не нужны
  await userEvent.type(sheet.getByRole('searchbox'), 'керамика')
  await waitForSlow(() => expect(ours.getAllByRole('listitem')).toHaveLength(1))
  await userEvent.click(sheet.getByRole('button', { name: 'Инструменты' }))
  expect(sheet.queryByRole('region', { name: 'Лаборатории в Tish' })).toBeNull()
})
