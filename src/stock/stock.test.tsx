import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { findSub, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { todayIn } from '../lib/time'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

type Supply = Schemas['SupplyView']

beforeEach(() => {
  window.location.hash = '/stock'
})
afterEach(() => {
  window.location.hash = ''
})

/** Фальшивый склад: движения меняют остаток, как на сервере. */
function backend(list: Supply[], who: Schemas['BookingViewsMe'] = me) {
  const stock = list.map((s) => ({ ...s }))
  const moves: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/supplies', () => HttpResponse.json(stock)),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([
      { delta: 10, reason: 'DELIVERY', doctorName: 'Айгерим Садыкова', createdAt: '2026-10-20T05:00:00Z', costSom: 2500 },
    ])),
    http.post('*/api/supplies/:id/move', async ({ request, params }) => {
      const body = (await request.json()) as { delta: number }
      moves.push(body)
      const s = stock.find((x) => x.id === Number(params.id))!
      s.quantity = s.quantity + body.delta
      s.low = s.quantity <= s.minQuantity
      return HttpResponse.json(s)
    }),
  )
  return moves
}

const glove: Supply = { id: 1, name: 'Перчатки', unit: 'уп', quantity: 12, minQuantity: 3, low: false }
const anesthetic: Supply = { id: 2, name: 'Анестетик', unit: 'карп.', quantity: 2, minQuantity: 5, low: true }
const cotton: Supply = { id: 3, name: 'Валики', unit: 'уп', quantity: 0, minQuantity: 1, low: true, orderedAt: '2026-10-30T05:00:00Z', orderedBy: 'регистратура' }

test('заканчивается — сверху; фильтр «Только заканчивается» и поиск', async () => {
  backend([glove, anesthetic, cotton])
  renderApp()
  const table = await screen.findByRole('table', { name: 'Материалы' })
  const names = () => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)
  expect(names()).toEqual(['Анестетик', 'Валики', 'Перчатки'])
  expect(table).toHaveTextContent('закончился')
  expect(table).toHaveTextContent('заказан')
  expect(table).toHaveTextContent('нужно заказать')

  await userEvent.click(screen.getByLabelText(/Только заканчивается \(2\)/))
  expect(names()).toEqual(['Анестетик', 'Валики'])
  await userEvent.type(screen.getByLabelText('Поиск материала'), 'вал')
  expect(names()).toEqual(['Валики'])
})

test('карточка материала: пришла поставка с ценой — остаток растёт, «мало» уходит; история с ценой за штуку', async () => {
  const moves = backend([anesthetic])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  const panel = screen.getByRole('complementary', { name: 'Материал' })
  expect(panel).toHaveTextContent('Осталось: 2 карп. — мало')
  expect(await within(panel).findByText(/по 250 сом\/карп\./)).toBeInTheDocument()

  // Списание — только «сколько»: сумма и дата поставки появляются в режиме поставки
  expect(within(panel).queryByLabelText(/Сколько заплатили/)).not.toBeInTheDocument()
  expect(within(panel).queryByLabelText('Дата поставки')).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Пришла поставка' }))
  const amount = within(panel).getByLabelText('Сколько, карп.')
  await userEvent.clear(amount)
  await userEvent.type(amount, '10')
  await userEvent.type(within(panel).getByLabelText(/Сколько заплатили/), '3000')
  expect(within(panel).getByLabelText('Дата поставки')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Принять поставку' }))

  expect(await within(panel).findByRole('status')).toHaveTextContent(/Принято 10 карп\. · 3\s000 сом/)
  expect(await within(panel).findByText('Осталось: 12 карп.')).toBeInTheDocument()
  expect(moves).toEqual([{ delta: 10, reason: 'DELIVERY', costSom: 3000 }])
})

test('карточка: списание без суммы и даты; на складе 0 — «Списать» недоступно, сразу поставка', async () => {
  const moves = backend([anesthetic, cotton])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  let panel = screen.getByRole('complementary', { name: 'Материал' })
  expect(within(panel).getByRole('button', { name: '− Списать' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(panel).getByRole('button', { name: 'Списать 1 карп.' }))
  expect(await within(panel).findByRole('status')).toHaveTextContent('Списано 1 карп.')
  expect(moves).toEqual([{ delta: -1, reason: 'USE' }])

  await userEvent.click(within(panel).getByRole('button', { name: 'Закрыть' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Валики' }))
  panel = screen.getByRole('complementary', { name: 'Материал' })
  expect(within(panel).getByRole('button', { name: '− Списать' })).toBeDisabled()
  expect(panel).toHaveTextContent('На складе 0 — сначала внесите поставку')
  expect(within(panel).getByRole('button', { name: '＋ Пришла поставка' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(panel).getByLabelText('Дата поставки')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Принять поставку' })).toBeEnabled()
})

test('пустой склад — «Заполнить склад за минуту»: вводят только «сколько есть», пустые строки пропускаются', async () => {
  let sent: Schemas['SupplyStarterControllerStart'] | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/supplies', () => HttpResponse.json(sent ? [glove] : [])),
    http.get('*/api/supplies/start', () => HttpResponse.json([
      { key: 'anesthetic', name: 'Анестетик (карпулы)', unit: 'карп.', minQuantity: 10 },
      { key: 'gloves', name: 'Перчатки', unit: 'пар', minQuantity: 50 },
      { key: 'mask', name: 'Маски', unit: 'шт', minQuantity: 50 },
    ] satisfies Schemas['SupplyStarterStartRow'][])),
    http.post('*/api/supplies/start', async ({ request }) => {
      sent = await request.json() as Schemas['SupplyStarterControllerStart']
      return HttpResponse.json({ created: 2, services: 5 } satisfies Schemas['SupplyStarterStarted'])
    }),
  )
  renderApp()
  const box = await screen.findByRole('region', { name: 'Заполнить склад' })
  expect(within(box).getByText('Заполнить склад за минуту')).toBeInTheDocument()
  // Типового набора с выдуманными поставками больше нет; Excel — для руководителя
  expect(screen.queryByRole('button', { name: /типовой набор/ })).not.toBeInTheDocument()
  expect(within(box).getByRole('link', { name: 'Загрузить из таблицы' })).toHaveAttribute('href', '#/settings/data')
  expect(await within(box).findByRole('button', { name: 'Сохранить' })).toBeDisabled()
  // Пока склад пуст — «Расходы на склад» и «Заказ» не показываем: там пусто, а мастер — здесь; «Стерилизация» от склада не зависит
  expect(within(screen.getByRole('navigation', { name: 'Подразделы: Склад' })).queryAllByRole('link')).toHaveLength(2)
  expect(screen.queryByRole('link', { name: /Расходы на склад/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /^Заказ/ })).not.toBeInTheDocument()
  await userEvent.type(within(box).getByLabelText('Сколько есть: Анестетик (карпулы)'), '40')
  await userEvent.type(within(box).getByLabelText('Сколько есть: Перчатки'), '120')
  await userEvent.type(within(box).getByLabelText('Минимум: Перчатки'), '30')
  await userEvent.click(within(box).getByRole('button', { name: 'Сохранить · 2' }))
  expect(await screen.findByRole('button', { name: 'Перчатки' })).toBeInTheDocument()
  // Склад заполнили — подразделы вернулись
  expect(await findSub('Расходы на склад')).toBeInTheDocument()
  expect(await findSub('Заказ')).toBeInTheDocument()
  expect(sent).toEqual({ items: [{ key: 'anesthetic', quantity: 40, minQuantity: 10 }, { key: 'gloves', quantity: 120, minQuantity: 30 }] })
})

test('«⚙ Настройки склада»: один склад или свой, списывать по норме само и кто ведёт закупки — у руководителя', async () => {
  backend([glove])
  let settings: Schemas['StockSettingsView'] = { autoSpend: false, buyers: 'ADMIN_RECEPTION' }
  const puts: unknown[] = []
  server.use(
    http.get('*/api/supplies/settings', () => HttpResponse.json(settings)),
    http.put('*/api/supplies/settings', async ({ request }) => {
      const body = await request.json() as Schemas['StockSettingsControllerUpdate']
      puts.push(body)
      settings = { autoSpend: body.autoSpend ?? settings.autoSpend, buyers: (body.buyers as Schemas['StockSettingsView']['buyers']) ?? settings.buyers }
      return HttpResponse.json(settings)
    }),
  )
  renderApp()
  await screen.findByRole('button', { name: 'Перчатки' })
  // В шапке склада больше нет переключателя — он в настройках
  expect(screen.queryByRole('radiogroup', { name: 'Склад' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Настройки склада' }))
  const box = await screen.findByRole('region', { name: 'Настройки склада' })
  expect(await within(box).findByRole('radiogroup', { name: 'Склад' })).toBeInTheDocument()
  const auto = within(box).getByRole('checkbox', { name: /Списывать материалы по норме автоматически/ })
  expect(auto).not.toBeChecked()
  await userEvent.click(auto)
  await choose(within(box).getByLabelText('Кто ведёт закупки'), 'Все сотрудники')
  await waitForSlow(() => expect(puts).toEqual([{ autoSpend: true }, { buyers: 'ALL' }]))
  expect(within(box).getByRole('checkbox', { name: /Списывать материалы по норме/ })).toBeChecked()
})

test('«⚙ Настройки склада» — только руководителю', async () => {
  backend([glove], { ...me, admin: false, doctorId: 1 })
  renderApp()
  await screen.findByRole('button', { name: 'Перчатки' })
  expect(screen.queryByRole('button', { name: 'Настройки склада' })).not.toBeInTheDocument()
})

test('новый материал: «свой склад у каждого врача» — админ выбирает, чей', async () => {
  let created: unknown
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic!, separateSupplies: true } })),
    http.get('*/api/supplies', () => HttpResponse.json([])),
    http.post('*/api/supplies', async ({ request }) => {
      created = await request.json()
      return HttpResponse.json({ id: 9, name: 'Композит', unit: 'шпр', quantity: 4, minQuantity: 2, low: false, doctorId: 2, doctorName: 'Дастан Т.' },
        { status: 201 })
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ Новый материал' }))
  const panel = screen.getByRole('complementary', { name: 'Новый материал' })
  await userEvent.type(within(panel).getByLabelText('Название'), 'Композит')
  await userEvent.clear(within(panel).getByLabelText('Единица'))
  await userEvent.type(within(panel).getByLabelText('Единица'), 'шпр')
  await userEvent.type(within(panel).getByLabelText('Сколько есть'), '4')
  await userEvent.clear(within(panel).getByLabelText('Минимум'))
  await userEvent.type(within(panel).getByLabelText('Минимум'), '2')
  await choose(within(panel).getByRole('button', { name: /^Чей склад:/ }), 'Дастан Т.')
  await userEvent.click(within(panel).getByRole('button', { name: 'Добавить' }))

  await waitForSlow(() => expect(created).toEqual({ name: 'Композит', unit: 'шпр', quantity: 4, minQuantity: 2, doctorId: 2, kind: 'MATERIAL' }))
})

test('«−1» в списке списывает одну штуку; «Расходы на склад» — покупки месяца и по материалам', async () => {
  const moves = backend([glove])
  server.use(http.get('*/api/supplies/spending', () => HttpResponse.json({
    purchasedSom: 5000, usedSom: 1200, revenueSom: 50000, unpricedDeliveries: 1, unpricedUsed: 0, lossesSom: 0,
    months: [{ month: '2026-09-01', purchasedSom: 3000 }, { month: '2026-10-01', purchasedSom: 5000 }],
    items: [{ supplyId: 1, name: 'Перчатки', unit: 'уп', bought: 10, boughtSom: 5000, used: 2, usedSom: 1000, archived: false, unpricedDeliveries: 0, lost: 0 }],
  } satisfies Schemas['SpendingView'])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Списать 1: Перчатки' }))
  expect(await screen.findByText('11 уп')).toBeInTheDocument()
  expect(moves).toEqual([{ delta: -1 }])
  // Списали по ошибке — «Вернуть» сразу под рукой: пересчёт +1
  const undo = screen.getByRole('status')
  expect(undo).toHaveTextContent('Списано 1 уп: Перчатки')
  await userEvent.click(within(undo).getByRole('button', { name: 'Вернуть' }))
  expect(await screen.findByText('12 уп')).toBeInTheDocument()
  expect(moves).toEqual([{ delta: -1 }, { delta: 1, reason: 'CORRECTION' }])
  expect(screen.queryByText(/Списано 1 уп/)).not.toBeInTheDocument()

  // «Склад → Расходы на склад» — подраздел в меню слева
  await userEvent.click(await findSub('Расходы на склад'))
  const block = await screen.findByRole('region', { name: 'Расходы на склад' })
  expect(await within(block).findByText(/10% выручки/)).toBeInTheDocument()
  expect(block).toHaveTextContent('Поставок без суммы: 1')
  expect(within(within(block).getByRole('table', { name: 'Расходы по материалам' })).getByText('Перчатки')).toBeInTheDocument()
})

test('«Расходы на склад» за месяц — с первого по последнее число, а не только первое', async () => {
  backend([glove])
  const periods: string[] = []
  server.use(http.get('*/api/supplies/spending', ({ request }) => {
    const url = new URL(request.url)
    periods.push(`${url.searchParams.get('from')}..${url.searchParams.get('to')}`)
    return HttpResponse.json({ purchasedSom: 0, usedSom: 0, months: [], items: [], unpricedUsed: 0, unpricedDeliveries: 0, lossesSom: 0 } satisfies Schemas['SpendingView'])
  }))
  renderApp()
  await userEvent.click(await findSub('Расходы на склад'))
  // «‹ Ноябрь 2026 ›»: нажать на месяц — окошко с месяцами года, выбрать февраль
  const picker = await screen.findByRole('group', { name: 'Месяц расходов на склад' })
  await userEvent.click(within(picker).getByRole('button', { expanded: false }))
  const year = Number(todayIn().slice(0, 4))
  while (Number(within(picker).getByRole('dialog').querySelector('.mp-year b')!.textContent) > 2026) {
    await userEvent.click(within(picker).getByRole('button', { name: 'Предыдущий год' }))
  }
  expect(year).toBeGreaterThanOrEqual(2026)
  await userEvent.click(within(picker).getByRole('button', { name: 'Февраль 2026' }))
  await waitForSlow(() => expect(periods).toContain('2026-02-01..2026-02-28'))
})

test('«Чей склад» в карточке: админ переносит общий материал врачу одним выбором, список обновляется', async () => {
  const separate = { ...me, clinic: { ...me.clinic!, separateSupplies: true } }
  backend([anesthetic], separate)
  const sent: unknown[] = []
  let moved: Supply = anesthetic
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([moved])),
    http.put('*/api/supplies/:id/owner', async ({ request }) => {
      sent.push(await request.json())
      moved = { ...anesthetic, doctorId: 2, doctorName: 'Дастан Т.' }
      return HttpResponse.json({ supply: moved, services: ['Пломба'] } satisfies Schemas['SupplyControllerOwnerChanged'])
    }),
  )
  renderApp()
  // Колонка — «Склад» (на телефоне подпись слева у ячейки: «Склад  общий», а не «Чей  общий», 2026-12-18)
  expect(await screen.findByRole('columnheader', { name: 'Склад' })).toBeInTheDocument()
  expect(screen.queryByRole('columnheader', { name: 'Чей' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('table', { name: 'Материалы' })).getByText('общий')).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  // «Чей склад» — в свёрнутых «Настройках» карточки
  await userEvent.click(within(screen.getByRole('complementary', { name: 'Материал' })).getByRole('button', { name: /^Настройки/ }))
  const owner = within(screen.getByRole('group', { name: 'Чей склад' }))
  await choose(owner.getByRole('button', { name: /^Чей склад:/ }), 'Дастан Т.')

  expect(await owner.findByRole('status')).toHaveTextContent('Перенесено в склад врача «Дастан Т.». История осталась.')
  expect(owner.getByText(/«обычно уходит» услуг: Пломба/)).toBeInTheDocument()
  expect(sent).toEqual([{ doctorId: 2 }])
  // Список перечитан: в колонке «Склад» — врач, в карточке — «Склад врача»
  const table = screen.getByRole('table', { name: 'Материалы' })
  expect(await within(table).findByText('Дастан Т.')).toBeInTheDocument()
  expect(screen.getByRole('complementary', { name: 'Материал' })).toHaveTextContent('Склад врача: Дастан Т.')
})

test('«Чей склад»: дубль названия у врача — текст ошибки 409', async () => {
  backend([anesthetic], { ...me, clinic: { ...me.clinic!, separateSupplies: true } })
  server.use(http.put('*/api/supplies/:id/owner', () => HttpResponse.json(
    { status: 409, code: 'name-taken', detail: 'У врача Дастан Т. уже есть «Анестетик» — спишите остаток или переименуйте один из них' },
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  )))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  // «Чей склад» — в свёрнутых «Настройках» карточки
  await userEvent.click(within(screen.getByRole('complementary', { name: 'Материал' })).getByRole('button', { name: /^Настройки/ }))
  const owner = within(screen.getByRole('group', { name: 'Чей склад' }))
  await choose(owner.getByRole('button', { name: /^Чей склад:/ }), 'Дастан Т.')
  expect(await owner.findByRole('alert')).toHaveTextContent('У врача Дастан Т. уже есть «Анестетик»')
})

test('«Чей склад» не видно: один склад на всех или врач', async () => {
  backend([anesthetic])
  const { unmount } = renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  expect(screen.getByRole('complementary', { name: 'Материал' })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Чей склад' })).not.toBeInTheDocument()
  unmount()

  backend([anesthetic], { ...me, admin: false, clinic: { ...me.clinic!, separateSupplies: true } })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  expect(screen.getByRole('complementary', { name: 'Материал' })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Чей склад' })).not.toBeInTheDocument()
})

test('стартовый материал без остатка — «не внесён», а не «закончился», и не в «Только заканчивается»', async () => {
  const fresh: Supply = { id: 9, name: 'Слепочная масса', unit: 'уп', quantity: 0, minQuantity: 0, low: false }
  backend([glove, cotton, fresh])
  renderApp()
  const row = (await screen.findByRole('button', { name: 'Слепочная масса' })).closest('tr')!
  expect(row).toHaveTextContent('не внесён')
  expect(row).not.toHaveTextContent('закончился')
  expect((await screen.findByRole('button', { name: 'Валики' })).closest('tr')!).toHaveTextContent('закончился')
  await userEvent.click(within(row).getByRole('button', { name: 'Слепочная масса' }))
  expect(await screen.findByText(/Остаток не внесён/)).toBeInTheDocument()
})

test('нажимается вся строка: клик по «осталось» открывает карточку, «−1» — списывает и не открывает', async () => {
  const moves = backend([glove, anesthetic])
  renderApp()
  const table = await screen.findByRole('table', { name: 'Материалы' })
  const row = within(table).getByRole('row', { name: /Перчатки/ })
  expect(row).toHaveClass('clickable')
  expect(row).not.toHaveAttribute('tabindex')

  await userEvent.click(within(row).getByRole('button', { name: 'Списать 1: Перчатки' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Списано 1 уп: Перчатки')
  expect(moves).toEqual([{ delta: -1 }])
  expect(screen.queryByRole('complementary', { name: 'Материал' })).not.toBeInTheDocument()

  await userEvent.click(within(row).getByText('3 уп'))
  const panel = await screen.findByRole('complementary', { name: 'Материал' })
  expect(panel).toHaveTextContent('Перчатки')
})

test('нажимается вся строка: выделение текста не открывает; название — кнопка с клавиатуры', async () => {
  backend([glove])
  renderApp()
  const table = await screen.findByRole('table', { name: 'Материалы' })
  const cell = within(table).getByText('3 уп')
  // Протянули мышью по «минимуму» — хотели скопировать, а не открыть
  // (fireEvent: userEvent при нажатии сам снимает выделение, как браузер при простом клике)
  window.getSelection()!.selectAllChildren(cell)
  fireEvent.click(cell)
  expect(screen.queryByRole('complementary', { name: 'Материал' })).not.toBeInTheDocument()
  window.getSelection()!.removeAllRanges()

  const name = within(table).getByRole('button', { name: 'Перчатки' })
  name.focus()
  await userEvent.keyboard('{Enter}')
  expect(await screen.findByRole('complementary', { name: 'Материал' })).toHaveTextContent('Перчатки')
})

test('«Удалить материал»: врач — только свой (своего склада), общий клиники — руководитель', async () => {
  const doctor = { ...me, admin: false, clinic: { ...me.clinic!, separateSupplies: true } }
  const own: Supply = { ...glove, doctorId: me.doctorId!, doctorName: 'Айгерим С.' }
  backend([own, anesthetic], doctor)
  const removed: string[] = []
  server.use(http.delete('*/api/supplies/:id', ({ params }) => { removed.push(String(params.id)); return new HttpResponse(null, { status: 204 }) }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Анестетик' }))
  const panel = () => screen.getByRole('complementary', { name: 'Материал' })
  const settings = within(panel()).queryByRole('button', { name: /^Настройки/ })
  if (settings) await userEvent.click(settings)
  expect(within(panel()).queryByRole('button', { name: 'Удалить материал' })).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Перчатки' }))
  const settings2 = within(panel()).queryByRole('button', { name: /^Настройки/ })
  if (settings2 && settings2.getAttribute('aria-expanded') !== 'true') await userEvent.click(settings2)
  await userEvent.click(within(panel()).getByRole('button', { name: 'Удалить материал' }))
  await waitForSlow(() => expect(removed).toEqual([String(own.id)]))
  vi.restoreAllMocks()
})

test('«Пересчитать склад»: список с «по учёту», вводят «насчитали», разница видна; на сервер — только заполненные строки', async () => {
  backend([glove, anesthetic, cotton])
  const sent: Schemas['SupplyControllerRecount'][] = []
  server.use(http.post('*/api/supplies/recount', async ({ request }) => {
    sent.push((await request.json()) as Schemas['SupplyControllerRecount'])
    return HttpResponse.json({ checked: 2, changed: 1, lost: 2, found: 0 } satisfies Schemas['SupplyServiceRecounted'])
  }))
  renderApp()
  await screen.findByRole('table', { name: 'Материалы' })
  await userEvent.click(screen.getByRole('button', { name: 'Пересчитать склад' }))
  const box = screen.getByRole('region', { name: 'Пересчитать склад' })
  expect(screen.queryByRole('table', { name: 'Материалы' })).not.toBeInTheDocument()
  const table = within(box).getByRole('table', { name: 'Пересчёт материалов' })
  expect(within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1]!.textContent))
    .toEqual(['2 карп.', '0 уп', '12 уп'])

  await userEvent.type(within(box).getByLabelText('Насчитали: Перчатки'), '10')
  await userEvent.type(within(box).getByLabelText('Насчитали: Анестетик'), '2')
  expect(table).toHaveTextContent('−2 уп')
  expect(table).toHaveTextContent('сошлось')
  await userEvent.click(within(box).getByRole('button', { name: 'Сохранить · 2, разница у 1' }))
  await waitForSlow(() => expect(sent).toEqual([{ items: [
    { supplyId: 2, expected: 2, actual: 2 },
    { supplyId: 1, expected: 12, actual: 10 },
  ] }]))
  expect(await within(box).findByRole('status')).toHaveTextContent('Пересчитано: 2. Поправлено: 1 · не нашли 2.')
})

test('«Пересчитать склад»: пока считали, остаток изменился — 409, текст сервера и «Обновить остатки»', async () => {
  backend([glove])
  server.use(http.post('*/api/supplies/recount', () => HttpResponse.json(
    { status: 409, code: 'recount-changed', detail: 'Пока считали, остаток изменился — «Перчатки»: было 12, стало 11 уп. Обновите список и проверьте эти строки' },
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } })))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Пересчитать склад' }))
  await userEvent.type(screen.getByLabelText('Насчитали: Перчатки'), '9')
  await userEvent.click(screen.getByRole('button', { name: /Сохранить/ }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('было 12, стало 11 уп')
  expect(within(alert).getByRole('button', { name: 'Обновить остатки' })).toBeInTheDocument()
})
