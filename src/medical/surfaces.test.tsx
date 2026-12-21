import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ConfirmHost } from '../layout/Confirm'
import { MedicalRecord } from './MedicalRecord'
import { stateText, surfacesText, visitToothText } from './toothStates'
import { medTab } from '../test/fixtures'
import { server } from '../test/server'

// Поверхности зуба (V161), выбор нескольких зубов и «На весь экран» в медкарте. Пациент вымышленный
type Tooth = Schemas['ToothView']
type Step = Schemas['TreatmentStepView']

function backend(initial: Tooth[] = []) {
  let teeth = [...initial]
  let plan: Step[] = []
  const calls: { put: unknown[]; batch: unknown[]; plan: unknown[] } = { put: [], batch: [], plan: [] }
  server.use(
    http.get('*/api/patients/2/teeth', () => HttpResponse.json(teeth)),
    http.put('*/api/patients/2/teeth/:n', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['ChartControllerUpdate']
      calls.put.push({ number: Number(params.n), ...body })
      teeth = [...teeth.filter((t) => t.number !== Number(params.n)),
        { number: Number(params.n), state: body.state, surfaces: body.surfaces as Tooth['surfaces'], note: body.note }]
      return HttpResponse.json(teeth)
    }),
    http.post('*/api/patients/2/teeth/batch', async ({ request }) => {
      const body = (await request.json()) as Schemas['ChartControllerMany']
      calls.batch.push(body)
      const numbers = body.numbers ?? []
      teeth = [...teeth.filter((t) => !numbers.includes(t.number)),
        ...numbers.map((n) => ({ number: n, state: body.state, surfaces: body.surfaces as Tooth['surfaces'],
          endo: body.endo ?? teeth.find((t) => t.number === n)?.endo }))]
      return HttpResponse.json(teeth)
    }),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(plan)),
    http.post('*/api/patients/2/plan/batch', async ({ request }) => {
      const body = (await request.json()) as Schemas['ChartControllerSteps']
      calls.plan.push(body)
      plan = (body.teeth ?? []).map((tooth, i) => ({ id: i + 1, tooth, title: body.title, priceSom: body.priceSom, stage: body.stage ?? 1 }))
      return HttpResponse.json(plan)
    }),
    http.get('*/api/patients/2/teeth/history', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json({})),
    http.get('*/api/anamnesis/questions', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan/message', () => HttpResponse.json({ text: '' })),
    http.get('*/api/patients/2/plan/offers', () => HttpResponse.json([])),
  )
  return calls
}

function open(readOnly = false) {
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}>
    <MedicalRecord patient={{ id: 2, fullName: 'Вымышленная Пациентка', telegram: false }} onBack={() => {}} readOnly={readOnly} />
    <ConfirmHost />
  </QueryClientProvider>)
}

test('запись поверхностей: МО, у резцов — режущий край, у верхних — нёбная', () => {
  expect(surfacesText(36, ['O', 'M'])).toBe('МО')
  expect(surfacesText(11, ['O', 'L'])).toBe('РН')
  expect(surfacesText(46, ['D', 'L', 'B'])).toBe('ДВЯ')
  expect(stateText(36, 'CARIES', ['M', 'O'])).toBe('Кариес (МО)')
  // У коронки поверхностей не бывает — и не пишем
  expect(stateText(36, 'CROWN', ['O'])).toBe('Коронка')
  expect(visitToothText({ number: 36, state: 'FILLING', surfaces: ['O', 'D'], note: 'композит' })).toBe('36 · Пломба (ОД) · композит')
})

test('поверхности: выбрать в кружке → «МО» в тексте и на рисунке, в запросе — коды латиницей', async () => {
  const calls = backend([{ number: 16, state: 'FILLING', surfaces: ['O', 'D'] }])
  open()
  // Отмеченные поверхности — в подписи зуба и в списке
  expect(await screen.findByRole('button', { name: 'Зуб 16: Пломба (ОД)' })).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Отмеченные зубы' })).toHaveTextContent(/Пломба.*16 ОД/)

  await userEvent.click(screen.getByRole('button', { name: 'Зуб 36: Здоров' }))
  const editor = screen.getByRole('form', { name: 'Зуб 36' })
  // У здорового зуба кружка нет — поверхности только у кариеса, лечения и пломбы
  expect(within(editor).queryByRole('group', { name: 'Поверхности зуба 36' })).not.toBeInTheDocument()
  await userEvent.click(within(editor).getByRole('button', { name: /Кариес/ }))
  const ring = within(editor).getByRole('group', { name: 'Поверхности зуба 36' })
  await userEvent.click(within(ring).getByRole('button', { name: 'окклюзионная (О)' }))
  // С клавиатуры: фокус на часть кружка и пробел
  within(ring).getByRole('button', { name: 'мезиальная (М)' }).focus()
  await userEvent.keyboard(' ')
  expect(within(ring).getByRole('button', { name: 'мезиальная (М)' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(editor).getByText('МО')).toBeInTheDocument()
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

  expect(await screen.findByRole('button', { name: 'Зуб 36: Кариес (МО)' })).toBeInTheDocument()
  expect(calls.put).toEqual([{ number: 36, state: 'CARIES', surfaces: ['M', 'O'], endo: 'NONE' }])
  // На рисунке зуба закрашены те же поверхности
  const glyph = screen.getByRole('button', { name: 'Зуб 36: Кариес (МО)' }).querySelector('.tooth-glyph [data-part=surfaces]')!
  expect([...glyph.querySelectorAll('[data-surface]')].map((x) => x.getAttribute('data-surface'))).toEqual(['O', 'M'])

  // Поменяли на коронку — поверхности не отправляем
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 36: Кариес (МО)' }))
  const again = screen.getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(again).getByRole('button', { name: /Коронка/ }))
  await userEvent.click(within(again).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toHaveLength(2))
  expect(calls.put[1]).toEqual({ number: 36, state: 'CROWN', surfaces: [], endo: 'NONE' })
})

test('выбор зубов без отдельной кнопки: 1 зуб — его карточка, 2 — общая панель, ещё раз — снять; Esc — снять всё', async () => {
  backend([{ number: 16, state: 'CARIES', surfaces: ['O'] }])
  open()
  // Кнопки «Несколько зубов» больше нет (владелец 2026-12-10)
  expect(await screen.findByRole('button', { name: /^Зуб 16: Кариес/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Несколько/ })).not.toBeInTheDocument()
  expect(screen.getByText(/нажмите несколько — поставите им одно состояние/)).toBeInTheDocument()
  // Один зуб — карточка этого зуба: состояние, поверхности, история
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 16: Кариес/ }))
  const editor = screen.getByRole('form', { name: 'Зуб 16' })
  expect(within(editor).getByRole('button', { name: /Кариес/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /^Зуб 16: Кариес/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
  // «＋ Выбрать несколько зубов» — к карте, выбор остаётся
  await userEvent.click(within(editor).getByRole('button', { name: '＋ Выбрать несколько зубов' }))
  expect(screen.getByRole('form', { name: 'Зуб 16' })).toBeInTheDocument()
  // Второй зуб — общая панель вместо карточки
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 26: Здоров' }))
  expect(screen.queryByRole('form', { name: 'Зуб 16' })).not.toBeInTheDocument()
  const panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  expect(within(panel).getByRole('heading')).toHaveTextContent('Выбрано зубов: 2')
  expect(within(within(panel).getByRole('list', { name: 'Выбранные зубы' })).getAllByRole('listitem').map((li) => li.textContent?.replace('✕', '')))
    .toEqual(['16', '26'])
  // Ещё раз на выбранный — снят; остался один — снова его карточка
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 26: Здоров' }))
  expect(screen.getByRole('button', { name: 'Зуб 26: Здоров' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('form', { name: 'Зуб 16' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 16: Кариес/ }))
  expect(screen.queryByRole('form', { name: 'Зуб 16' })).not.toBeInTheDocument()
  // Esc — снять весь выбор
  for (const n of [11, 21]) await userEvent.click(screen.getByRole('button', { name: `Зуб ${n}: Здоров` }))
  expect(screen.getByRole('region', { name: 'Действия с выбранными зубами' })).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Зуб 11: Здоров' })).toHaveAttribute('aria-pressed', 'false')
})

test('несколько зубов: галочки → одно состояние всем и «В план лечения» одним запросом; после — выбор с нуля', async () => {
  const calls = backend()
  open()
  for (const n of [26, 16, 36]) await userEvent.click(await screen.findByRole('button', { name: `Зуб ${n}: Здоров` }))
  expect(screen.queryByRole('form', { name: /^Зуб / })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Зуб 16: Здоров' })).toHaveAttribute('aria-pressed', 'true')
  const panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  expect(within(panel).getByRole('heading')).toHaveTextContent('Выбрано зубов: 3')
  // Чипы — по номеру; ✕ убирает один зуб (2026-12-09)
  const chips = within(panel).getByRole('list', { name: 'Выбранные зубы' })
  expect(within(chips).getAllByRole('listitem').map((li) => li.textContent?.replace('✕', ''))).toEqual(['16', '26', '36'])
  await userEvent.click(within(chips).getByRole('button', { name: 'Убрать зуб 36 из выбора' }))
  expect(screen.getByRole('button', { name: 'Зуб 36: Здоров' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 36: Здоров' }))

  // «В план лечения» — этап каждому выбранному
  await userEvent.click(within(panel).getByRole('button', { name: 'В план лечения' }))
  const form = within(panel).getByRole('form', { name: 'В план лечения выбранным зубам' })
  await userEvent.type(within(form).getByLabelText('Что сделать каждому зубу'), 'Пломба')
  await userEvent.type(within(form).getByLabelText('Цена за зуб, сом'), '2500')
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить 3 в план' }))
  await waitFor(() => expect(calls.plan).toEqual([{ teeth: [16, 26, 36], title: 'Пломба', priceSom: 2500, stage: 1 }]))
  await medTab('План лечения')
  expect(await screen.findByRole('list', { name: 'Этапы лечения' })).toHaveTextContent('16 · Пломба')
  await medTab('Зубы')

  // Снова выбрать и поставить «Кариес» с поверхностью О всем
  // В плане теперь есть этапы — в подписи зуба «по плану»
  for (const n of [16, 26]) await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Зуб ${n}: Здоров`) }))
  const again = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(again).getByRole('button', { name: /Кариес/ }))
  await userEvent.click(within(within(again).getByRole('group', { name: 'Поверхности выбранных зубов' }))
    .getByRole('button', { name: 'окклюзионная (режущий край) (О)' }))
  await userEvent.click(within(again).getByRole('button', { name: 'Поставить всем: кариес' }))
  await waitFor(() => expect(calls.batch).toEqual([{ numbers: [16, 26], state: 'CARIES', surfaces: ['O'] }]))
  expect(await screen.findByRole('button', { name: /^Зуб 26: Кариес \(О\)/ })).toBeInTheDocument()
  // Поставили — выбор снят: следующее нажатие открывает один зуб, а не копит к прошлым
  expect(screen.queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Зуб 16: Кариес/ })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 11: Здоров' }))
  expect(screen.getByRole('form', { name: 'Зуб 11' })).toBeInTheDocument()
})

test('один зуб: «Сохранить» — выбор снят, следующий зуб открывается один', async () => {
  const calls = backend()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Зуб 36: Здоров' }))
  const editor = screen.getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(editor).getByRole('button', { name: /Коронка/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toHaveLength(1))
  await waitFor(() => expect(screen.queryByRole('form', { name: 'Зуб 36' })).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 46: Здоров' }))
  expect(screen.getByRole('form', { name: 'Зуб 46' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
})

test('несколько зубов: каналы — «Не менять» по умолчанию, «Нет» снимает, «Пульпа удалена» ставит всем', async () => {
  const calls = backend([{ number: 16, state: 'FILLING', surfaces: ['O'], endo: 'CANALS_FILLED' }])
  open()
  for (const n of [16, 26]) await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Зуб ${n}: `) }))
  let panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Лечится/ }))
  await userEvent.click(within(within(panel).getByRole('group', { name: 'Каналы для всех выбранных' })).getByRole('button', { name: 'Нет' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: лечится' }))
  // На карте у 16 уже «Пломба» — «Поставить всем» затрёт её: сначала вопрос
  await userEvent.click(await screen.findByRole('button', { name: 'Заменить' }))
  await waitFor(() => expect(calls.batch).toEqual([{ numbers: [16, 26], state: 'TREATING', surfaces: [], endo: 'NONE' }]))
  expect(await screen.findByRole('button', { name: /^Зуб 16: Лечится$/ })).toBeInTheDocument()

  for (const n of [16, 26]) await userEvent.click(screen.getByRole('button', { name: new RegExp(`^Зуб ${n}: `) }))
  panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Лечится/ }))
  await userEvent.click(within(within(panel).getByRole('group', { name: 'Каналы для всех выбранных' })).getByRole('button', { name: 'Пульпа удалена' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: лечится' }))
  await waitFor(() => expect(calls.batch[1]).toEqual({ numbers: [16, 26], state: 'TREATING', surfaces: [], endo: 'PULP_REMOVED' }))
  expect(await screen.findByRole('button', { name: /^Зуб 26: Лечится, пульпа удалена/ })).toBeInTheDocument()
})

test('ассистент: нажатие — зуб с историей, один; несколько не выбрать; «На весь экран» есть', async () => {
  backend([{ number: 16, state: 'CARIES', surfaces: ['O'] }])
  open(true)
  expect(await screen.findByRole('button', { name: /^Зуб 16: Кариес \(О\)/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Несколько/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'На весь экран' })).toBeEnabled()
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 16: Кариес/ }))
  expect(screen.getByRole('group', { name: 'Зуб 16' })).toBeInTheDocument()
  // Второй зуб заменяет первый — общей панели у ассистента нет
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 26: Здоров' }))
  expect(screen.queryByRole('group', { name: 'Зуб 16' })).not.toBeInTheDocument()
  expect(screen.getByRole('group', { name: 'Зуб 26' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Зуб 26' })).not.toBeInTheDocument()
  // Ещё раз — закрыть
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 26: Здоров' }))
  expect(screen.queryByRole('group', { name: 'Зуб 26' })).not.toBeInTheDocument()
})

test('«На весь экран»: крупная карта без имени и заметок, нажать зуб — подпись; закрыть Esc и ✕', async () => {
  backend([{ number: 16, state: 'CARIES', surfaces: ['M', 'O'], note: 'рабочая заметка' }])
  open()
  const button = await screen.findByRole('button', { name: 'На весь экран' })
  await waitFor(() => expect(button).toBeEnabled())
  await userEvent.click(button)
  const full = screen.getByRole('dialog', { name: 'Карта зубов на весь экран' })
  expect(within(full).getAllByRole('button', { name: /^Зуб \d\d/ })).toHaveLength(32)
  // Имени пациента и заметки врача нет — экран видят другие; имя — только если включить
  expect(full).not.toHaveTextContent('Вымышленная Пациентка')
  expect(full).not.toHaveTextContent('рабочая заметка')
  expect(within(full).getByRole('button', { name: 'Закрыть «На весь экран»' })).toHaveFocus()
  await userEvent.click(within(full).getByRole('button', { name: 'Зуб 16 — кариес (МО)' }))
  expect(within(full).getByText('Зуб 16 — кариес (МО)', { selector: '.fs-caption' })).toBeInTheDocument()
  // «Ряды / Дуга» и на весь экран: те же 32 зуба в обоих видах
  await userEvent.click(within(full).getByRole('button', { name: 'Ряды' }))
  expect(within(full).getAllByRole('button', { name: /^Зуб \d\d/ })).toHaveLength(32)
  await userEvent.click(within(full).getByRole('button', { name: 'Дуга' }))
  expect(within(full).getByRole('button', { name: 'Дуга' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(full).getAllByRole('button', { name: /^Зуб \d\d/ }).length).toBeGreaterThanOrEqual(16)
  await userEvent.click(within(full).getByRole('checkbox', { name: 'Имя пациента' }))
  expect(full).toHaveTextContent('Вымышленная Пациентка')

  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Карта зубов на весь экран' })).not.toBeInTheDocument()
  // Медкарта под слоем осталась
  expect(screen.getByRole('heading', { name: 'Медкарта · Вымышленная Пациентка' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'На весь экран' }))
  await userEvent.click(screen.getByRole('button', { name: 'Закрыть «На весь экран»' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('зуб здоров, но в плане: в карточке — что в плане и «Открыть план ›» (иначе кажется, что «Здоров» не сохранился)', async () => {
  backend()
  server.use(http.get('*/api/patients/2/plan', () => HttpResponse.json([
    { id: 1, tooth: 36, title: 'Пломба', stage: 1 }, { id: 2, tooth: 36, title: 'Каналы', stage: 1 },
    { id: 3, tooth: 36, title: 'Осмотр', stage: 1, doneAt: '2026-12-01T04:00:00Z' }, { id: 4, tooth: 46, title: 'Коронка', stage: 1 },
  ] satisfies Step[])))
  open()
  await userEvent.click(await screen.findByRole('button', { name: /^Зуб 36: Здоров/ }))
  const editor = screen.getByRole('form', { name: 'Зуб 36' })
  // Только невыполненные этапы этого зуба
  expect(within(editor).getByText('Пломба, Каналы').closest('p')).toHaveTextContent(/^В плане лечения: Пломба, Каналы — на схеме красным/)
  await userEvent.click(within(editor).getByRole('button', { name: 'Открыть план ›' }))
  expect(await screen.findByRole('tab', { name: /^План лечения/, selected: true })).toBeInTheDocument()
})

test('«Зуб крупно» у зуба в плане: «Сейчас / Как будем лечить» и шаги плана списком', async () => {
  backend()
  server.use(
    http.get('*/api/patients/2/plan', () => HttpResponse.json([
      { id: 1, tooth: 36, title: 'Пломба', stage: 1 }, { id: 2, tooth: 36, title: 'Коронка', stage: 2 },
      { id: 3, tooth: 36, title: 'Осмотр', stage: 1, doneAt: '2026-12-01T04:00:00Z' },
    ] satisfies Step[])),
    http.get('*/api/patients/2/teeth/36/history', () => HttpResponse.json({ number: 36, events: [], files: [] })),
  )
  open()
  await userEvent.click(await screen.findByRole('button', { name: /^Зуб 36: Здоров/ }))
  await userEvent.click(within(screen.getByRole('form', { name: 'Зуб 36' })).getByRole('button', { name: 'Открыть зуб 36 крупно' }))
  const dialog = screen.getByRole('dialog', { name: 'Зуб 36 крупно' })
  expect(within(dialog).getByRole('button', { name: 'Сейчас' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Как будем лечить' }))
  expect(within(dialog).getByRole('button', { name: 'Как будем лечить' })).toHaveAttribute('aria-pressed', 'true')
  const steps = within(dialog).getByRole('heading', { name: 'Что будем делать по плану' }).nextElementSibling!
  expect([...steps.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
    'Сейчас кариес — бактерии разрушают зуб', 'Уберём кариес и очистим зуб', 'Подготовим зуб под коронку или винир', 'Наденем коронку или винир — они защитят зуб и вернут ему вид',
  ])
})

test('зуб без плана — строки о плане нет', async () => {
  backend()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Зуб 36: Здоров' }))
  expect(within(screen.getByRole('form', { name: 'Зуб 36' })).queryByRole('button', { name: 'Открыть план ›' })).not.toBeInTheDocument()
})

test('несколько зубов: «Поставить всем» спрашивает, если затрёт прежнее состояние; «Отмена» — ничего не пишет', async () => {
  const calls = backend([{ number: 36, state: 'CROWN' }])
  open()
  for (const n of [36, 46]) await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Зуб ${n}: `) }))
  const panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Кариес/ }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: кариес' }))
  expect(await screen.findByText(/Заменить отметки на карте: 36 — коронка/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Отмена' }))
  expect(calls.batch).toEqual([])
})
