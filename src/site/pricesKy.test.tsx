import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Articles, type ArticlePage, type ArticleSummary } from './Articles'
import { langHref, langParam } from './priceLang'
import { Prices, type PricePage } from './Prices'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

// Клиники и цены — вымышленные; подписи услуг и вопросы — как их присылает сервер с ?lang=ky
const sp = { count: 2, minSom: 1200, medianSom: 1500, maxSom: 1800, cheapestName: 'Дент Ош Тест', cheapestUrl: '/c/osh1' }

const PAGE_KY: PricePage = {
  spread: sp, slug: 'udalenie-zuba', title: 'Тиш жулдуруу', h1: 'Тиш жулдуруу Ошто — 2 клиникадагы баалар', description: '…',
  path: '/prices/udalenie-zuba/osh', canonical: '/prices/udalenie-zuba/osh', city: 'Ош', where: 'Ошто', intro: ['Тиш жулдуруу — көп кызматтардын бири.'],
  clinics: [{ name: 'Дент Ош Тест', pageUrl: '/c/osh1', address: 'Ленина 1', city: 'Ош', priceSom: 1200,
    services: [{ name: 'Экстракция зуба', priceSom: 1200 }], rating: { average: 4.8, count: 5 }, bookingUrl: '/c/osh1#book' }],
  minSom: 1200, maxSom: 1800, faq: [{ question: 'Ошто тиш жулдуруу канча турат?', answer: '1 200 сомдон.' }],
  cities: [{ slug: 'bishkek', name: 'Бишкек', count: 1, where: 'Бишкекте', spread: sp }, { slug: 'osh', name: 'Ош', count: 1, where: 'Ошто', spread: sp }],
  related: [{ slug: 'chistka-zubov', title: 'Тиштерди кесипкөй тазалоо', url: '/prices/chistka-zubov' }],
  updatedOn: '2026-12-17', articles: [{ slug: 'bolit-zub-chto-delat', title: 'Тиш ооруйт: кабыл алууга чейин эмне кылуу керек', url: '/articles/bolit-zub-chto-delat' }],
}

test('ссылки и запросы на кыргызском: ?lang=ky; на русском — без параметра', () => {
  expect(langHref('/prices/implantaciya', 'ky')).toBe('/prices/implantaciya?lang=ky')
  expect(langHref('/prices/implantaciya', 'ru')).toBe('/prices/implantaciya')
  expect(langParam('ky', 'city=osh')).toBe('?city=osh&lang=ky')
  expect(langParam('ru', 'city=osh')).toBe('?city=osh')
  expect(langParam('ru')).toBe('')
})

test('страница цен ?lang=ky: подписи по-кыргызски, данные с сервера с lang=ky, ссылки сохраняют язык', async () => {
  window.history.replaceState(null, '', '/prices/udalenie-zuba/osh?lang=ky')
  let asked = ''
  server.use(http.get('*/web/prices/udalenie-zuba', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json(PAGE_KY)
  }))
  render(<Prices />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Тиш жулдуруу Ошто — 2 клиникадагы баалар' })).toBeInTheDocument()
  expect(asked).toBe('?city=osh&lang=ky')
  expect(screen.getByText(/1\s200 сомдон 1\s800 сомго чейин/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Кайда арзан' })).toHaveTextContent('Ошто тиш жулдуруу эң арзан баасы — Дент Ош Тест')
  const row = within(screen.getByRole('list', { name: 'Клиникалар жана баалар' })).getAllByRole('listitem')[0]!
  expect(within(row).getByRole('link', { name: 'Жазылуу' })).toHaveAttribute('href', '/c/osh1?from=tish#book')
  expect(row).toHaveTextContent(/1\s200 сомдон/)
  expect(screen.getByRole('link', { name: 'Бардык шаарлар' })).toHaveAttribute('href', '/prices/udalenie-zuba?lang=ky')
  expect(screen.getByRole('link', { name: 'Тиштерди кесипкөй тазалоо' })).toHaveAttribute('href', '/prices/chistka-zubov?lang=ky')
  expect(screen.getByRole('link', { name: 'Тиш ооруйт: кабыл алууга чейин эмне кылуу керек' })).toHaveAttribute('href',
    '/articles/bolit-zub-chto-delat?lang=ky')
  expect(screen.getByRole('heading', { name: 'Көп берилген суроолор' })).toBeInTheDocument()
  expect(document.documentElement.lang).toBe('ky')
})

test('переключатель «Русский»: запрос без lang, адрес без ?lang', async () => {
  window.history.replaceState(null, '', '/prices/udalenie-zuba/osh?lang=ky')
  const asked: string[] = []
  server.use(http.get('*/web/prices/udalenie-zuba', ({ request }) => {
    const search = new URL(request.url).search
    asked.push(search)
    return HttpResponse.json(search.includes('lang=ky') ? PAGE_KY : { ...PAGE_KY, title: 'Удаление зуба', h1: 'Удаление зуба в Оше — цены в 2 клиниках', where: 'в Оше' })
  }))
  render(<Prices />)
  await screen.findByRole('heading', { level: 1, name: 'Тиш жулдуруу Ошто — 2 клиникадагы баалар' })
  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Удаление зуба в Оше — цены в 2 клиниках' })).toBeInTheDocument()
  expect(window.location.search).toBe('')
  expect(asked).toEqual(['?city=osh&lang=ky', '?city=osh'])
  expect(screen.getByRole('link', { name: 'Все города' })).toHaveAttribute('href', '/prices/udalenie-zuba')
})

const LIST_KY: ArticleSummary[] = [
  { slug: 'skolko-stoit-implant', title: 'Бишкекте имплант канча турат', description: '…', url: '/articles/skolko-stoit-implant' },
]

const ARTICLE_KY: ArticlePage = {
  slug: 'vypala-plomba', title: 'Пломба түшүп калды — эмне кылуу керек', description: '…', path: '/articles/vypala-plomba',
  sections: [{ heading: 'Дароо эмне кылуу керек', paragraphs: [], items: ['оозду жылуу суу менен чайкаңыз'] }],
  faq: [{ question: 'Оорубаса — күтсө болобу?', answer: 'Көпкө кечиктирбеген жакшы.' }],
  prices: { slug: 'lechenie-kariesa', title: 'Кариести дарылоо жана пломба', url: '/prices/lechenie-kariesa' },
  clinics: [{ name: 'Пломба Тест', pageUrl: '/c/pl1', priceSom: 2500, services: [{ name: 'Пломба', priceSom: 2500 }], rating: { count: 0 }, bookingUrl: '/c/pl1#book' }],
  clinicCount: 1, minSom: 2500, related: LIST_KY, updatedOn: '2026-12-17',
}

test('статья ?lang=ky: текст с сервера, подписи по-кыргызски, ссылки с языком', async () => {
  window.history.replaceState(null, '', '/articles/vypala-plomba?lang=ky')
  let asked = ''
  server.use(http.get('*/web/articles/vypala-plomba', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json(ARTICLE_KY)
  }))
  render(<Articles />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Пломба түшүп калды — эмне кылуу керек' })).toBeInTheDocument()
  expect(asked).toBe('?lang=ky')
  await waitFor(() => expect(document.title).toBe('Пломба түшүп калды — эмне кылуу керек | Tish'))
  const clinics = screen.getByRole('region', { name: /Tishтеги клиникалар: кариести дарылоо жана пломба — 2\s500 сомдон/ })
  expect(within(clinics).getByRole('link', { name: 'Жазылуу' })).toHaveAttribute('href', '/c/pl1?from=tish#book')
  expect(within(clinics).getByRole('link', { name: /Бардык баалар: Кариести дарылоо жана пломба/ })).toHaveAttribute('href',
    '/prices/lechenie-kariesa?lang=ky')
  expect(screen.getByRole('link', { name: /Бишкекте имплант канча турат/ })).toHaveAttribute('href', '/articles/skolko-stoit-implant?lang=ky')
  expect(screen.getByRole('heading', { name: 'Дагы макалалар' })).toBeInTheDocument()
})

test('список статей ?lang=ky', async () => {
  window.history.replaceState(null, '', '/articles?lang=ky')
  server.use(http.get('*/web/articles', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('lang') === 'ky' ? LIST_KY : [])))
  render(<Articles />)
  expect(await screen.findByRole('link', { name: /Бишкекте имплант канча турат/ })).toHaveAttribute('href', '/articles/skolko-stoit-implant?lang=ky')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Пайдалуу маалымат')
})
