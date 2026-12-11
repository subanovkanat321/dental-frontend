import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/**
 * Каталог /clinics: один список клиник (2026-12-11, владелец: «почему клиники дублируются?»). «Подобрать клинику» не рисует
 * своих карточек — упорядочивает «Наши клиники» и добавляет «почему здесь». Клиники вымышленные.
 */
const svc = (name: string, priceSom: number, topics: string[]) => ({ name, priceSom, group: 'THERAPY' as const, topics })

const CLINICS: DirectoryClinic[] = [
  { name: 'Стоматология Тест', pageUrl: '/c/test', city: 'Бишкек', address: 'ул. Тестовая 1', doctors: [{ fullName: 'Айгерим Тестова' }],
    bookingUrl: '/c/test#book', rating: { average: 5, count: 18 }, verified: true,
    services: [svc('Консультация', 500, ['konsultaciya-stomatologa'])] },
  { name: 'Дент Пример', pageUrl: '/c/primer', city: 'Бишкек', address: 'пр. Примерный 22', doctors: [{ fullName: 'Бакыт Примеров' }],
    bookingUrl: '/c/primer#book', rating: { average: 4.8, count: 42 },
    services: [svc('Консультация', 300, ['konsultaciya-stomatologa'])] },
  { name: 'Улыбка Демо', pageUrl: '/c/demo', city: 'Бишкек', address: 'мкр. Демо 5', doctors: [], services: [] },
]

beforeEach(() => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CLINICS)), http.get('*/web/prices', () => HttpResponse.json([])))
})
afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

const list = () => screen.getByRole('region', { name: /^Наши клиники/ })
const names = () => within(list()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

test('/clinics: подборка без своих карточек, «Посмотреть клиники» — к «Наши клиники» с фокусом', async () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  const user = userEvent.setup()
  render(<Directory />)
  await within(await screen.findByRole('region', { name: /^Наши клиники/ })).findByRole('heading', { level: 3, name: 'Стоматология Тест' })
  expect(screen.getAllByRole('heading', { level: 3, name: 'Стоматология Тест' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Посмотреть клиники (3)' }))
  expect(document.querySelector('.finder-results, .finder-card')).toBeNull()
  expect(within(list()).getByRole('heading', { level: 2 })).toHaveFocus()
  expect(scroll.mock.contexts.at(-1)).toBe(list())
})

test('/clinics: «Дешевле всего» упорядочивает «Наши клиники», у карточек «почему здесь»; «Сбросить» — обычный список', async () => {
  Element.prototype.scrollIntoView = vi.fn()
  const user = userEvent.setup()
  render(<Directory />)
  await within(await screen.findByRole('region', { name: /^Наши клиники/ })).findByRole('heading', { level: 3, name: 'Стоматология Тест' })
  expect(names()).toEqual(['Стоматология Тест', 'Дент Пример', 'Улыбка Демо'])

  await user.click(within(screen.getByRole('group', { name: 'Что важнее' })).getByRole('button', { name: /Дешевле всего/ }))
  await waitFor(() => expect(names()).toEqual(['Дент Пример', 'Стоматология Тест']))
  const status = within(list()).getByRole('status')
  expect(status).toHaveTextContent('Подобрано: 💸 Дешевле всего')
  const card = within(list()).getByRole('heading', { level: 3, name: /Дент Пример/ }).closest('article')!
  const why = within(card).getByRole('list', { name: 'Почему здесь' })
  expect(why).toHaveTextContent('Консультация — от 300 сом, дешевле всех в Бишкеке')
  // Оценку карточка показывает сама — в «почему здесь» её не повторяем
  expect(why).not.toHaveTextContent('★')

  await user.click(within(status).getByRole('button', { name: 'Сбросить' }))
  await waitFor(() => expect(names()).toEqual(['Стоматология Тест', 'Дент Пример', 'Улыбка Демо']))
})
