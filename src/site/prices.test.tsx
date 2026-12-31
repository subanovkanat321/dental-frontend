import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { priceTopicFor } from '../lib/serviceSearch'
import { server } from '../test/server'
import { Directory } from './Directory'
import { pricePath } from './pricePath'
import { Prices, type PricePage, type PriceTopic } from './Prices'
import type { DirectoryClinic } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const sp = (minSom: number, cheapestName = 'Дент Ош Тест') => ({ count: 1, minSom, medianSom: minSom, maxSom: minSom, cheapestName, cheapestUrl: '/c/osh1' })

const TOPICS: PriceTopic[] = [
  { slug: 'udalenie-zuba', title: 'Удаление зуба', genitive: 'удаление зуба', url: '/prices/udalenie-zuba', count: 2, minSom: 1200,
    cities: [{ slug: 'bishkek', name: 'Бишкек', count: 1, where: 'в Бишкеке', spread: sp(1500) }, { slug: 'osh', name: 'Ош', count: 1, where: 'в Оше', spread: sp(1200) }],
    words: ['удален', 'экстракц'], spread: sp(1200) },
  { slug: 'udalenie-zuba-mudrosti', title: 'Удаление зуба мудрости', genitive: 'удаление зуба мудрости', url: '/prices/udalenie-zuba-mudrosti',
    count: 1, minSom: 3000, cities: [{ slug: 'bishkek', name: 'Бишкек', count: 1, where: 'в Бишкеке', spread: sp(1500) }], words: ['удален', 'экстракц'], spread: sp(3000) },
  { slug: 'chistka-zubov', title: 'Профессиональная чистка зубов', genitive: 'профессиональную чистку зубов', url: '/prices/chistka-zubov',
    count: 1, minSom: 800, cities: [], words: ['чистк', 'гигиен', 'камн'], spread: sp(800) },
]

const PAGE: PricePage = {
  spread: sp(1200),
  slug: 'udalenie-zuba', title: 'Удаление зуба', h1: 'Удаление зуба в Оше — цены в 1 клинике', description: '…', path: '/prices/udalenie-zuba/osh',
  canonical: '/prices/udalenie-zuba/osh', city: 'Ош', where: 'в Оше', intro: ['Удаление зуба — одна из самых частых услуг.'],
  clinics: [{ name: 'Дент Ош Тест', pageUrl: '/c/osh1', address: 'Ленина 1', city: 'Ош', priceSom: 1200, services: [{ name: 'Экстракция зуба', priceSom: 1200 }],
    rating: { average: 4.8, count: 5 }, bookingUrl: '/c/osh1#book' }],
  minSom: 1200, maxSom: 1200, faq: [{ question: 'Сколько стоит удаление зуба в Оше?', answer: 'В 1 клинике Tish в Оше — от 1 200 сом.' }],
  cities: TOPICS[0]!.cities, related: [{ slug: 'chistka-zubov', title: 'Профессиональная чистка зубов', url: '/prices/chistka-zubov' }],
  updatedOn: '2026-11-30', articles: [],
}

test('адрес страницы цен: услуга и город', () => {
  expect(pricePath('/prices')).toEqual({ slug: null, city: null })
  expect(pricePath('/prices/udalenie-zuba')).toEqual({ slug: 'udalenie-zuba', city: null })
  expect(pricePath('/prices/udalenie-zuba/osh')).toEqual({ slug: 'udalenie-zuba', city: 'osh' })
})

test('страница цен: заголовок, клиника с ценой «от», рейтингом и записью, город, вопросы, другие цены', async () => {
  window.history.replaceState(null, '', '/prices/udalenie-zuba/osh')
  let asked = ''
  server.use(http.get('*/web/prices/udalenie-zuba', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json(PAGE)
  }))
  render(<Prices />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Удаление зуба в Оше — цены в 1 клинике' })).toBeInTheDocument()
  // «Где дешевле» — по серверному разбросу цен страницы, с «окончательная цена — после осмотра»
  expect(screen.getByRole('region', { name: 'Где дешевле' })).toHaveTextContent('Самая доступная цена на удаление зуба в Оше — Дент Ош Тест, от 1 200 сом')
  expect(screen.getByRole('region', { name: 'Где дешевле' })).toHaveTextContent('окончательная цена — после осмотра')
  expect(asked).toBe('?city=osh')
  await waitFor(() => expect(document.title).toBe('Удаление зуба в Оше — цены в 1 клинике | Tish'))
  const row = within(screen.getByRole('list', { name: 'Клиники и цены' })).getAllByRole('listitem')[0]!
  expect(within(row).getByRole('link', { name: 'Дент Ош Тест' })).toHaveAttribute('href', '/c/osh1?from=tish')
  expect(row).toHaveTextContent(/от 1\s200 сом/)
  expect(row).toHaveTextContent('4,8')
  expect(within(row).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/osh1?from=tish#book')
  expect(screen.getByRole('link', { name: 'Ош · 1' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'Все города' })).toHaveAttribute('href', '/prices/udalenie-zuba')
  expect(screen.getByText('Сколько стоит удаление зуба в Оше?')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Профессиональная чистка зубов' })).toHaveAttribute('href', '/prices/chistka-zubov')
})

test('страницы нет (нет клиник с ценой) — «цен пока нет» и ссылки', async () => {
  window.history.replaceState(null, '', '/prices/viniry')
  server.use(http.get('*/web/prices/viniry', () => new HttpResponse(null, { status: 404 })))
  render(<Prices />)
  expect(await screen.findByText('Цен на эту услугу пока нет.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все клиники' })).toHaveAttribute('href', '/clinics')
})

test('список /prices: услуги с ценой «от» и числом клиник', async () => {
  window.history.replaceState(null, '', '/prices')
  server.use(http.get('*/web/prices', () => HttpResponse.json(TOPICS)))
  render(<Prices />)
  const link = await screen.findByRole('link', { name: /Удаление зуба мудрости/ })
  expect(link).toHaveAttribute('href', '/prices/udalenie-zuba-mudrosti')
  expect(link).toHaveTextContent(/от 3\s000 сом · 1 клиника/)
})

test('поиск каталога по услуге находит страницу цен', () => {
  expect(priceTopicFor('удаление', TOPICS)?.slug).toBe('udalenie-zuba')
  expect(priceTopicFor('удаление зуба мудрости', TOPICS)?.slug).toBe('udalenie-zuba-mudrosti')
  expect(priceTopicFor('чистка', TOPICS)?.slug).toBe('chistka-zubov')
  expect(priceTopicFor('гигиена', TOPICS)?.slug).toBe('chistka-zubov')
  expect(priceTopicFor('Улыбка', TOPICS)).toBeNull()
  expect(priceTopicFor('', TOPICS)).toBeNull()
})

test('каталог: под поиском «удаление» — «Цены на удаление зуба ›», внизу — все страницы цен', async () => {
  const clinic = (name: string, city: string): DirectoryClinic => ({
    name, city, pageUrl: `/c/${name}`, doctors: [], services: [{ name: 'Удаление зуба', priceSom: 1500, group: 'SURGERY', topics: [] }],
  })
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([clinic('Улыбка', 'Бишкек'), clinic('Дент', 'Ош')])),
    http.get('*/web/prices', () => HttpResponse.json(TOPICS)),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics?q=удаление')
  render(<Directory />)
  expect(await screen.findByRole('link', { name: 'Цены на удаление зуба ›' })).toHaveAttribute('href', '/prices/udalenie-zuba')
  const nav = screen.getByRole('navigation', { name: 'Цены на услуги' })
  // Три страницы цен и «Полезно знать» (статьи)
  expect(within(nav).getAllByRole('link')).toHaveLength(4)
  expect(within(nav).getByRole('link', { name: '📖 Полезно знать' })).toHaveAttribute('href', '/articles')
})
