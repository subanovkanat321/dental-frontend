import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Home } from './Home'
import type { PriceTopic } from './Prices'
import type { DirectoryClinic } from './web'

/**
 * Главная tish.kg: один список клиник (2026-12-11, владелец: «почему клиники дублируются?»). «Подобрать клинику» не рисует
 * своих карточек — упорядочивает этот список и добавляет «почему здесь». Клиники вымышленные.
 */
const svc = (name: string, priceSom: number, topics: string[]) => ({ name, priceSom, group: 'THERAPY' as const, topics })

const CLINICS: DirectoryClinic[] = [
  { name: 'Стоматология Тест', pageUrl: '/c/test', city: 'Бишкек', address: 'ул. Тестовая 1', doctors: [{ fullName: 'Айгерим Тестова' }],
    bookingUrl: '/c/test#book', rating: { average: 5, count: 18 }, verified: true,
    services: [svc('Консультация', 500, ['konsultaciya-stomatologa']), svc('Пломба', 2500, ['lechenie-kariesa'])] },
  { name: 'Дент Пример', pageUrl: '/c/primer', city: 'Бишкек', address: 'пр. Примерный 22', doctors: [{ fullName: 'Бакыт Примеров' }],
    bookingUrl: '/c/primer#book', rating: { average: 4.8, count: 42 },
    services: [svc('Консультация', 300, ['konsultaciya-stomatologa'])] },
  { name: 'Улыбка Демо', pageUrl: '/c/demo', city: 'Бишкек', address: 'мкр. Демо 5', doctors: [], services: [] },
]

const TOPICS: PriceTopic[] = [
  { slug: 'lechenie-kariesa', title: 'Лечение кариеса', genitive: 'лечение кариеса', url: '/prices/lechenie-kariesa', count: 1, minSom: 2500,
    words: ['кариес'], spread: { count: 1, minSom: 2500, medianSom: 2500, maxSom: 2500, cheapestName: 'Стоматология Тест', cheapestUrl: '/c/test' }, cities: [] },
]

beforeEach(() => {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/prices', () => HttpResponse.json(TOPICS)),
    http.get('*/web/stats', () => HttpResponse.json({})),
  )
})
afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

const list = () => screen.getByRole('region', { name: /^Клиники/ })
const cardNames = () => within(list()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

test('на главной один список клиник: у «Подобрать клинику» нет своих карточек', async () => {
  render(<Home />)
  await screen.findByRole('region', { name: 'Подобрать клинику' })
  expect(await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })).toBeInTheDocument()
  // Каждая клиника — один раз на всей странице
  expect(screen.getAllByRole('heading', { level: 3, name: 'Стоматология Тест' })).toHaveLength(1)
  expect(document.querySelector('.finder-results, .finder-card')).toBeNull()
  expect(within(list()).getByRole('link', { name: 'Все фильтры и клиники →' })).toHaveAttribute('href', '/clinics')
})

test('карточка клиники: проверенная оценка и «Проверена Tish» одной строкой; мало отзывов — честно', async () => {
  render(<Home />)
  const card = (await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })).closest('article')!
  expect(card).toHaveTextContent('★ 5,0 по 18 проверенным отзывам')
  expect(card).toHaveTextContent('✓ Проверена Tish')
  const plain = within(list()).getByRole('heading', { level: 3, name: 'Улыбка Демо' }).closest('article')!
  expect(plain).not.toHaveTextContent('★')
})

test('«Посмотреть клиники (N)» — плавно к списку на главной и фокус на его заголовок', async () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  const user = userEvent.setup()
  render(<Home />)
  await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })
  await user.click(screen.getByRole('button', { name: 'Посмотреть клиники (3)' }))
  const title = within(list()).getByRole('heading', { level: 2 })
  expect(title).toHaveFocus()
  expect(scroll.mock.contexts.at(-1)).toBe(list())
  expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth', block: 'start' }))
})

test('«Дешевле всего» упорядочивает тот же список, у карточек — почему здесь; «Сбросить» возвращает обычный', async () => {
  Element.prototype.scrollIntoView = vi.fn()
  const user = userEvent.setup()
  render(<Home />)
  await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })
  expect(cardNames()).toEqual(['Стоматология Тест', 'Дент Пример', 'Улыбка Демо'])

  await user.click(within(screen.getByRole('group', { name: 'Что важнее' })).getByRole('button', { name: /Дешевле всего/ }))
  await waitFor(() => expect(cardNames()).toEqual(['Дент Пример', 'Стоматология Тест']))
  const status = within(list()).getByRole('status')
  expect(status).toHaveTextContent('Подобрано: 💸 Дешевле всего')
  const cheapest = within(list()).getByRole('heading', { level: 3, name: 'Дент Пример' }).closest('article')!
  expect(within(cheapest).getByRole('list', { name: 'Почему здесь' })).toHaveTextContent('Консультация — от 300 сом, дешевле всех в Бишкеке')
  expect(within(list()).getByRole('heading', { level: 2 })).toHaveTextContent('2')

  await user.click(within(status).getByRole('button', { name: 'Сбросить' }))
  await waitFor(() => expect(cardNames()).toEqual(['Стоматология Тест', 'Дент Пример', 'Улыбка Демо']))
  expect(within(list()).queryByText(/Подобрано/)).toBeNull()
})

test('по-кыргызски: подборка и оценка на карточке тоже переведены', async () => {
  localStorage.setItem('clinic.lang', 'ky')
  Element.prototype.scrollIntoView = vi.fn()
  const user = userEvent.setup()
  render(<Home />)
  const kyList = () => screen.getByRole('region', { name: /^Клиникалар/ })
  const card = (await within(kyList()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })).closest('article')!
  expect(card).toHaveTextContent('★ 5,0 — 18 текшерилген пикир боюнча')
  await user.click(within(screen.getByRole('group', { name: 'Эмнеси маанилүү' })).getByRole('button', { name: /Эң арзан/ }))
  expect(await within(kyList()).findByText(/Тандалды/)).toBeInTheDocument()
  expect(within(kyList()).getByRole('button', { name: 'Тазалоо' })).toBeInTheDocument()
})
