import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { LabOrderDialog } from './LabOrderDialog'
import { LabRow } from './LabRow'
import { orderText } from './text'

type Order = Schemas['LabOrderView']

/**
 * Несколько работ в одном наряде (V339 бэкенда): блоки работ в одной форме, «＋ Ещё работа» не закрывает форму, количество по
 * зубам и степпер, «Сохранить и отправить» — WhatsApp со всеми работами и ссылкой без ФИО, лаборатория по умолчанию,
 * выбор лаборатории с поиском на телефоне, карточка наряда в списке. Пациенты, врачи, лаборатории — вымышленные.
 */
const lab: Schemas['LabView'] = { id: 5, name: 'Дент-Лаб', phone: '996555111222', archived: false, boardLink: false, notified: false }
const base: Order = {
  id: 60, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Лаб',
  labPhone: '996555111222', kind: 'CROWN', teeth: '36, 46', work: 'Коронка 36, 46; Винир 11, 21', sentOn: '2026-11-11', dueOn: '2026-11-18',
  status: 'SENT', reworkCount: 0, unread: 0, overdue: false, paid: false, canMoney: true, canDelete: true, createdAt: '2026-11-11T05:00:00Z',
  number: 12, patientCode: 'П-0012', quantity: 2, kindNote: 'цирконий', shade: 'A2', linkUrl: 'https://tish.kg/l#secret',
  works: [
    { kind: 'CROWN', kindNote: 'цирконий', teeth: '36, 46', shade: 'A2', quantity: 2, work: 'Коронка 36, 46' },
    { kind: 'VENEER', teeth: '11, 21', shade: 'B1', quantity: 2, work: 'Винир 11, 21' },
  ],
}

function renderDialog(ui: React.ReactElement) {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

function backend(labs: Schemas['LabView'][] = [lab], recent?: number) {
  const created: Schemas['LabOrderDraft'][] = []
  server.use(
    http.get('*/api/labs', () => HttpResponse.json(labs)),
    http.get('*/api/labs/recent', () => HttpResponse.json({ labId: recent, labIds: recent ? [recent] : [] } satisfies Schemas['LabControllerRecentLab'])),
    http.post('*/api/lab-orders', async ({ request }) => {
      const body = (await request.json()) as Schemas['LabOrderDraft']
      created.push(body)
      return HttpResponse.json(base, { status: 201 })
    }),
  )
  return created
}

/** Ширина экрана для matchMedia: телефон — ≤640px. */
function screenWidth(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = Number(/max-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity)
    return { matches: px <= max, media: query, addEventListener: () => {}, removeEventListener: () => {} }
  })
}

afterEach(() => vi.unstubAllGlobals())

test('несколько работ в одной форме: «＋ Ещё работа» не закрывает форму, зубы на формуле, количество по зубам и степпером', async () => {
  const created = backend()
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })

  // Работа 1: коронка на 36 и 46 полем — количество само стало 2
  const first = within(dialog).getByRole('group', { name: 'Работа 1' })
  await userEvent.type(within(first).getByLabelText('Зубы'), '36, 46')
  expect(within(first).getByRole('status', { name: 'Количество' })).toHaveTextContent('2')
  await userEvent.type(within(first).getByLabelText('Материал'), 'цирконий')
  await userEvent.click(within(first).getByRole('button', { name: 'A2' }))
  // Одна работа — «Убрать» нет
  expect(within(first).queryByRole('button', { name: /Убрать/ })).toBeNull()

  // «＋ Ещё работа» — второй блок в той же форме, первый на месте
  await userEvent.click(within(dialog).getByRole('button', { name: '＋ Ещё работа' }))
  expect(screen.getByRole('dialog', { name: 'Заказ в лабораторию' })).toBe(dialog)
  const second = within(dialog).getByRole('group', { name: 'Работа 2' })
  expect(within(dialog).getByRole('group', { name: 'Работа 1' })).toBeInTheDocument()
  expect(within(first).getByLabelText('Зубы')).toHaveValue('36, 46')
  await userEvent.click(within(second).getByRole('button', { name: 'Винир' }))
  // Зубы — на мини-формуле: 21, потом 11 — в поле по порядку
  await userEvent.click(within(second).getByRole('button', { name: 'Выбрать на формуле' }))
  const formula = within(second).getByRole('group', { name: 'Зубы на формуле' })
  await userEvent.click(within(formula).getByRole('button', { name: '21' }))
  await userEvent.click(within(formula).getByRole('button', { name: '11' }))
  expect(within(second).getByLabelText('Зубы')).toHaveValue('11, 21')
  expect(within(formula).getByRole('button', { name: '11' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(second).getByRole('status', { name: 'Количество' })).toHaveTextContent('2')
  // Степпер: своё количество — 3; −/+ по 44px
  await userEvent.click(within(second).getByRole('button', { name: 'Количество: больше' }))
  expect(within(second).getByRole('status', { name: 'Количество' })).toHaveTextContent('3')

  // Третья работа — капа (на челюсть): по умолчанию 1; и убрать её
  await userEvent.click(within(dialog).getByRole('button', { name: '＋ Ещё работа' }))
  const third = within(dialog).getByRole('group', { name: 'Работа 3' })
  await userEvent.click(within(third).getByRole('button', { name: 'Капа' }))
  expect(within(third).getByRole('status', { name: 'Количество' })).toHaveTextContent('1')
  await userEvent.click(within(third).getByRole('button', { name: 'Убрать: Работа 3' }))
  expect(within(dialog).queryByRole('group', { name: 'Работа 3' })).toBeNull()

  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(created).toHaveLength(1))
  expect(created[0]).toMatchObject({
    labId: 5, kind: 'CROWN', teeth: '36, 46', kindNote: 'цирконий', shade: 'A2', quantity: 2,
    more: [{ kind: 'VENEER', teeth: '11, 21', quantity: 3 }],
  })
})

test('«Сохранить и отправить»: WhatsApp техника — все работы списком, одна ссылка, без ФИО пациента', async () => {
  backend()
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await userEvent.type(within(dialog).getByLabelText('Зубы'), '36 46')
  await userEvent.click(within(dialog).getByRole('button', { name: '＋ Ещё работа' }))
  await userEvent.type(within(within(dialog).getByRole('group', { name: 'Работа 2' })).getByLabelText('Зубы'), '11, 21')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить и отправить' }))
  await screen.findByRole('dialog', { name: 'Заказ создан' })
  expect(opened).toHaveBeenCalledTimes(1)
  const url = String(opened.mock.calls[0]![0])
  expect(url).toContain('996555111222')
  const text = decodeURIComponent(url)
  expect(text).toContain('Пациент: П-0012')
  expect(text).toContain('Работы:\n1. Коронка, цирконий — зубы 36, 46 — 2 шт., цвет A2\n2. Винир — зубы 11, 21 — 2 шт., цвет B1')
  expect(text).toContain('Наряд № 12 — посмотреть и отметить: https://tish.kg/l#secret')
  expect(text.match(/https:\/\/tish\.kg\/l#/g)).toHaveLength(1)
  expect(text).not.toContain('Бакыт')
  expect(text).not.toContain('Тестов')
  opened.mockRestore()
})

test('одна работа — прежний текст; количество — строкой, только если не совпадает с числом зубов', () => {
  const one: Order = { ...base, works: [base.works[0]!], teeth: '34, 36', kind: 'BRIDGE', kindNote: undefined, shade: undefined, quantity: 3, work: 'Мост 34, 36 ×3' }
  expect(orderText(one, 'Улыбка')).toContain('Работа: Мост\nЗубы (FDI): 34, 36\nКоличество: 3')
  expect(orderText({ ...one, quantity: 2 }, 'Улыбка')).not.toContain('Количество')
})

test('лаборатория по умолчанию — последняя, с которой работал врач; можно сменить', async () => {
  const created = backend([lab, { id: 6, name: 'Лаб-Плюс', archived: false, boardLink: false, notified: false }], 6)
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' }, doctorId: 1 }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  await waitForSlow(() => expect(within(dialog).getByRole('combobox', { name: 'Лаборатория' })).toHaveTextContent('Лаб-Плюс'))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(created).toHaveLength(1))
  expect(created[0]!.labId).toBe(6)
})

test('телефон: выбор лаборатории — лист снизу с поиском; клавиатура (resize), прокрутка и потеря фокуса его не закрывают', async () => {
  screenWidth(390)
  const many = ['Дент-Лаб', 'Лаб-Плюс', 'Зуб-Мастер', 'Керамика', 'Протез-Сервис', 'Ак-Тиш'].map((name, i) => ({ id: 20 + i, name, archived: false, boardLink: false, notified: false }))
  backend(many)
  renderDialog(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' }, doctorId: 1 }} onClose={() => {}} />)
  const dialog = await screen.findByRole('dialog', { name: 'Заказ в лабораторию' })
  // Лист наряда — на весь экран, кнопки закреплены внизу
  expect(dialog).toHaveClass('full', 'sheet', 'with-bar')
  await userEvent.click(within(dialog).getByRole('combobox', { name: 'Лаборатория' }))
  const search = await screen.findByRole('searchbox', { name: 'Поиск в списке' })
  expect(search.closest('.ui-select-pop')).toHaveClass('sheet')
  await userEvent.type(search, 'кера')
  // iPhone: открылась клавиатура — resize и scroll окна, фокус ушёл и вернулся
  fireEvent(window, new Event('resize'))
  fireEvent.scroll(window)
  fireEvent.blur(search)
  fireEvent.focusOut(search)
  expect(screen.getByRole('searchbox', { name: 'Поиск в списке' })).toHaveValue('кера')
  const list = screen.getByRole('listbox', { name: 'Лаборатория' })
  expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['Керамика'])
  await userEvent.click(within(list).getByRole('option', { name: 'Керамика' }))
  expect(within(dialog).getByRole('combobox', { name: 'Лаборатория' })).toHaveTextContent('Керамика')
})

test('заказ открывается нажатием на любое место карточки и по «Подробнее»; кнопки внутри — сами по себе', async () => {
  const onEdit = vi.fn()
  const onSend = vi.fn()
  render(<ul><LabRow order={{ ...base, labPriceSom: 8800 }} actions={{ onEdit, onSend, onLink: vi.fn(), onRecord: vi.fn(), onStatus: () => {} }} /></ul>)
  await userEvent.click(screen.getByText(/От лаборатории/))
  expect(onEdit).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByRole('button', { name: /^Подробнее/ }))
  expect(onEdit).toHaveBeenCalledTimes(2)
  await userEvent.click(screen.getByRole('button', { name: /Отправить в WhatsApp/ }))
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(onEdit).toHaveBeenCalledTimes(2)
})

test('карточка наряда в списке: шапка «П-0012 · лаборатория · срок», бейдж, работы строками, сумма и действия внизу', async () => {
  const onSend = vi.fn()
  const onLink = vi.fn()
  const onRecord = vi.fn()
  const today: Order = { ...base, dueOn: '2026-11-11', priceSom: 9000, labPriceSom: 8800 }
  render(<ul><LabRow order={today} actions={{ onSend, onLink, onRecord, onStatus: () => {} }} /></ul>)
  const card = screen.getByRole('button', { name: /^Открыть заказ/ }).closest('li')!
  expect(card).toHaveClass('today')
  expect(card).toHaveTextContent('П-0012 · Дент-Лаб · срок 11 нояб')
  expect(within(card).getByText('срок сегодня')).toHaveClass('lab-badge')
  const works = within(card).getByRole('list', { name: 'Работы' })
  expect(within(works).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Коронка 36, 46 · 2 шт. · цирконий · цвет A2', 'Винир 11, 21 · 2 шт. · цвет B1',
  ])
  expect(card).toHaveTextContent('Сумма: 9 000 сом')
  const wa = within(card).getByRole('button', { name: /Отправить в WhatsApp/ })
  expect(wa).toHaveAttribute('data-tone', 'wa')
  expect(wa).not.toHaveClass('primary')
  await userEvent.click(wa)
  await userEvent.click(within(card).getByRole('button', { name: 'Ссылка лаборатории' }))
  await userEvent.click(within(card).getByRole('button', { name: /^Записать расход/ }))
  expect(onSend).toHaveBeenCalledWith(today)
  expect(onLink).toHaveBeenCalledWith(today)
  expect(onRecord).toHaveBeenCalledWith(today)
})
