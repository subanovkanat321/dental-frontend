import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { TeethHistory } from '../medical/TeethHistory'
import { appointment, me, renderApp, expand } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { todayIn } from '../lib/time'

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

test('врач отмечает зуб приёма: формула → состояние и заметка → в списке; «убрать»', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const panel = await card()
  const block = await within(panel).findByRole('region', { name: 'Зубы этого приёма' })
  // Свёрнутая строка «Зубы · не отмечены»; зубов ещё нет — нажатие сразу открывает формулу (без «＋ Отметить зуб»)
  expect(within(block).getByRole('button', { name: /^Зубы/ })).toHaveTextContent('не отмечены')
  await expand(block)
  expect(within(block).queryByRole('button', { name: '＋ Отметить зуб' })).not.toBeInTheDocument()
  // Та же раскладка FDI, что карта зубов: 32 зуба, 18…11 сверху справа
  expect(within(block).getAllByRole('button', { name: /^Зуб \d\d:/ })).toHaveLength(32)
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 36: не отмечен' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 36' })
  // Состояние не выбрано — сохранить нельзя
  expect(within(editor).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  await userEvent.type(within(editor).getByRole('textbox'), ' светоотверждаемая ')
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

  const list = await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(within(list).getByText('36 · Пломба · светоотверждаемая')).toBeInTheDocument()
  expect(calls.put).toEqual([{ number: 36, state: 'FILLING', surfaces: [], endo: 'NONE', note: 'светоотверждаемая' }])

  await userEvent.click(within(list).getByRole('button', { name: 'Убрать зуб 36 из приёма' }))
  await waitFor(() => expect(calls.del).toEqual(['36']))
  await waitFor(() => expect(within(block).queryByRole('list', { name: 'Отмеченные зубы приёма' })).not.toBeInTheDocument())
  expect(within(block).getByRole('button', { name: '＋ Отметить зуб' })).toBeInTheDocument()
})

test('«изменить»: в редакторе — то, что уже отмечено', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me,
    [{ number: 46, state: 'TREATING', note: 'каналы' }])
  const block = await expand(await within(await card()).findByRole('region', { name: 'Зубы этого приёма' }))
  // Зубы уже отмечены — раскрытие показывает список, формула — только по «＋ Ещё зуб»
  expect(await within(block).findByRole('button', { name: '＋ Ещё зуб' })).toBeInTheDocument()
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
  backend(appointment(10, 2, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), assistant, [{ number: 36, state: 'FILLING' }])
  const block = await within(await card()).findByRole('region', { name: 'Зубы этого приёма' })
  // Номера отмеченных зубов видно и в свёрнутой строке
  expect(within(block).getByRole('button', { name: /^Зубы/ })).toHaveTextContent('36')
  await expand(block)
  expect(await within(block).findByText('36 · Пломба')).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /Отметить зуб|Ещё зуб|Изменить|Убрать/ })).not.toBeInTheDocument()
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
  await within(panel).findByRole('button', { name: 'Показать сейчас' })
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
  const block = await screen.findByRole('region', { name: 'История по визитам' })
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
  const block = await screen.findByRole('region', { name: 'История по визитам' })
  await userEvent.click(within(block).getByRole('button', { name: '46' }))
  expect(within(block).getAllByRole('listitem')).toHaveLength(1)
  expect(within(block).queryByText(/11 · /)).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: '46 · Коронка' }))
  expect(await within(block).findByRole('region', { name: 'История зуба 46' })).toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: 'Все зубы' }))
  expect(within(block).getAllByRole('listitem')).toHaveLength(2)
})

test('несколько зубов в приёме: нажали два — галочки → «Пломба МО» всем одним запросом; история — с поверхностями', async () => {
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
  const block = await expand(await within(await card()).findByRole('region', { name: 'Зубы этого приёма' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 36: не отмечен' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 37: не отмечен' }))
  const panel = within(block).getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Пломба/ }))
  const ring = within(panel).getByRole('group', { name: 'Поверхности выбранных зубов' })
  await userEvent.click(within(ring).getByRole('button', { name: 'мезиальная (М)' }))
  await userEvent.click(within(ring).getByRole('button', { name: 'окклюзионная (режущий край) (О)' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: пломба' }))
  await waitFor(() => expect(batch).toEqual([{ numbers: [36, 37], state: 'FILLING', surfaces: ['M', 'O'] }]))
  // Каналы не выбирали («Не менять») — endo в запрос не идёт
  expect(batch[0]).not.toHaveProperty('endo')
  const list = await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(list).toHaveTextContent('36 · Пломба (МО)')
  expect(list).toHaveTextContent('37 · Пломба (МО)')
})

test('несколько зубов в приёме: «Коронка» и «Каналы запломбированы» всем; у «Удалён» каналов нет', async () => {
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
  const block = await expand(await within(await card()).findByRole('region', { name: 'Зубы этого приёма' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 11: не отмечен' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 21: не отмечен' }))
  const panel = within(block).getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(panel).getByRole('button', { name: /Удалён/ }))
  expect(within(panel).queryByRole('group', { name: 'Каналы для всех выбранных' })).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: /Коронка/ }))
  const canals = within(panel).getByRole('group', { name: 'Каналы для всех выбранных' })
  expect(within(canals).getByRole('button', { name: 'Не менять' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(canals).getByRole('button', { name: 'Каналы запломбированы' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Поставить всем: коронка' }))
  await waitFor(() => expect(batch).toEqual([{ numbers: [11, 21], state: 'CROWN', surfaces: [], endo: 'CANALS_FILLED' }]))
  const list = await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(list).toHaveTextContent('11 · Коронка, каналы запломбированы')
})

test('«На весь экран» из карточки приёма: Esc закрывает слой, а не карточку', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me, [{ number: 36, state: 'CARIES', surfaces: ['O'] }])
  server.use(http.get('*/api/patients/:id/teeth', () => HttpResponse.json([{ number: 36, state: 'CARIES', surfaces: ['O'] }, { number: 11, state: 'CROWN' }])))
  const panel = await card()
  const block = await expand(await within(panel).findByRole('region', { name: 'Зубы этого приёма' }))
  await userEvent.click(await within(block).findByRole('button', { name: 'На весь экран' }))
  const full = screen.getByRole('dialog', { name: 'Карта зубов на весь экран' })
  expect(await within(full).findByRole('button', { name: 'Зуб 11 — коронка' })).toBeInTheDocument()
  expect(within(full).getByText('Отмечены в этом приёме: 36')).toBeInTheDocument()
  expect(full).not.toHaveTextContent('Бакыт')
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Карта зубов на весь экран' })).not.toBeInTheDocument()
  expect(screen.getByRole('complementary', { name: 'Карточка приёма' })).toBeInTheDocument()
})

test('выбор зуба в приёме: зубы прошлых визитов — как на карте; отметка приёма главнее', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }), me, [{ number: 36, state: 'CARIES', surfaces: ['O'] }])
  server.use(http.get('*/api/patients/:id/teeth', () => HttpResponse.json([
    { number: 36, state: 'FILLING' }, { number: 45, state: 'FILLING', surfaces: ['O'] }, { number: 11, state: 'CROWN' },
  ] satisfies Schemas['ToothView'][])))
  const panel = await card()
  const block = await expand(await within(panel).findByRole('region', { name: 'Зубы этого приёма' }))
  await userEvent.click(within(block).getByRole('button', { name: '＋ Ещё зуб' }))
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
  const panel = await card()
  const block = await within(panel).findByRole('region', { name: 'Зубы этого приёма' })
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
  // «＋ Ещё зуб» в карточке — к формуле, выбор остаётся; второй зуб — общая панель; «Отмена» карточки — закрыть формулу
  await userEvent.click(within(within(block).getByRole('form', { name: 'Зуб 16' })).getByRole('button', { name: '＋ Ещё зуб' }))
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
  const block = await expand(await within(await card()).findByRole('region', { name: 'Зубы этого приёма' }))
  expect(await within(block).findByText('46 · Коронка')).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /было до нас/i })).not.toBeInTheDocument()

  await userEvent.click(within(block).getByRole('button', { name: '＋ Ещё зуб' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 36: не отмечен' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(editor).getByRole('button', { name: /Пломба/ }))
  expect(within(editor).queryByRole('checkbox')).not.toBeInTheDocument()
  expect(within(editor).getByRole('button', { name: /История зуба 36/ })).toBeInTheDocument()
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(calls.put).toEqual([{ number: 36, state: 'FILLING', surfaces: [], endo: 'NONE' }]))
})
