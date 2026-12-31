import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Articles, type ArticlePage, type ArticleSummary } from './Articles'

afterEach(() => window.history.replaceState(null, '', '/'))

// Клиники и цены — вымышленные
const LIST: ArticleSummary[] = [
  { slug: 'skolko-stoit-implant', title: 'Сколько стоит имплант в Бишкеке', description: 'Из чего складывается цена…', url: '/articles/skolko-stoit-implant' },
  { slug: 'vypala-plomba', title: 'Выпала пломба — что делать', description: 'Что делать сразу…', url: '/articles/vypala-plomba' },
]

const PAGE: ArticlePage = {
  slug: 'skolko-stoit-implant', title: 'Сколько стоит имплант в Бишкеке', description: '…', path: '/articles/skolko-stoit-implant',
  sections: [{ heading: 'Из чего складывается цена', paragraphs: ['В объявлениях обычно пишут цену самого импланта.'], items: ['консультация и осмотр', 'коронка на имплант'] }],
  faq: [{ question: 'Больно ли ставить имплант?', answer: 'Имплант ставят под местной анестезией.' }],
  prices: { slug: 'implantaciya', title: 'Имплантация зубов', url: '/prices/implantaciya' },
  clinics: [{ name: 'Имплант Тест', pageUrl: '/c/impl1', priceSom: 5000, services: [{ name: 'Абатмент', priceSom: 5000 }], rating: { count: 0 },
    bookingUrl: '/c/impl1#book',
    estimate: { slug: 'implant', title: 'Имплант под ключ', pricesUrl: '/prices/implantaciya', totalSom: 65000, steps: [], missing: [], note: '…', disclaimer: '…' } }],
  clinicCount: 1, minSom: 5000,
  fullPrice: { title: 'Имплант под ключ', stages: ['КТ или снимок', 'Имплант', 'Коронка'], optional: [], minSom: 65000, count: 1, note: '…', disclaimer: '…' },
  related: [LIST[1]!], updatedOn: '2026-12-01',
}

test('статья: текст, чек-лист, «≈ полная цена», клиники с ценой и записью, вопросы, другие статьи', async () => {
  window.history.replaceState(null, '', '/articles/skolko-stoit-implant')
  server.use(http.get('*/web/articles/skolko-stoit-implant', () => HttpResponse.json(PAGE)))
  render(<Articles />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Сколько стоит имплант в Бишкеке' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Сколько стоит имплант в Бишкеке | Tish'))
  expect(screen.getByText('коронка на имплант')).toBeInTheDocument()
  expect(screen.getByText('✅ Что уточнить, когда сравниваете цены')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Сколько стоит всё лечение' })).toHaveTextContent(/≈ от 65\s000 сом/)
  const clinics = screen.getByRole('region', { name: /Клиники Tish: имплантация зубов/ })
  expect(within(clinics).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/impl1?from=tish#book')
  expect(within(clinics).getByRole('link', { name: /Все цены: Имплантация зубов/ })).toHaveAttribute('href', '/prices/implantaciya')
  expect(screen.getByText('Больно ли ставить имплант?')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Выпала пломба — что делать/ })).toHaveAttribute('href', '/articles/vypala-plomba')
})

test('список /articles и нет статьи — «Такой статьи нет»', async () => {
  window.history.replaceState(null, '', '/articles')
  server.use(http.get('*/web/articles', () => HttpResponse.json(LIST)))
  const { unmount } = render(<Articles />)
  expect(await screen.findByRole('link', { name: /Сколько стоит имплант в Бишкеке/ })).toHaveAttribute('href', '/articles/skolko-stoit-implant')
  unmount()

  window.history.replaceState(null, '', '/articles/nosuch')
  server.use(http.get('*/web/articles/nosuch', () => new HttpResponse(null, { status: 404 })))
  render(<Articles />)
  expect(await screen.findByText('Такой статьи нет.')).toBeInTheDocument()
})
