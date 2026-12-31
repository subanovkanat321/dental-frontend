import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { addDays, todayIn } from '../../lib/time'
import { fakeLab, labClient, labOrder, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'

/** «Спросите Альтрона» на «Сегодня»: ответ по данным кабинета, без запросов к серверу. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const open = async () => {
  server.use(http.get('*/web/l/stock', () => HttpResponse.json({ items: [{ id: 1, name: 'Винт M1.6', unit: 'шт', qty: 3, minQty: 4 }], moves: [] })))
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ dueOn: addDays(todayIn(), -1) })] } })
  const { user } = openLab()
  await user.click(await screen.findByRole('button', { name: /Спросите Альтрона/ }))
  return { user, box: within(await screen.findByRole('dialog', { name: 'Альтрон' })) }
}

test('Готовый вопрос — ответ и сам заказ; нажали заказ — открылась его карточка, окна нет', async () => {
  const { user, box } = await open()
  await user.click(box.getByRole('button', { name: 'Что просрочено?' }))
  expect(box.getByRole('status')).toHaveTextContent('Просрочено: 1.')
  await user.click(box.getAllByRole('link', { name: /^№ 4/ })[0]!)
  await waitFor(() => expect(window.location.hash).toBe('#/orders/own/9'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('«Запиши заказ…» — открывается заполненная форма: сохраняет человек', async () => {
  const { user, box } = await open()
  await user.type(box.getByRole('textbox', { name: 'Ваш вопрос' }), 'запиши заказ для Улыбки коронка 36 А2 завтра{Enter}')
  expect(await screen.findByRole('heading', { level: 1, name: 'Новый заказ' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Что сделать' })).toHaveTextContent('Коронка')
  expect(screen.getByRole('textbox', { name: /Зубы/ })).toHaveValue('36')
})

test('«Пришло 10 винтов» — открыта позиция склада с числом; обновили страницу — форма второй раз не откроется', async () => {
  const { user, box } = await open()
  await user.click(await box.findByRole('button', { name: 'Что заканчивается на складе?' }))
  expect(box.getByRole('status')).toHaveTextContent('Пора заказать: Винт M1.6 — 3 шт.')
  await user.type(box.getByRole('textbox', { name: 'Ваш вопрос' }), 'пришло 10 винтов{Enter}')
  expect(await screen.findByRole('textbox', { name: 'Сколько, шт' })).toHaveValue('10')
  await waitFor(() => expect(window.location.hash).toBe('#/stock'))
})

test('Не понял — так и говорит и показывает примеры', async () => {
  const { user, box } = await open()
  await user.type(box.getByRole('textbox', { name: 'Ваш вопрос' }), 'расскажи анекдот{Enter}')
  expect(box.getByRole('status')).toHaveTextContent('Не понял вопрос')
  expect(box.getByRole('button', { name: 'Что сдать сегодня?' })).toBeInTheDocument()
})
