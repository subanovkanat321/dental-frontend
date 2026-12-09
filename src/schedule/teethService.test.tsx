import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { qtyForTeeth } from './teethQty'
import { LONG_PRESS_MS } from '../medical/longPress'
import { appointment, me, renderApp, expand } from '../test/fixtures'
import { server } from '../test/server'

// «＋ Услуга на выбранные» на формуле зубов приёма (2026-12-09). Пациенты вымышленные
const SERVICES = [
  { id: 7, name: 'Пломба', durationMinutes: 30, priceSom: 2500, active: true, priceUnit: 'за один зуб' },
  { id: 8, name: 'Анестезия', durationMinutes: 5, priceSom: 500, active: true, priceUnit: 'за посещение' },
] satisfies Schemas['ServiceTypeView'][]

function backend(visit: Schemas['AppointmentView']) {
  let current = visit
  let nextId = 100
  const calls: { add: Schemas['AppointmentRequestsAddLine'][]; update: { lineId: number; body: Schemas['AppointmentRequestsUpdateLine'] }[] } = { add: [], update: [] }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json([] satisfies Schemas['VisitToothView'][])),
    http.get('*/api/service-types', () => HttpResponse.json(SERVICES)),
    http.post('*/api/appointments/:id/services', async ({ request }) => {
      const body = await request.json() as Schemas['AppointmentRequestsAddLine']
      calls.add.push(body)
      const s = SERVICES.find((x) => x.id === body.serviceTypeId)!
      const qty = body.qty ?? Math.max(1, body.teeth?.length ?? 0)
      // Сумму считает сервер по прайсу
      const line: Schemas['ServiceLine'] = { id: nextId++, serviceTypeId: s.id, name: s.name, priceSom: s.priceSom, qty, teeth: body.teeth ?? [], amountSom: s.priceSom * qty }
      current = { ...current, services: [...(current.services ?? []), line], version: current.version + 1 }
      return HttpResponse.json(current)
    }),
    http.put('*/api/appointments/:id/services/:lineId', async ({ request, params }) => {
      const body = await request.json() as Schemas['AppointmentRequestsUpdateLine']
      calls.update.push({ lineId: Number(params.lineId), body })
      current = { ...current, services: (current.services ?? []).map((l) => (l.id === Number(params.lineId)
        ? { ...l, qty: body.qty ?? l.qty, amountSom: (l.priceSom ?? 0) * (body.qty ?? l.qty) } : l)) }
      return HttpResponse.json(current)
    }),
  )
  return calls
}

async function teethBlock() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const block = await expand(await within(panel).findByRole('region', { name: 'Зубы этого приёма' }))
  return { panel, block }
}

const chipsOf = (block: HTMLElement) => within(within(block).getByRole('list', { name: 'Выбранные зубы' })).getAllByRole('listitem')
  .map((li) => li.textContent?.replace('✕', ''))

test('количество по единице прайса: за зуб и без единицы — по зубам, за посещение / челюсть / час — 1', () => {
  expect(qtyForTeeth({ priceUnit: 'за один зуб' }, 3)).toBe(3)
  expect(qtyForTeeth({}, 3)).toBe(3)
  expect(qtyForTeeth({ priceUnit: 'за коронку' }, 2)).toBe(2)
  expect(qtyForTeeth({ priceUnit: 'за посещение' }, 3)).toBe(1)
  expect(qtyForTeeth({ priceUnit: 'За челюсть' }, 4)).toBe(1)
  expect(qtyForTeeth(undefined, 0)).toBe(1)
})

test('выбрать 14, 13, 12 (чипы по номеру) → «＋ Услуга на выбранные» → одна строка с зубами и × 3; «Сделать × 1»; выбор остаётся', async () => {
  const calls = backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const { panel, block } = await teethBlock()
  await userEvent.click(within(block).getByRole('button', { name: /Несколько зубов/ }))
  for (const n of [14, 13, 12]) await userEvent.click(within(block).getByRole('button', { name: `Зуб ${n}: не отмечен` }))
  expect(chipsOf(block)).toEqual(['12', '13', '14'])

  const multi = within(block).getByRole('region', { name: 'Действия с выбранными зубами' })
  await userEvent.click(within(multi).getByRole('button', { name: '＋ Услуга на выбранные' }))
  await userEvent.click(await within(multi).findByRole('combobox', { name: 'Услуга на выбранные зубы' }))
  await userEvent.click(within(screen.getByRole('listbox')).getAllByRole('option', { name: /Пломба/ })[0]!)
  await waitFor(() => expect(calls.add).toEqual([{ serviceTypeId: 7, teeth: [12, 13, 14], qty: 3 }]))
  expect(await within(multi).findByRole('status')).toHaveTextContent('Добавлено: 🦷 Пломба · 12, 13, 14 × 3')
  // Строка появилась в «Услугах» приёма — с зубами и количеством
  const lines = within(panel).getByLabelText('Услуги')
  expect(within(lines).getByText('· 12, 13, 14')).toBeInTheDocument()

  // Одной кнопкой — × 1 (та же строка)
  await userEvent.click(within(multi).getByRole('button', { name: 'Сделать × 1' }))
  await waitFor(() => expect(calls.update).toEqual([{ lineId: 100, body: { qty: 1 } }]))
  expect(await within(multi).findByRole('button', { name: 'По зубам: × 3' })).toBeInTheDocument()

  // Выбор остался — ещё услуга на ту же группу; за посещение — × 1 сразу
  expect(chipsOf(block)).toEqual(['12', '13', '14'])
  await userEvent.click(within(multi).getByRole('combobox', { name: 'Услуга на выбранные зубы' }))
  await userEvent.click(within(screen.getByRole('listbox')).getAllByRole('option', { name: /Анестезия/ })[0]!)
  await waitFor(() => expect(calls.add[1]).toEqual({ serviceTypeId: 8, teeth: [12, 13, 14], qty: 1 }))

  // ✕ у чипа — убрать один зуб; «Снять выбор» — все
  await userEvent.click(within(block).getByRole('button', { name: 'Убрать зуб 13 из выбора' }))
  expect(chipsOf(block)).toEqual(['12', '14'])
  await userEvent.click(within(block).getByRole('button', { name: 'Снять выбор' }))
  expect(within(block).queryByRole('list', { name: 'Выбранные зубы' })).not.toBeInTheDocument()
})

test('долгое нажатие на зуб (телефон) — сразу выбор с этим зубом, зуб не открывается; правая кнопка мыши — так же', async () => {
  backend(appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 }))
  const { block } = await teethBlock()
  const t = (n: number) => within(block).getByRole('button', { name: new RegExp(`^Зуб ${n}:`) })
  expect(within(block).getByText(/подержите палец на зубе — выбрать несколько/)).toBeInTheDocument()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    fireEvent.pointerDown(t(36), { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 10) })
    fireEvent.pointerUp(t(36), { pointerId: 1, pointerType: 'touch' })
    fireEvent.click(t(36))
  } finally {
    vi.useRealTimers()
  }
  expect(within(block).getByRole('button', { name: /Несколько зубов/ })).toHaveAttribute('aria-pressed', 'true')
  expect(chipsOf(block)).toEqual(['36'])
  expect(within(block).queryByRole('form', { name: 'Зуб 36' })).not.toBeInTheDocument()
  // Короткое нажатие в режиме выбора — добавляет, правая кнопка — тоже
  await userEvent.click(t(37))
  fireEvent.contextMenu(t(46))
  expect(chipsOf(block)).toEqual(['36', '37', '46'])
  // После правой кнопки обычный щелчок не теряется
  await userEvent.click(t(37))
  expect(chipsOf(block)).toEqual(['36', '46'])
  await userEvent.click(t(37))
  // Сдвинул палец — это прокрутка, не выбор
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    fireEvent.pointerDown(t(47), { pointerId: 2, pointerType: 'touch', clientX: 10, clientY: 10 })
    fireEvent.pointerMove(t(47), { pointerId: 2, pointerType: 'touch', clientX: 10, clientY: 60 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 10) })
  } finally {
    vi.useRealTimers()
  }
  expect(chipsOf(block)).toEqual(['36', '37', '46'])
})
