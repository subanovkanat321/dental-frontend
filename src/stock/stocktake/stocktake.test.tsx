import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { me, renderApp } from '../../test/fixtures'
import { choose } from '../../test/select'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'
import { ownerChoices } from './owners'
import { StocktakeDoc } from './StocktakeDoc'

type View = Schemas['StocktakeView']
type Line = Schemas['StocktakeViewLine']
type Sheet = Schemas['StocktakeViewSheet']
type Totals = Schemas['StocktakeViewTotals']
type Me = Schemas['BookingViewsMe']

beforeEach(() => {
  window.location.hash = '/stock/stocktake'
})
afterEach(() => {
  window.location.hash = ''
})

// Материалы и сотрудники вымышленные; пациентов в инвентаризации нет вовсе
const PRICE = 120
const lines = (): Line[] => [
  { id: 71, supplyId: 1, name: 'Перчатки', unit: 'уп', kind: 'MATERIAL', expected: 10, current: 10, gone: false },
  { id: 72, supplyId: 2, name: 'Анестетик', unit: 'карп.', kind: 'MATERIAL', expected: 4, current: 4, gone: false },
  { id: 73, supplyId: 5, name: 'Щётка зубная', unit: 'шт', kind: 'GOODS', expected: 8, current: 8, gone: false },
]
/** Итоги так, как их считает сервер: посчитано, расхождения, суммы по цене 120 сом за штуку. */
function totalsOf(list: Line[]): Totals {
  const diffs = list.filter((l) => l.actual != null && !l.gone && l.actual !== l.expected)
  const sum = (sign: number) => diffs.reduce((s, l) => s + Math.max(0, sign * (l.actual! - l.expected)) * PRICE, 0)
  return {
    total: list.length, counted: list.filter((l) => l.actual != null).length, diffs: diffs.length,
    changed: list.filter((l) => !l.gone && l.current != null && l.current !== l.expected).length,
    shortageSom: sum(-1), surplusSom: sum(1), unpriced: 0,
  }
}
function sheetOf(list: Line[], over: Partial<View> = {}): Sheet {
  return {
    stocktake: { id: 7, status: 'DRAFT', owner: 'ALL', startedAt: '2026-12-20T08:00:00Z', startedBy: 'Айгерим Садыкова', note: '', totals: totalsOf(list), ...over },
    lines: list,
  }
}
const counted = (): Line[] => {
  const [gloves, anesthetic, brush] = lines()
  return [{ ...gloves!, actual: 7, diffSom: -360 }, { ...anesthetic!, actual: 4 }, brush!]
}

/** Фальшивый сервер инвентаризаций: помнит лист и всё, что ему прислали. */
function backend(o: { list?: View[]; sheet?: Sheet; me?: Me } = {}) {
  const state = {
    list: o.list ?? (o.sheet ? [o.sheet.stocktake] : []), sheet: o.sheet,
    started: [] as unknown[], puts: [] as unknown[], rebased: [] as unknown[], posted: [] as unknown[], filled: 0, cancelled: 0,
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(o.me ?? me)),
    http.get('*/api/stocktakes', () => HttpResponse.json(state.list satisfies View[])),
    http.get('*/api/stocktakes/:id', () => (state.sheet
      ? HttpResponse.json(state.sheet satisfies Sheet)
      : HttpResponse.json({ detail: 'Инвентаризация не найдена' }, { status: 404 }))),
    http.post('*/api/stocktakes', async ({ request }) => {
      state.started.push(await request.json())
      state.sheet = sheetOf(lines())
      return HttpResponse.json(state.sheet satisfies Sheet, { status: 201 })
    }),
    http.put('*/api/stocktakes/:id/lines', async ({ request }) => {
      const body = (await request.json()) as { items: { lineId: number; actual?: number }[] }
      state.puts.push(body)
      const sheet = state.sheet!
      const changed = body.items.map((f) => {
        const l = sheet.lines.find((x) => x.id === f.lineId)!
        l.actual = f.actual
        l.diffSom = f.actual != null && f.actual !== l.expected ? (f.actual - l.expected) * PRICE : undefined
        return l
      })
      sheet.stocktake.totals = totalsOf(sheet.lines)
      return HttpResponse.json({ totals: sheet.stocktake.totals, lines: changed } satisfies Schemas['StocktakeViewSaved'])
    }),
    http.post('*/api/stocktakes/:id/fill', () => {
      state.filled++
      const sheet = state.sheet!
      for (const l of sheet.lines) l.actual ??= l.expected
      sheet.stocktake.totals = totalsOf(sheet.lines)
      return HttpResponse.json(sheet satisfies Sheet)
    }),
    http.post('*/api/stocktakes/:id/rebase', async ({ request }) => {
      state.rebased.push(await request.json())
      const sheet = state.sheet!
      for (const l of sheet.lines) {
        l.expected = l.current ?? l.expected
        l.diffSom = l.actual != null && l.actual !== l.expected ? (l.actual - l.expected) * PRICE : undefined
      }
      sheet.stocktake.totals = totalsOf(sheet.lines)
      return HttpResponse.json(sheet satisfies Sheet)
    }),
    http.post('*/api/stocktakes/:id/post', async ({ request }) => {
      const body = (await request.json()) as { note?: string }
      state.posted.push(body)
      const sheet = state.sheet!
      state.sheet = {
        stocktake: { ...sheet.stocktake, status: 'DONE', postedAt: '2026-12-20T09:00:00Z', postedBy: 'Айгерим Садыкова', note: body.note ?? '' },
        lines: sheet.lines.map((l) => ({ ...l, applied: l.actual != null ? l.actual - l.expected : undefined })),
      }
      return HttpResponse.json(state.sheet satisfies Sheet)
    }),
    http.delete('*/api/stocktakes/:id', () => {
      state.cancelled++
      state.sheet = undefined
      state.list = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return state
}

const row = (name: string) => screen.getByLabelText(`Факт: ${name}`).closest('li')!
const shownNames = () => within(screen.getByRole('list', { name: 'Позиции' })).getAllByRole('listitem').map((li) => within(li).getByRole('textbox').getAttribute('aria-label'))

test('список: незавершённая — с прогрессом и «Продолжить»; история — дата, что считали, кто, позиций, расхождение в сомах', async () => {
  const draft = sheetOf(counted()).stocktake
  const done: View = {
    id: 5, status: 'DONE', owner: 'ALL', kind: 'GOODS', startedAt: '2026-12-10T05:00:00Z', startedBy: 'Айгерим Садыкова', postedAt: '2026-12-10T06:30:00Z',
    postedBy: 'Дастан Т.', note: 'плановая', totals: { total: 12, counted: 12, diffs: 2, changed: 0, shortageSom: 840, surplusSom: 0, unpriced: 0 },
  }
  backend({ list: [draft, done] })
  renderApp()
  const drafts = await screen.findByRole('list', { name: 'Незавершённые инвентаризации' })
  expect(within(drafts).getByText('Идёт: Весь склад')).toBeInTheDocument()
  expect(within(drafts).getByText('начал(а) Айгерим Садыкова · 20 дек, 14:00')).toBeInTheDocument()
  expect(within(drafts).getByRole('progressbar', { name: 'Посчитано 2 из 3' })).toHaveAttribute('aria-valuenow', '2')
  expect(within(drafts).getByRole('button', { name: 'Продолжить: Весь склад' })).toBeInTheDocument()
  // Главная кнопка — «Продолжить»; «Начать» при незавершённой — вторичная
  expect(screen.getByRole('button', { name: 'Начать' })).not.toHaveClass('primary')

  const history = screen.getByRole('table', { name: 'Проведённые инвентаризации' })
  expect(within(history).getAllByRole('columnheader').map((h) => h.textContent))
    .toEqual(['Проведена', 'Что считали', 'Кто провёл', 'Позиций', 'Расхождений', 'Недостача', 'Излишек'])
  expect(within(within(history).getAllByRole('row')[1]!).getAllByRole('cell').map((c) => c.textContent))
    .toEqual(['10 дек 2026', 'Весь склад · товары', 'Дастан Т.', '12', '2', '840 сом', '—'])
})

test('инвентаризаций ещё не было — подсказка; «Начать» с выбором раздела и склада открывает лист пересчёта', async () => {
  const separate: Me = { ...me, clinic: { ...me.clinic!, separateSupplies: true } }
  const state = backend({ me: separate })
  renderApp()
  expect(await screen.findByText('Инвентаризаций пока не было')).toBeInTheDocument()
  const form = screen.getByRole('form', { name: 'Новая инвентаризация' })
  await userEvent.click(within(form).getByRole('button', { name: 'Материалы' }))
  await choose(within(form).getByLabelText('Чей склад'), 'Общий склад')
  await userEvent.click(within(form).getByRole('button', { name: 'Начать' }))
  const sheet = await screen.findByRole('region', { name: 'Лист пересчёта' })
  expect(state.started).toEqual([{ owner: 'SHARED', kind: 'MATERIAL' }])
  expect(within(sheet).getByRole('progressbar', { name: 'Посчитано 0 из 3' })).toBeInTheDocument()
  expect(shownNames()).toEqual(['Факт: Перчатки', 'Факт: Анестетик', 'Факт: Щётка зубная'])
  // Пока ничего не посчитано — проводить нечего
  expect(within(sheet).getByRole('button', { name: 'Провести' })).toBeDisabled()
})

test('позиции уже считают в другой инвентаризации (409): текст сервера и «Открыть её»', async () => {
  const state = backend({ sheet: sheetOf(counted()), list: [] })
  server.use(http.post('*/api/stocktakes', async ({ request }) => {
    state.started.push(await request.json())
    return HttpResponse.json({ detail: 'Эти позиции уже считают в другой инвентаризации — закончите или отмените её', code: 'stocktake-busy', stocktakeId: 7 }, { status: 409 })
  }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Начать' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Эти позиции уже считают в другой инвентаризации')
  // Склад один на всех — считаем весь; раздел не выбран — и материалы, и товары
  expect(state.started).toEqual([{ owner: 'ALL' }])
  await userEvent.click(screen.getByRole('button', { name: 'Открыть её' }))
  expect(await screen.findByRole('region', { name: 'Лист пересчёта' })).toBeInTheDocument()
  expect(screen.getByLabelText('Факт: Перчатки')).toHaveValue('7')
})

test('лист: факт сохраняется сам, расхождение видно сразу, сумма — от сервера; «✓» — как в учёте; фильтр не прячет строку под пальцем; стереть — «не посчитано»', async () => {
  const state = backend({ sheet: sheetOf(lines()) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  const sheet = await screen.findByRole('region', { name: 'Лист пересчёта' })

  await user.type(screen.getByLabelText('Факт: Перчатки'), '7')
  // Расхождение и счётчик — сразу, не дожидаясь сервера
  expect(within(row('Перчатки')).getByText(/−3 уп/)).toBeInTheDocument()
  expect(within(sheet).getByRole('progressbar', { name: 'Посчитано 1 из 3' })).toBeInTheDocument()
  await waitForSlow(() => expect(state.puts).toEqual([{ items: [{ lineId: 71, actual: 7 }] }]))
  // Сумма расхождения и итог — из ответа сервера
  await waitForSlow(() => expect(row('Перчатки')).toHaveTextContent('−3 уп · ≈ 360 сом'))
  expect(screen.getByText('Недостача').closest('li')).toHaveTextContent('≈ 360 сом')
  expect(screen.getByText(/^Сохранено/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Как в учёте: Анестетик' }))
  expect(screen.getByLabelText('Факт: Анестетик')).toHaveValue('4')
  expect(within(row('Анестетик')).getByText('сошлось')).toBeInTheDocument()
  await waitForSlow(() => expect(state.puts[1]).toEqual({ items: [{ lineId: 72, actual: 4 }] }))

  // «Не посчитано»: одна строка; вписали число — она остаётся на месте, хотя уже посчитана
  await user.click(within(sheet).getByRole('button', { name: 'Не посчитано · 1' }))
  expect(shownNames()).toEqual(['Факт: Щётка зубная'])
  await user.type(screen.getByLabelText('Факт: Щётка зубная'), '9')
  expect(within(sheet).getByRole('button', { name: 'Не посчитано · 0' })).toHaveAttribute('aria-pressed', 'true')
  expect(shownNames()).toEqual(['Факт: Щётка зубная'])
  expect(within(row('Щётка зубная')).getByText(/\+1 шт/)).toBeInTheDocument()
  await waitForSlow(() => expect(state.puts[2]).toEqual({ items: [{ lineId: 73, actual: 9 }] }))

  // Стёрли число — строка снова «не посчитана»: на сервер уходит строка без количества
  await user.click(within(sheet).getByRole('button', { name: 'Все · 3' }))
  await user.clear(screen.getByLabelText('Факт: Перчатки'))
  expect(within(sheet).getByRole('progressbar', { name: 'Посчитано 2 из 3' })).toBeInTheDocument()
  await waitForSlow(() => expect(state.puts[3]).toEqual({ items: [{ lineId: 71 }] }))
  await waitForSlow(() => expect(screen.getByText('Недостача').closest('li')).toHaveTextContent('нет'))
}, 30_000)

test('сохранилось — поле и счётчик не откатываются к прежнему ни на миг', async () => {
  const state = backend({ sheet: sheetOf(lines()) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  const field = await screen.findByLabelText<HTMLInputElement>('Факт: Перчатки')
  await user.type(field, '7')
  const bar = screen.getByRole('progressbar', { name: 'Посчитано 1 из 3' })
  const seen: (string | null)[] = []
  const watch = new MutationObserver(() => seen.push(bar.getAttribute('aria-label')))
  watch.observe(bar, { attributes: true })
  await waitForSlow(() => expect(state.puts).toHaveLength(1))
  await waitForSlow(() => expect(row('Перчатки')).toHaveTextContent('≈ 360 сом'))
  watch.disconnect()
  expect(seen.filter((label) => label !== 'Посчитано 1 из 3')).toEqual([])
  expect(field).toHaveValue('7')
})

test('«Непосчитанные — как в учёте»: после подтверждения сервер заполняет пустые строки', async () => {
  const state = backend({ sheet: sheetOf(counted()) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  await user.click(await screen.findByRole('button', { name: 'Непосчитанные — как в учёте' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Не посчитано позиций: 1. Поставить им «как в учёте»?')
  await user.click(within(dialog).getByRole('button', { name: 'Поставить' }))
  await waitForSlow(() => expect(screen.getByLabelText('Факт: Щётка зубная')).toHaveValue('8'))
  expect(state.filled).toBe(1)
  expect(screen.getByRole('progressbar', { name: 'Посчитано 3 из 3' })).toBeInTheDocument()
  // Все посчитаны — кнопка больше не нужна
  expect(screen.queryByRole('button', { name: 'Непосчитанные — как в учёте' })).not.toBeInTheDocument()
})

test('«Провести»: подтверждение со свежими итогами, комментарий уходит на сервер, открывается проведённая ведомость', async () => {
  const state = backend({ sheet: sheetOf(counted()) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  await user.type(await screen.findByLabelText(/Комментарий к инвентаризации/), 'плановая')
  await user.click(screen.getByRole('button', { name: 'Провести' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Провести инвентаризацию? Посчитано 2 из 3.')
  expect(dialog).toHaveTextContent('Расхождений: 1 — остатки этих позиций поправятся.')
  expect(dialog).toHaveTextContent('Не посчитано: 1 — их остатки не изменятся.')
  expect(dialog).toHaveTextContent('После проведения изменить документ нельзя.')
  await user.click(within(dialog).getByRole('button', { name: 'Провести' }))

  const doc = await screen.findByRole('region', { name: 'Проведённая инвентаризация' })
  expect(state.posted).toEqual([{ note: 'плановая' }])
  expect(within(doc).getByRole('status')).toHaveTextContent('Инвентаризация проведена: остатки поправлены у 1 позиции.')
  expect(within(doc).getByText(/проведена 20 дек, 15:00 · Айгерим Садыкова/)).toBeInTheDocument()
  expect(within(doc).getByText('плановая')).toBeInTheDocument()
  // Проведённую не правят: полей и «Провести» больше нет
  expect(within(doc).queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Провести' })).not.toBeInTheDocument()
  const rows = () => within(within(doc).getByRole('table', { name: 'Позиции инвентаризации' })).getAllByRole('row').slice(1)
    .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
  // Сначала — расхождения; «Все» — весь лист, непосчитанное так и подписано
  expect(rows()).toEqual([['Перчатки', '10 уп', '7 уп', '−3 уп', '−360 сом']])
  await user.click(within(doc).getByRole('button', { name: 'Все · 3' }))
  expect(rows().slice(1)).toEqual([['Анестетик', '4 карп.', '4 карп.', 'сошлось', '—'], ['Щётка зубная', '8 шт', 'не считали', '—', '—']])
})

test('остаток изменился после начала: предупреждение, у строки — «Сверить с текущим», после сверки расхождение считается от нового учёта', async () => {
  const [gloves, ...rest] = counted()
  const state = backend({ sheet: sheetOf([{ ...gloves!, current: 8 }, ...rest]) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  expect(await screen.findByText(/остаток изменился у 1 позиции/)).toBeInTheDocument()
  expect(row('Перчатки')).toHaveTextContent('Сейчас в учёте 8 уп — остаток менялся после начала.')
  await user.click(screen.getByRole('button', { name: 'Сверить с текущим остатком: Перчатки' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('В учёте строки станет 8 уп.')
  await user.click(within(dialog).getByRole('button', { name: 'Сверить' }))
  await waitForSlow(() => expect(state.rebased).toEqual([{ lineIds: [71] }]))
  await waitForSlow(() => expect(row('Перчатки')).toHaveTextContent('−1 уп'))
  expect(screen.queryByText(/остаток изменился у/)).not.toBeInTheDocument()
})

test('«Отменить инвентаризацию»: после подтверждения черновик удаляется, открывается список', async () => {
  const state = backend({ sheet: sheetOf(counted()) })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  await user.click(await screen.findByRole('button', { name: 'Отменить инвентаризацию' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Остатки на складе не изменятся.')
  await user.click(within(dialog).getByRole('button', { name: 'Отменить инвентаризацию' }))
  expect(await screen.findByText('Инвентаризаций пока не было')).toBeInTheDocument()
  expect(state.cancelled).toBe(1)
  expect(screen.queryByRole('region', { name: 'Лист пересчёта' })).not.toBeInTheDocument()
})

test('пока считали здесь, инвентаризацию провели с другого устройства (409): вместо листа — проведённая ведомость', async () => {
  const state = backend({ sheet: sheetOf(counted()) })
  server.use(http.put('*/api/stocktakes/:id/lines', () => {
    const sheet = state.sheet!
    state.sheet = { stocktake: { ...sheet.stocktake, status: 'DONE', postedAt: '2026-12-20T09:00:00Z', postedBy: 'Дастан Т.' }, lines: sheet.lines }
    return HttpResponse.json({ detail: 'Инвентаризация уже проведена — изменить её нельзя', code: 'stocktake-closed' }, { status: 409 })
  }))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  await user.type(await screen.findByLabelText('Факт: Щётка зубная'), '8')
  const doc = await waitForSlow(() => screen.getByRole('region', { name: 'Проведённая инвентаризация' }))
  expect(within(doc).getByRole('status')).toHaveTextContent('Эту инвентаризацию уже провели с другого устройства')
})

test('отменить уже проведённую нельзя (409): вместо листа — проведённая инвентаризация, черновик не удалён', async () => {
  const state = backend({ sheet: sheetOf(counted()) })
  server.use(http.delete('*/api/stocktakes/:id', () => {
    const sheet = state.sheet!
    state.sheet = { stocktake: { ...sheet.stocktake, status: 'DONE', postedAt: '2026-12-20T09:00:00Z', postedBy: 'Дастан Т.' }, lines: sheet.lines }
    return HttpResponse.json({ detail: 'Инвентаризация уже проведена — отменить её нельзя', code: 'stocktake-closed' }, { status: 409 })
  }))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Продолжить: Весь склад' }))
  await user.click(await screen.findByRole('button', { name: 'Отменить инвентаризацию' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отменить инвентаризацию' }))
  const doc = await screen.findByRole('region', { name: 'Проведённая инвентаризация' })
  expect(within(doc).getByRole('status')).toHaveTextContent('Эту инвентаризацию уже провели с другого устройства')
  expect(state.cancelled).toBe(0)
})

test('ассистент денег склада не видит: в проведённой — число расхождений вместо сумм и нет колонки «Сумма»', () => {
  const assistant: Me = { ...me, doctor: false, admin: false, doctorId: undefined, assistantOf: [1] }
  const [gloves, anesthetic, brush] = counted()
  // Сервер ассистенту сумм не присылает вовсе
  const sheet = sheetOf([{ ...gloves!, diffSom: undefined, applied: -3 }, anesthetic!, brush!], { status: 'DONE', postedAt: '2026-12-20T09:00:00Z', postedBy: 'Дастан Т.' })
  sheet.stocktake.totals = { ...sheet.stocktake.totals, shortageSom: undefined, surplusSom: undefined }
  render(<StocktakeDoc sheet={sheet} me={assistant} back={null} notice={null} />)
  expect(screen.getByText('Расхождений').closest('li')).toHaveTextContent('1')
  expect(screen.queryByText('Недостача')).not.toBeInTheDocument()
  expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Позиция', 'В учёте', 'Факт', 'Разница'])
})

test('чей склад можно считать: склад один — выбора нет; руководитель — любой и весь разом; врач — свой и общий; ассистент — общий и склады своих врачей', () => {
  expect(ownerChoices(me)).toEqual([])
  const separate: Me = { ...me, clinic: { ...me.clinic!, separateSupplies: true } }
  expect(ownerChoices(separate).map((o) => o.label)).toEqual(['Весь склад клиники', 'Общий склад', 'Мой склад', 'Склад: Дастан Т.'])
  expect(ownerChoices({ ...separate, admin: false }).map((o) => o.label)).toEqual(['Мой склад', 'Общий склад'])
  expect(ownerChoices({ ...separate, doctor: false, admin: false, doctorId: undefined, assistantOf: [2] }).map((o) => [o.label, o.owner, o.doctorId]))
    .toEqual([['Общий склад', 'SHARED', undefined], ['Склад: Дастан Т.', 'DOCTOR', 2]])
})
