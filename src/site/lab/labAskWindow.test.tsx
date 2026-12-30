import { screen, waitFor, within } from '@testing-library/react'

import { addDays, todayIn } from '../../lib/time'
import { fakeLab, labClient, labOrder, openLab, warmLab } from '../../test/lab'

/** «Спросите Альтрона» на «Сегодня»: ответ по данным кабинета, без запросов к серверу. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const open = async () => {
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
  expect(screen.getByRole('textbox', { name: 'Что сделать' })).toHaveValue('Коронка')
  expect(screen.getByRole('textbox', { name: /Зубы/ })).toHaveValue('36')
})

test('Не понял — так и говорит и показывает примеры', async () => {
  const { user, box } = await open()
  await user.type(box.getByRole('textbox', { name: 'Ваш вопрос' }), 'расскажи анекдот{Enter}')
  expect(box.getByRole('status')).toHaveTextContent('Не понял вопрос')
  expect(box.getByRole('button', { name: 'Что сдать сегодня?' })).toBeInTheDocument()
})
