import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { ServicePicker } from './ServicePicker'

type Service = Schemas['ServiceTypeView']
const canal = (id: number, name: string, priceSom: number, extra: Partial<Service> = {}): Service =>
  ({ id, name, durationMinutes: 60, priceSom, group: 'THERAPY', active: true, ...extra })
const FAMILY = [
  canal(1, 'Лечение каналов (1 канал)', 2000, { variantOf: 'Лечение каналов', variant: '1 канал' }),
  canal(2, 'Лечение каналов (2 канала)', 4000, { variantOf: 'Лечение каналов', variant: '2 канала', durationMinutes: 90 }),
  canal(3, 'Лечение кариеса', 3000),
]

beforeEach(() => {
  window.location.hash = '/settings/services'
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
})
afterEach(() => { window.location.hash = '' })

test('«Лечение каналов (1)…(3)» собираются в одну услугу: подписи готовы, руководитель сохраняет', async () => {
  let sent: unknown
  server.use(
    http.get('*/api/service-types', () => HttpResponse.json([canal(1, 'Лечение каналов (1)', 2000), canal(2, 'Лечение каналов (2)', 4000), canal(3, 'Лечение каналов( 3)', 6000)])),
    http.put('*/api/service-types/variants', async ({ request }) => { sent = await request.json(); return HttpResponse.json(FAMILY) }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Собрать в одну услугу: Лечение каналов' }))
  const panel = screen.getByRole('complementary', { name: 'Варианты услуги' })
  expect(within(panel).getAllByLabelText('Вариант').map((x) => (x as HTMLInputElement).value)).toEqual(['1 канал', '2 канала', '3 канала'])
  // Третий не нужен, зато есть «перелечивание»
  await user.click(within(panel).getByRole('button', { name: 'Убрать вариант: 3 канала' }))
  await user.click(within(panel).getByRole('button', { name: '＋ Добавить вариант' }))
  await user.type(within(panel).getAllByLabelText('Вариант')[2]!, 'сложный')
  await user.type(within(panel).getAllByLabelText('Цена «от», сом')[2]!, '9000')
  await user.click(within(panel).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(sent).toEqual({
    name: 'Лечение каналов', removed: [3],
    items: [{ id: 1, label: '1 канал', durationMinutes: 60, priceSom: 2000 }, { id: 2, label: '2 канала', durationMinutes: 60, priceSom: 4000 },
      { label: 'сложный', durationMinutes: 60, priceSom: 9000 }],
  }))
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Варианты услуги' })).not.toBeInTheDocument())
})

test('в прайсе услуга с вариантами — одна строка с диапазоном; нажали — варианты', async () => {
  server.use(http.get('*/api/service-types', () => HttpResponse.json(FAMILY)))
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Услуги' })
  expect(within(table).getByRole('button', { name: /Терапия · 2/ })).toBeInTheDocument()
  const row = within(table).getByRole('button', { name: 'Лечение каналов' }).closest('tr')!
  expect(row).toHaveTextContent('60–90 мин')
  expect(row.textContent!.replace(/\s/g, ' ')).toContain('2 000–4 000 сом')
  await user.click(within(table).getByRole('button', { name: 'Лечение каналов' }))
  // Материалы и памятка — у каждого варианта свои; название варианта правится только здесь
  await user.click(within(screen.getByRole('region', { name: 'Подробнее о варианте' })).getByRole('button', { name: '2 канала' }))
  const card = await screen.findByRole('complementary', { name: 'Услуга' })
  expect(within(card).getByLabelText('Название')).toHaveAttribute('readonly')
  await user.click(within(card).getByRole('button', { name: 'Все варианты и цены' }))
  expect(await screen.findByRole('complementary', { name: 'Варианты услуги' })).toBeInTheDocument()
})

test('из обычной услуги — варианты по готовому образцу', async () => {
  server.use(http.get('*/api/service-types', () => HttpResponse.json([canal(3, 'Лечение кариеса', 3000)])))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Лечение кариеса' }))
  await user.click(screen.getByRole('button', { name: 'Сделать варианты' }))
  const panel = screen.getByRole('complementary', { name: 'Варианты услуги' })
  await user.click(within(panel).getByRole('button', { name: 'По сложности' }))
  expect(within(panel).getAllByLabelText('Вариант').map((x) => (x as HTMLInputElement).value)).toEqual(['простой', 'средний', 'сложный'])
  expect(within(panel).getAllByLabelText('Цена «от», сом')[0]).toHaveValue(3000)
})

function renderPicker(node: ReactNode) {
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>{node}</QueryClientProvider>)
}
const variant = (name: RegExp) => within(screen.getByRole('group', { name: 'Вариант: Лечение каналов' })).getByRole('button', { name })

test('новая запись: выбрали услугу — сразу первый вариант, кнопки появились только теперь', async () => {
  const user = userEvent.setup()
  function Host() {
    const [ids, setIds] = useState<number[]>([])
    return <><ServicePicker multiple aria-label="Услуга" prices values={ids} services={FAMILY} onChange={setIds} /><p data-testid="ids">{ids.join()}</p></>
  }
  renderPicker(<Host />)
  expect(screen.queryByRole('group', { name: 'Вариант: Лечение каналов' })).not.toBeInTheDocument()
  await choose(screen.getByRole('combobox', { name: 'Услуга' }), 'Лечение каналов · 2 варианта')
  expect(screen.getByTestId('ids')).toHaveTextContent(/^1$/)
  // По количеству — «− 1 канал +», меньше первого и больше последнего нет
  expect(within(screen.getByRole('group', { name: 'Вариант: Лечение каналов' })).getByRole('status')).toHaveTextContent('1 канал')
  expect(variant(/Меньше/)).toBeDisabled()
  await user.click(variant(/Больше/))
  expect(variant(/Больше/)).toBeDisabled()
  expect(screen.getByTestId('ids')).toHaveTextContent(/^2$/)
  await user.click(screen.getByRole('button', { name: 'Убрать: Лечение каналов (2 канала)' }))
  expect(screen.queryByRole('group', { name: 'Вариант: Лечение каналов' })).not.toBeInTheDocument()
})

test('услуги приёма: вариант можно поменять до «Добавить» — лишняя строка не появляется', async () => {
  const user = userEvent.setup()
  const add = vi.fn()
  renderPicker(<ServicePicker instant aria-label="Услуга" value="" services={FAMILY} onChange={(id) => add(id)} />)
  await choose(screen.getByRole('combobox', { name: 'Услуга' }), 'Лечение каналов · 2 варианта')
  expect(add).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Добавить: 1 канал' })).toBeInTheDocument()
  await user.click(variant(/Больше/))
  await user.click(screen.getByRole('button', { name: 'Добавить: 2 канала' }))
  expect(add.mock.calls).toEqual([[2]])
  await choose(screen.getByRole('combobox', { name: 'Услуга' }), 'Лечение кариеса · 60 мин')
  expect(add.mock.calls).toEqual([[2], [3]])
})

test('по сложности — кнопками: «плюс» у «простой» непонятен', async () => {
  const add = vi.fn()
  const items = ['простой', 'сложный'].map((v, i) => canal(i + 1, `Удаление (${v})`, 1000 * (i + 1), { variantOf: 'Удаление', variant: v }))
  renderPicker(<ServicePicker instant aria-label="Услуга" value="" services={items} onChange={(id) => add(id)} />)
  await choose(screen.getByRole('combobox', { name: 'Услуга' }), 'Удаление · 2 варианта')
  await userEvent.click(within(screen.getByRole('group', { name: 'Вариант: Удаление' })).getByRole('button', { name: 'сложный' }))
  await userEvent.click(screen.getByRole('button', { name: 'Добавить: сложный' }))
  expect(add).toHaveBeenCalledWith(2)
})
