import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { TeethHistory } from '../medical/TeethHistory'
import { appointment, me, renderApp, expand, openVisitTeeth } from '../test/fixtures'
import { ConfirmHost } from '../layout/Confirm'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { todayIn } from '../lib/time'
import { VisitTeeth } from './VisitTeeth'

// «Зубы этого приёма» (V155). Пациенты вымышленные
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

function backend(visit: Schemas['AppointmentView'], who: Schemas['BookingViewsMe'] = me, initial: Schemas['VisitToothView'][] = []) {
  let teeth = [...initial]
  const calls: { put: unknown[]; del: string[]; get: number } = { put: [], del: [], get: 0 }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === visit.doctorId ? [visit] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => {
      calls.get++
      return HttpResponse.json(teeth)
    }),
    http.put('*/api/appointments/:id/teeth/:number', async ({ request, params }) => {
      const body = await request.json() as Schemas['VisitTeethControllerMark']
      calls.put.push({ number: Number(params.number), ...body })
      teeth = [...teeth.filter((t) => t.number !== Number(params.number)), { number: Number(params.number), state: body.state, note: body.note }]
      return HttpResponse.json(teeth)
    }),
    http.delete('*/api/appointments/:id/teeth/:number', ({ params }) => {
      calls.del.push(String(params.number))
      teeth = teeth.filter((t) => t.number !== Number(params.number))
      return HttpResponse.json(teeth)
    }),
  )
  return calls
}

async function card() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

/** Расписание → «Зубы и медкарта ›» (2026-12-12): медкарта сразу на «Зубах», правки — в этот приём. */
async function medcard() {
  renderApp()
  return openVisitTeeth(/Бакыт М\./)
}

/**
 * Зубы формулой прямо в карточке — приём открыт не из расписания (из карточки пациента) или шаг «Зубы» по шагам:
 * тот же компонент, без «Зубы и медкарта ›».
 */
async function inline(visit: Schemas['AppointmentView'], who: Schemas['BookingViewsMe'] = me, readOnly = false) {
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><VisitTeeth appointment={visit} me={who} readOnly={readOnly} /><ConfirmHost /></QueryClientProvider>)
  return screen.findByRole('region', { name: 'Зубы этого приёма' })
}

test('карточка из расписания: строка «Зубы и медкарта» без формулы — сразу «Зубы» медкарты этого приёма; отметить и «Убрать»', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const panel = await card()
  const row = await within(panel).findByRole('region', { name: 'Зубы этого приёма' })
  // Справа — зубы этого приёма; формулы в карточке нет (владелец 2026-12-12: «сразу на зубы в медкарте»)
  const head = within(row).getByRole('button', { name: /^Зубы и медкарта/ })
  await waitFor(() => expect(head).toHaveTextContent('не отмечены'))
  expect(head).not.toHaveAttribute('aria-expanded')
  expect(within(row).queryByRole('button', { name: /^Зуб \d\d:/ })).not.toBeInTheDocument()
  expect(within(row).queryByRole('button', { name: /Вся медкарта/ })).not.toBeInTheDocument()
  await userEvent.click(head)
  expect(await screen.findByRole('heading', { name: /Медкарта · Бакыт М\./ })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Зубы' })).toHaveAttribute('aria-selected', 'true')
  const chart = screen.getByRole('region', { name: 'Карта зубов' })
  // Строка сверху: правки идут в этот приём
  const line = within(chart).getByRole('group', { name: 'Зубы этого приёма' })
  expect(line).toHaveTextContent(/^Приём \d+ [а-я]+: зубы этого приёма — не отмечены/)

  await userEvent.click(within(chart).getByRole('button', { name: /^Зуб 36:/ }))
  const editor = within(chart).getByRole('form', { name: 'Зуб 36' })
  // Состояние не выбрано — сохранить нельзя; «Здоров» в приёме не ставят
  expect(within(editor).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  expect(within(editor).queryByRole('button', { name: /Здоров/ })).not.toBeInTheDocument()
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  await userEvent.type(within(editor).getByRole('textbox'), ' светоотверждаемая ')
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  // Тот же адрес приёма, что в карточке: сервер пишет и карту, и отметку приёма («История по визитам», выписка)
  await waitFor(() => expect(calls.put).toEqual([{ number: 36, state: 'FILLING', surfaces: [], endo: 'NONE', note: 'светоотверждаемая' }]))
  const mark = await within(line).findByRole('button', { name: 'Зуб 36 этого приёма: Пломба · светоотверждаемая' })
  expect(within(chart).getByRole('button', { name: /^Зуб 36: .*в этом приёме/ })).toBeInTheDocument()

  // Номер в строке — карточка зуба приёма; «Убрать» — из приёма
  await userEvent.click(mark)
  const again = within(chart).getByRole('form', { name: 'Зуб 36' })
  expect(within(again).getByRole('textbox')).toHaveValue('светоотверждаемая')
  await userEvent.click(within(again).getByRole('button', { name: 'Убрать' }))
  await waitFor(() => expect(calls.del).toEqual(['36']))
  await waitFor(() => expect(line).toHaveTextContent('не отмечены'))
  // Назад — к приёму
  await userEvent.click(screen.getByRole('button', { name: 'К приёму' }))
  expect(await screen.findByRole('complementary', { name: 'Карточка приёма' })).toHaveTextContent('Бакыт М.')
})

test('приём не из расписания: формула прямо в строке «Зубы», отметить и «убрать» из списка', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const block = await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  // Свёрнутая строка «Зубы · не отмечены»; зубов ещё нет — нажатие сразу открывает формулу (без «＋ Отметить зуб»)
  expect(within(block).getByRole('button', { name: /^Зубы/ })).toHaveTextContent('не отмечены')
  await expand(block)
  expect(within(block).queryByRole('button', { name: '＋ Отметить зуб' })).not.toBeInTheDocument()
  // Та же раскладка FDI, что карта зубов: 32 зуба
  expect(within(block).getAllByRole('button', { name: /^Зуб \d\d:/ })).toHaveLength(32)
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 36: не отмечен' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  const list = await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(within(list).getByText('36 · Пломба')).toBeInTheDocument()
  expect(calls.put).toEqual([{ number: 36, state: 'FILLING', surfaces: [], endo: 'NONE' }])
  await userEvent.click(within(list).getByRole('button', { name: 'Убрать зуб 36 из приёма' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Убрать' }))
  await waitFor(() => expect(calls.del).toEqual(['36']))
  await waitFor(() => expect(within(block).queryByRole('list', { name: 'Отмеченные зубы приёма' })).not.toBeInTheDocument())
  expect(within(block).getByRole('button', { name: '＋ Отметить зуб' })).toBeInTheDocument()
})

test('приём не из расписания: переключатель прикуса в формуле — молочные зубы, выбор уходит на сервер', async () => {
  const visit = appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })
  backend(visit)
  const sent: unknown[] = []
  server.use(http.put('*/api/patients/:id/dentition', async ({ request }) => {
    const body = await request.json()
    sent.push(body)
    return HttpResponse.json({ ...visit.patient, dentition: 'PRIMARY' })
  }))
  const block = await inline(visit)
  await expand(block)
  await userEvent.click(await within(block).findByRole('button', { name: 'Молочные' }))
  await waitFor(() => expect(sent).toEqual([{ dentition: 'PRIMARY' }]))
  expect(within(block).getByRole('button', { name: 'Молочные' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(block).getAllByRole('button', { name: /^Зуб \d\d:/ })).toHaveLength(20)
})

test('«изменить»: в редакторе — то, что уже отмечено', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me,
    [{ number: 46, state: 'TREATING', note: 'каналы' }])
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })))
  // Зубы уже отмечены — раскрытие показывает список, формула — только по «＋ Отметить ещё зуб»
  expect(await within(block).findByRole('button', { name: '＋ Отметить ещё зуб' })).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /^Зуб \d\d:/ })).not.toBeInTheDocument()
  await userEvent.click(await within(block).findByRole('button', { name: 'Изменить зуб 46' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 46' })
  expect(within(editor).getByRole('button', { name: /Лечится/ })).toHaveAttribute('aria-pressed', 'true')
  expect(within(editor).getByRole('textbox')).toHaveValue('каналы')
  await userEvent.click(within(editor).getByRole('button', { name: /Коронка/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toEqual([{ number: 46, state: 'CROWN', surfaces: [], endo: 'NONE', note: 'каналы' }]))
})

test('ассистент видит отмеченные зубы, но не отмечает', async () => {
  const assistant = { ...me, admin: false, doctorId: undefined, fullName: 'Асель', assistantOf: [2] }
  const visit = appointment(10, 2, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })
  backend(visit, assistant, [{ number: 36, state: 'FILLING' }])
  const row = await within(await card()).findByRole('region', { name: 'Зубы этого приёма' })
  // Номера отмеченных зубов — в строке; нажали — медкарта (только смотреть): строки «зубы этого приёма» и правки нет
  const head = within(row).getByRole('button', { name: /^Зубы и медкарта/ })
  await waitFor(() => expect(head).toHaveTextContent('36'))
  await userEvent.click(head)
  const chart = await screen.findByRole('region', { name: 'Карта зубов' })
  expect(within(chart).queryByRole('group', { name: 'Зубы этого приёма' })).not.toBeInTheDocument()
  await userEvent.click(within(chart).getByRole('button', { name: /^Зуб 36:/ }))
  expect(within(chart).queryByRole('form', { name: 'Зуб 36' })).not.toBeInTheDocument()
})

test('ассистент: формула в строке (не из расписания) — только список', async () => {
  const assistant = { ...me, admin: false, doctorId: undefined, fullName: 'Асель', assistantOf: [2] }
  const visit = appointment(10, 2, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })
  backend(visit, assistant, [{ number: 36, state: 'FILLING' }])
  const block = await inline(visit, assistant, true)
  expect(within(block).getByRole('button', { name: /^Зубы/ })).toHaveTextContent('36')
  await expand(block)
  expect(await within(block).findByText('36 · Пломба')).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /Отметить зуб|Отметить ещё зуб|Выбрать несколько зубов|Изменить|Убрать/ })).not.toBeInTheDocument()
})

test('регистратура: блока нет и зубы не запрашиваются', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }),
    { ...me, admin: false, doctorId: undefined, reception: true })
  const panel = await card()
  await within(panel).findByRole('button', { name: /Записать на следующий визит/ })
  expect(within(panel).queryByRole('region', { name: 'Зубы этого приёма' })).not.toBeInTheDocument()
  expect(calls.get).toBe(0)
})

test('будущий приём — блока пока нет', async () => {
  // «Сейчас» — 10:00 по Бишкеку: иначе поздно вечером приём в 23:55 уже «в кресле» (за 15 минут)
  fixNow(`${todayIn()}T10:00:00+06:00`, { frozen: true })
  backend(appointment(10, 1, '23:55', 'Бакыт М.'))
  const panel = await card()
  await within(panel).findByRole('button', { name: 'Ещё действия' })
  expect(within(panel).queryByRole('region', { name: 'Зубы этого приёма' })).not.toBeInTheDocument()
})

test('«Продолжение лечения» — зубы прошлого визита', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  server.use(http.get('*/api/patients/:id/teeth/history', () => HttpResponse.json([
    { appointmentId: 8, startAt: ago(3), doctorName: 'Айгерим', teeth: [{ number: 46, state: 'TREATING', note: 'каналы' }, { number: 36, state: 'FILLING' }] },
  ] satisfies Schemas['VisitTeethView'][])))
  const block = await expand(await within(await card()).findByRole('region', { name: 'Продолжение лечения' }))
  expect(await within(block).findByText('46 · Лечится · каналы; 36 · Пломба')).toBeInTheDocument()
})

test('медкарта: «История по визитам» — дата · врач · зубы', async () => {
  server.use(http.get('*/api/patients/:id/teeth/history', () => HttpResponse.json([
    { appointmentId: 9, startAt: '2026-10-27T04:00:00Z', doctorName: 'Айгерим', teeth: [{ number: 46, state: 'CROWN' }] },
    { appointmentId: 8, startAt: '2026-10-20T04:00:00Z', doctorName: 'Дастан', teeth: [{ number: 36, state: 'FILLING', note: 'светоотверждаемая' }] },
  ] satisfies Schemas['VisitTeethView'][])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><TeethHistory patientId={5} /></QueryClientProvider>)
  const block = await screen.findByRole('region', { name: 'Лечение зубов по визитам' })
  const items = within(block).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent(/Айгерим.*46 · Коронка/)
  expect(items[1]).toHaveTextContent(/Дастан.*36 · Пломба · светоотверждаемая/)
})

test('история по визитам: фильтр «только зуб» и история зуба по нажатию', async () => {
  server.use(
    http.get('*/api/patients/:id/teeth/history', () => HttpResponse.json([
      { appointmentId: 9, startAt: '2026-10-27T04:00:00Z', doctorName: 'Айгерим', teeth: [{ number: 46, state: 'CROWN' }, { number: 11, state: 'FILLING' }] },
      { appointmentId: 8, startAt: '2026-10-20T04:00:00Z', doctorName: 'Дастан', teeth: [{ number: 11, state: 'CARIES' }] },
    ] satisfies Schemas['VisitTeethView'][])),
    http.get('*/api/patients/:id/teeth/:n/history', () => HttpResponse.json({ number: 46, events: [], files: [] } satisfies Schemas['ToothHistoryCard'])),
  )
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><TeethHistory patientId={5} /></QueryClientProvider>)
  const block = await screen.findByRole('region', { name: 'Лечение зубов по визитам' })
  await userEvent.click(within(block).getByRole('button', { name: '46' }))
  expect(within(block).getAllByRole('listitem')).toHaveLength(1)
  expect(within(block).queryByText(/11 · /)).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: '46 · Коронка' }))
  expect(await within(block).findByRole('region', { name: 'История зуба 46' })).toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: 'Все зубы' }))
  expect(within(block).getAllByRole('listitem')).toHaveLength(2)
})

test('несколько зубов из приёма (медкарта): нажали два — галочки → «Пломба МО» всем одним запросом; история — с поверхностями', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const batch: unknown[] = []
  server.use(
    http.post('*/api/appointments/:id/teeth/batch', async ({ request }) => {
      const body = (await request.json()) as Schemas['VisitTeethControllerMany']
      batch.push(body)
      return HttpResponse.json((body.numbers ?? []).map((n) => ({ number: n, state: body.state, surfaces: body.surfaces as Schemas['VisitToothView']['surfaces'] })))
    }),
    http.get('*/api/patients/:id/teeth', () => HttpResponse.json([])),
  )
  const block = await medcard()
  await userEvent.click(within(block).getByRole('button', { name: /^Зуб 36:/ }))
  await userEvent.click(within(block).getByRole('button', { name: /^Зуб 37:/ }))
  const panel = within(block).getByRole('region', { name: 'Действия с выбранными зубами' })
  // Из приёма — услуга на выбранные зубы в счёт этого приёма (подробно — teethService.test)
  expect(within(panel).getByRole('button', { name: '＋ Услуга на выбранные' })).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: /Пломба/ }))
  const ring = within(panel).getByRole('group', { name: 'Поверхности выбранных зубов' })
  await userEvent.click(within(ring).getByRole('button', { name: 'мезиальная (М)' }))
  await userEvent.click(within(ring).getByRole('button', { name: 'окклюзионная (режущий край) (О)' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: пломба' }))
  await waitFor(() => expect(batch).toEqual([{ numbers: [36, 37], state: 'FILLING', surfaces: ['M', 'O'] }]))
  // Каналы не выбирали («Не менять») — endo в запрос не идёт
  expect(batch[0]).not.toHaveProperty('endo')
  // Через адрес приёма — зубы этого приёма в строке сверху
  const line = within(block).getByRole('group', { name: 'Зубы этого приёма' })
  expect(await within(line).findByRole('button', { name: 'Зуб 36 этого приёма: Пломба (МО)' })).toBeInTheDocument()
  expect(within(line).getByRole('button', { name: 'Зуб 37 этого приёма: Пломба (МО)' })).toBeInTheDocument()
  expect(within(block).queryByRole('region', { name: 'Действия с выбранными зубами' })).not.toBeInTheDocument()
})

test('несколько зубов из приёма (медкарта): «Коронка» и «Каналы запломбированы» всем; у «Удалён» каналов нет', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const batch: Schemas['VisitTeethControllerMany'][] = []
  server.use(
    http.post('*/api/appointments/:id/teeth/batch', async ({ request }) => {
      const body = (await request.json()) as Schemas['VisitTeethControllerMany']
      batch.push(body)
      return HttpResponse.json((body.numbers ?? []).map((n) => ({ number: n, state: body.state, surfaces: [], endo: body.endo })))
    }),
    http.get('*/api/patients/:id/teeth', () => HttpResponse.json([])),
  )
  const block = await medcard()
  await userEvent.click(within(block).getByRole('button', { name: /^Зуб 11:/ }))
  await userEvent.click(within(block).getByRole('button', { name: /^Зуб 21:/ }))
  const panel = within(block).getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Удалён/ }))
  expect(within(panel).queryByRole('group', { name: 'Каналы для всех выбранных' })).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: /Коронка/ }))
  const canals = within(panel).getByRole('group', { name: 'Каналы для всех выбранных' })
  expect(within(canals).getByRole('button', { name: 'Не менять' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(canals).getByRole('button', { name: 'Каналы запломбированы' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: коронка' }))
  await waitFor(() => expect(batch).toEqual([{ numbers: [11, 21], state: 'CROWN', surfaces: [], endo: 'CANALS_FILLED' }]))
  expect(await within(block).findByRole('button', { name: 'Зуб 11 этого приёма: Коронка, каналы запломбированы' })).toBeInTheDocument()
})

test('«На весь экран» из зубов приёма: Esc закрывает слой', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me, [{ number: 36, state: 'CARIES', surfaces: ['O'] }])
  server.use(http.get('*/api/patients/:id/teeth', () => HttpResponse.json([{ number: 36, state: 'CARIES', surfaces: ['O'] }, { number: 11, state: 'CROWN' }])))
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })))
  await userEvent.click(await within(block).findByRole('button', { name: 'На весь экран' }))
  const full = screen.getByRole('dialog', { name: 'Карта зубов на весь экран' })
  expect(await within(full).findByRole('button', { name: 'Зуб 11 — коронка' })).toBeInTheDocument()
  expect(within(full).getByText('Отмечены в этом приёме: 36')).toBeInTheDocument()
  expect(full).not.toHaveTextContent('Бакыт')
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Карта зубов на весь экран' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Зубы этого приёма' })).toBeInTheDocument()
})

test('выбор зуба в приёме: зубы прошлых визитов — как на карте; отметка приёма главнее', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me, [{ number: 36, state: 'CARIES', surfaces: ['O'] }])
  server.use(http.get('*/api/patients/:id/teeth', () => HttpResponse.json([
    { number: 36, state: 'FILLING' }, { number: 45, state: 'FILLING', surfaces: ['O'] }, { number: 11, state: 'CROWN' },
  ] satisfies Schemas['ToothView'][])))
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })))
  await userEvent.click(await within(block).findByRole('button', { name: '＋ Отметить ещё зуб' }))
  const crown = await within(block).findByRole('button', { name: /^Зуб 11: на карте: .*оронка/ })
  expect(crown).toHaveAttribute('data-state', 'CROWN')
  expect(within(block).getByRole('button', { name: /^Зуб 45: на карте:/ })).toHaveAttribute('data-state', 'FILLING')
  // 36 отмечен в этом приёме — показываем отметку приёма, а не карту
  expect(within(block).getByRole('button', { name: /^Зуб 36: (?!на карте)/ })).toHaveAttribute('data-state', 'CARIES')
  expect(within(block).getByRole('button', { name: 'Зуб 21: не отмечен' })).toHaveAttribute('data-state', 'HEALTHY')
  // «Дугой» — то же самое (до 2026-12-10 дуга не показывала зубы с карты: «в дуге не отмечается»)
  await userEvent.click(within(block).getByRole('button', { name: 'Дуга' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Обе' }))
  const arch = (n: number) => within(block).getByRole('button', { name: new RegExp(`^Зуб ${n}:`) })
  expect(arch(11)).toHaveClass('arch-tooth')
  expect(arch(11)).toHaveAttribute('data-state', 'CROWN')
  expect(arch(11)).toHaveAccessibleName(/^Зуб 11: на карте: .*оронка/)
  expect(arch(45)).toHaveAttribute('data-state', 'FILLING')
  expect(arch(36)).toHaveAttribute('data-state', 'CARIES')
  expect(arch(21)).toHaveAttribute('data-state', 'HEALTHY')
})

test('история по визитам и «Продолжение лечения» — с поверхностями', async () => {
  server.use(http.get('*/api/patients/:id/teeth/history', () => HttpResponse.json([
    { appointmentId: 9, startAt: '2026-10-27T04:00:00Z', doctorName: 'Айгерим', teeth: [{ number: 46, state: 'FILLING', surfaces: ['M', 'O', 'D'] }] },
  ] satisfies Schemas['VisitTeethView'][])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><TeethHistory patientId={5} /></QueryClientProvider>)
  expect(await screen.findByText('46 · Пломба (МОД)')).toBeInTheDocument()
})

test('зубы приёма «Дугой»: переключатель запоминается, нажатие — редактор, от выбранного зуба — проведение пальцем', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const block = await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  await expand(block)
  await userEvent.click(within(block).getByRole('button', { name: 'Дуга' }))
  expect(localStorage.getItem('tish.teethView')).toBe('arch')
  const t = (n: number) => within(block).getByRole('button', { name: new RegExp(`^Зуб ${n}:`) })
  expect(t(16)).toHaveClass('arch-tooth')
  // Нажали 14 — его карточка; повели пальцем от него — выбор 14, 15 и общая панель (2026-12-10: без кнопки «Несколько зубов»)
  await userEvent.click(t(14))
  expect(within(block).getByRole('form', { name: 'Зуб 14' })).toBeInTheDocument()
  fireEvent.pointerDown(t(14), { pointerId: 1, pointerType: 'touch' })
  fireEvent.pointerMove(t(15), { pointerId: 1, pointerType: 'touch' })
  fireEvent.pointerUp(t(15), { pointerId: 1, pointerType: 'touch' })
  expect(within(within(block).getByRole('list', { name: 'Выбранные зубы' })).getAllByRole('listitem').map((li) => li.textContent?.replace('✕', '')))
    .toEqual(['14', '15'])
  expect(within(block).queryByRole('form', { name: 'Зуб 14' })).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: 'Снять выбор' }))
  await userEvent.click(t(16))
  expect(within(block).getByRole('form', { name: 'Зуб 16' })).toBeInTheDocument()
  // «＋ Выбрать несколько зубов» в карточке — к формуле, выбор остаётся; второй зуб — общая панель; «Отмена» карточки — закрыть формулу
  await userEvent.click(within(within(block).getByRole('form', { name: 'Зуб 16' })).getByRole('button', { name: '＋ Выбрать несколько зубов' }))
  await userEvent.click(t(17))
  expect(within(block).getByRole('region', { name: 'Действия с выбранными зубами' })).toHaveTextContent('Выбрано зубов: 2')
  await userEvent.click(t(17))
  await userEvent.click(within(within(block).getByRole('form', { name: 'Зуб 16' })).getByRole('button', { name: 'Отмена' }))
  expect(within(block).queryByRole('button', { name: /^Зуб 16:/ })).not.toBeInTheDocument()
  expect(within(block).getByRole('button', { name: '＋ Отметить зуб' })).toBeInTheDocument()
})

test('первичный приём: ничего лишнего — ни галочки, ни кнопки «было до нас», только состояние зуба', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1, firstVisit: true }), me,
    [{ number: 46, state: 'CROWN' }])
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1, firstVisit: true })))
  expect(await within(block).findByText('46 · Коронка')).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /было до нас/i })).not.toBeInTheDocument()

  await userEvent.click(within(block).getByRole('button', { name: '＋ Отметить ещё зуб' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 36: не отмечен' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  expect(within(editor).queryByRole('checkbox')).not.toBeInTheDocument()
  expect(within(editor).getByRole('button', { name: /История зуба 36/ })).toBeInTheDocument()
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toEqual([{ number: 36, state: 'FILLING', surfaces: [], endo: 'NONE' }]))
})

test('протез на всю дугу (All-on-4) в «Зубах этого приёма»: строка «Протезы», полоса и понтики — на Рядах и Дуге, без кнопок правки', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me, [{ number: 42, state: 'IMPLANT' }])
  server.use(
    http.get('*/api/patients/:id/teeth', () => HttpResponse.json([
      ...[42, 32, 45, 35].map((number): Schemas['ToothView'] => ({ number, state: 'IMPLANT' })),
      ...[44, 43, 41, 31, 33, 34].map((number): Schemas['ToothView'] => ({ number, state: 'MISSING' })),
    ])),
    http.get('*/api/patients/:id/prostheses', () => HttpResponse.json([{
      id: 7, kind: 'FIXED_TEMPORARY', bar: false, teeth: [45, 44, 43, 42, 41, 31, 32, 33, 34, 35], supports: [45, 42, 32, 35],
      pontics: [44, 43, 41, 31, 33, 34], updatedAt: '2026-12-12T08:00:00Z', doctorName: 'Айгерим',
    }] satisfies Schemas['ProsthesesView'][])),
  )
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })))
  const list = await within(block).findByRole('region', { name: 'Протезы' })
  expect(list).toHaveTextContent('Временный несъёмный протез на имплантах, 45–35 · опоры 45, 42, 32, 35')
  // Только посмотреть: поставить, изменить и убрать — в медкарте
  expect(within(list).queryByRole('button')).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: '＋ Отметить ещё зуб' }))
  const rows = await within(block).findByRole('button', { name: /^Зуб 43: на карте: .*понтик · временный несъёмный/ })
  expect(rows).toHaveAttribute('data-prosthesis', 'FIXED_TEMPORARY')
  expect(within(block).getByRole('button', { name: /^Зуб 42: .*опора · временный несъёмный/ })).toHaveAttribute('data-prosthesis', 'FIXED_TEMPORARY')
  expect(within(block).getByRole('button', { name: 'Зуб 21: не отмечен' })).not.toHaveAttribute('data-prosthesis')
  await userEvent.click(within(block).getByRole('button', { name: 'Дуга' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Нижняя' }))
  expect(block.querySelector('[data-part="prosthesis"][data-prosthesis="FIXED_TEMPORARY"]')).not.toBeNull()
  expect(block.querySelectorAll('[data-part="pontic"]')).toHaveLength(6)
})

test('заметка зуба с карты не стирается отметкой приёма: редактор начинает с неё; «Сохранить» ждёт карту', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  server.use(http.get('*/api/patients/:id/teeth', () => HttpResponse.json([
    { number: 46, state: 'CARIES', surfaces: ['O', 'D'], note: 'бруксизм, скол' },
  ] satisfies Schemas['ToothView'][])))
  const block = await expand(await inline(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })))
  await userEvent.click(await within(block).findByRole('button', { name: /^Зуб 46:/ }))
  const editor = await within(block).findByRole('form', { name: 'Зуб 46' })
  await waitFor(() => expect(within(editor).getByRole('textbox')).toHaveValue('бруксизм, скол'))
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toEqual([{ number: 46, state: 'FILLING', surfaces: ['O', 'D'], endo: 'NONE', note: 'бруксизм, скол' }]))
})
