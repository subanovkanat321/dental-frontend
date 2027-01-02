import { readFileSync } from 'node:fs'

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { Home } from './Home'
import { AREAS, onArea } from './map/previewAreas'
import { catalogSpots } from './map/spots'
import type { PriceTopic } from './Prices'
import { fitRow } from './rowFit'
import type { DirectoryClinic } from './web'

/** Рисунок карты (canvas) здесь пустой — проверяем метки и карточки. */
vi.mock('protomaps-leaflet', async (original) => {
  const L = await import('leaflet')
  return { ...(await original<object>()), leafletLayer: () => L.layerGroup() }
})

/**
 * Первый экран главной tish.kg (2026-12-31, владелец: «другие клиники с основного сайта не видны… на карте, списком»): поиск, один
 * список — сначала клиники Tish, ниже остальные, рядом карта с теми же местами. Клиники и места вымышленные.
 */
const svc = (name: string, priceSom: number, topics: string[]) => ({ name, priceSom, group: 'THERAPY' as const, topics })

const CLINICS: DirectoryClinic[] = [
  { name: 'Стоматология Тест', pageUrl: '/c/test', city: 'Бишкек', address: 'ул. Тестовая 1', doctors: [{ fullName: 'Айгерим Тестова' }],
    bookingUrl: '/c/test#book', rating: { average: 5, count: 18 }, verified: true, lat: 42.87, lon: 74.59,
    services: [svc('Консультация', 500, ['konsultaciya-stomatologa']), svc('Пломба', 2500, ['lechenie-kariesa']), svc('Канал', 6000, ['lechenie-kanalov'])] },
  { name: 'Дент Пример', pageUrl: '/c/primer', city: 'Бишкек', address: 'пр. Примерный 22', doctors: [{ fullName: 'Бакыт Примеров' }],
    bookingUrl: '/c/primer#book', rating: { average: 4.8, count: 42 }, lat: 42.85, lon: 74.62,
    services: [svc('Консультация', 300, ['konsultaciya-stomatologa'])] },
  { name: 'Улыбка Демо', pageUrl: '/c/demo', city: 'Бишкек', address: 'мкр. Демо 5', doctors: [], services: [] },
]
const OTHERS: Schemas['OtherClinicsOtherClinic'][] = [
  { id: 1, name: 'Тест-Берег', address: 'ул. Вымышленная, 1', city: 'Бишкек', phone: '996555000701', whatsapp: '996555000701', lat: 42.88, lon: 74.61, open: false },
  { id: 2, name: 'Тест-Гора', address: 'ул. Вымышленная, 2', city: 'Бишкек', phone: '996555000702', open: false },
]
const PLACES: Schemas['CityPlacesPlaces'] = {
  labs: [{ code: 'proba', name: 'Дент-Проба', city: 'Бишкек', address: 'ул. Тестовая, 9', works: 3, lat: 42.86, lon: 74.6 }],
  places: [{ id: 5, kinds: ['SHOP'], name: 'Тест-Щётка', city: 'Бишкек', delivery: false, spots: [{ address: 'ул. Тестовая, 7', lat: 42.87, lon: 74.6 }] }],
}
const topic = (slug: string, title: string, words: string[], minSom: number): PriceTopic => ({ slug, title, genitive: title.toLowerCase(), url: `/prices/${slug}`, count: 1, minSom,
  words, spread: { count: 1, minSom, medianSom: minSom, maxSom: minSom, cheapestName: 'Стоматология Тест', cheapestUrl: '/c/test' }, cities: [] })
const TOPICS = [topic('lechenie-kariesa', 'Лечение кариеса', ['кариес'], 2500), topic('lechenie-kanalov', 'Лечение каналов', ['канал'], 6000)]

beforeEach(() => {
  // jsdom не считает размеры, а карте нужен экран
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  Element.prototype.scrollIntoView = vi.fn()
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/clinics/others', () => HttpResponse.json(OTHERS)),
    http.get('*/web/places', () => HttpResponse.json(PLACES)),
    http.get('*/web/prices', () => HttpResponse.json(TOPICS)),
    http.get('*/web/stats', () => HttpResponse.json({})),
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

/** Окно компьютера: карта рядом со списком (без этого — раскладка телефона). */
const desktop = () => vi.stubGlobal('matchMedia', (query: string) => ({
  matches: query.includes('min-width: 1000px'), media: query, addEventListener() {}, removeEventListener() {},
}))

const list = () => screen.getByRole('region', { name: /^Клиники/ })
const cardNames = () => within(list()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const ALL = ['Стоматология Тест', 'Дент Пример', 'Улыбка Демо', 'Тест-Берег', 'Тест-Гора']
const opened = async () => {
  await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })
  await within(list()).findByRole('heading', { level: 3, name: 'Тест-Гора' })
}
const important = () => within(screen.getByRole('group', { name: 'Что важнее' }))

test('список сразу: сначала клиники Tish, ниже «Другие стоматологии»; каждая — один раз, число — всех', async () => {
  render(<Home />)
  await opened()
  expect(cardNames()).toEqual(ALL)
  expect(within(list()).getByRole('heading', { level: 2, name: /^Клиники/ })).toHaveTextContent('5')
  const others = within(list()).getByRole('region', { name: /Другие стоматологии/ })
  expect(within(others).getAllByRole('article')).toHaveLength(2)
  // «Подобрать клинику» (2026-12-11, «почему клиники дублируются?») своих карточек не рисует
  expect(document.querySelector('.finder-results, .finder-card')).toBeNull()
  // Запись помнит, что пациент пришёл с tish.kg
  const card = screen.getByRole('heading', { level: 3, name: 'Стоматология Тест' }).closest('article')!
  expect(within(card).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/test?from=tish#book')
})

test('карточка клиники: проверенная оценка и «Проверена Tish» одной строкой; мало отзывов — честно', async () => {
  render(<Home />)
  const card = (await within(list()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })).closest('article')!
  expect(card).toHaveTextContent('★ 5,0 по 18 проверенным отзывам')
  expect(card).toHaveTextContent('✓ Проверена Tish')
  const plain = within(list()).getByRole('heading', { level: 3, name: 'Улыбка Демо' }).closest('article')!
  expect(plain).not.toHaveTextContent('★')
})

test('«Найти» — плавно к списку и фокус на его заголовок', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  await user.type(screen.getByRole('searchbox'), 'примеров{Enter}')
  expect(cardNames()).toEqual(['Дент Пример'])
  const title = within(list()).getByRole('heading', { level: 2, name: /^Клиники/ })
  expect(title).toHaveFocus()
  expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(list())
})

test('«Дешевле всего» упорядочивает тот же список, у карточек — почему здесь; нажали ещё раз — обычный порядок', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const cheap = important().getByRole('button', { name: 'Дешевле всего' })
  await user.click(cheap)
  // Цен остальных клиник мы не знаем — в подборке их нет
  await waitFor(() => expect(cardNames()).toEqual(['Дент Пример', 'Стоматология Тест']))
  expect(cheap).toHaveAttribute('aria-pressed', 'true')
  const cheapest = within(list()).getByRole('heading', { level: 3, name: 'Дент Пример' }).closest('article')!
  expect(within(cheapest).getByRole('list', { name: 'Почему здесь' })).toHaveTextContent('Консультация — от 300 сом, дешевле всех в Бишкеке')
  await user.click(cheap)
  await waitFor(() => expect(cardNames()).toEqual(ALL))
})

test('«ночью болит зуб» в поиске — подбор по смыслу: что, похоже, нужно, и «не диагноз»; стёрли — снова весь список', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const search = screen.getByRole('searchbox')
  await user.type(search, 'ночью болит зуб')
  await waitFor(() => expect(cardNames()).toEqual(['Стоматология Тест']))
  expect(list()).toHaveTextContent('Похоже, вам нужно: Лечение каналов')
  expect(list()).toHaveTextContent('Это не диагноз')
  expect(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Лечение каналов' })).toHaveAttribute('aria-pressed', 'true')
  await user.clear(search)
  await waitFor(() => expect(cardNames()).toEqual(ALL))
})

test('поиск ищет и среди остальных клиник; не нашлось нигде — «Показать все клиники»', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const search = screen.getByRole('searchbox')
  await user.type(search, 'берег')
  expect(list()).toHaveTextContent('Среди клиник с онлайн-записью не нашлось — посмотрите ниже.')
  expect(cardNames()).toEqual(['Тест-Берег'])
  await user.clear(search)
  await user.type(search, 'нет такой')
  expect(list()).toHaveTextContent('Ничего не нашлось — попробуйте другое слово или город.')
  await user.click(within(list()).getByRole('button', { name: 'Показать все клиники' }))
  expect(search).toHaveValue('')
  expect(cardNames()).toEqual(ALL)
})

test('телефон: карта — картинкой с метками, нажали — во весь экран, «Списком» закрывает; «На карте» у карточки открывает это место', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const preview = screen.getByRole('button', { name: /Открыть карту\s*3 места/ })
  expect(preview.querySelectorAll('.map-preview-pin').length).toBeGreaterThan(0)
  expect(screen.queryByRole('region', { name: 'Карта' })).not.toBeInTheDocument()
  await user.click(preview)
  const map = await screen.findByRole('region', { name: 'Карта' })
  expect(window.location.search).toBe('?view=map')
  await user.click(within(map).getByRole('button', { name: 'Списком' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Карта' })).not.toBeInTheDocument())
  expect(window.location.search).toBe('')
  // Точки у «Улыбка Демо» нет — и кнопки нет
  const card = (name: string) => within(within(list()).getByRole('heading', { level: 3, name }).closest('article')!)
  expect(card('Улыбка Демо').queryByRole('button', { name: 'На карте' })).not.toBeInTheDocument()
  await user.click(card('Дент Пример').getByRole('button', { name: 'На карте' }))
  expect(await screen.findByRole('region', { name: 'Дент Пример' })).toHaveTextContent('пр. Примерный 22')
})

test('компьютер: карта рядом со списком без нажатий; карточка под курсором — её метка крупнее; «На карте» — карточка на карте', async () => {
  desktop()
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  expect(screen.queryByRole('button', { name: /Открыть карту/ })).not.toBeInTheDocument()
  const map = await screen.findByRole('region', { name: 'Карта' })
  expect(within(map).queryByRole('button', { name: 'Списком' })).not.toBeInTheDocument()
  await waitFor(() => expect(within(map).getByRole('button', { name: 'Тест-Берег' })).toBeInTheDocument())
  const card = within(list()).getByRole('heading', { level: 3, name: 'Дент Пример' }).closest('article')!
  fireEvent.pointerEnter(card)
  await waitFor(() => expect(within(map).getByRole('button', { name: 'Дент Пример' })).toHaveClass('is-lit'))
  fireEvent.pointerLeave(card)
  await waitFor(() => expect(within(map).getByRole('button', { name: 'Дент Пример' })).not.toHaveClass('is-lit'))
  await user.click(within(card).getByRole('button', { name: 'На карте' }))
  expect(await within(map).findByRole('region', { name: 'Дент Пример' })).toBeInTheDocument()
  // Адрес страницы «На карте» не трогает: карта и так на экране
  expect(window.location.search).toBe('')
})

// Владелец, 2027-01-02: «кнопка записаться вроде не стало на сайте основной, рядом с картой где-то сделай»
const intro = () => within(screen.getByRole('search').parentElement!)
const HINT = 'Выберите клинику и нажмите «Записаться»'

test('компьютер: «Записаться» прямо на карте — к списку с подсказкой, куда нажать; открыли место — у его карточки своя кнопка', async () => {
  desktop()
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const map = await screen.findByRole('region', { name: 'Карта' })
  // Карта рядом — второй такой же кнопки под поиском нет
  expect(intro().queryByRole('button', { name: 'Записаться' })).not.toBeInTheDocument()
  expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  await user.click(within(map).getByRole('button', { name: 'Записаться' }))
  expect(within(list()).getByRole('status')).toHaveTextContent(HINT)
  expect(within(list()).getByRole('heading', { level: 2, name: /^Клиники/ })).toHaveFocus()
  expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(list())
  // Выбрали клинику на карте — записываются кнопкой её карточки, общая не мешает
  const card = within(list()).getByRole('heading', { level: 3, name: 'Дент Пример' }).closest('article')!
  await user.click(within(card).getByRole('button', { name: 'На карте' }))
  const place = await within(map).findByRole('region', { name: 'Дент Пример' })
  expect(within(place).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/primer?from=tish#book')
  expect(within(map).queryByRole('button', { name: 'Записаться' })).not.toBeInTheDocument()
})

test('телефон: «Записаться» под картинкой карты и на самой карте — карта закрывается, список с подсказкой на экране', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  await user.click(intro().getByRole('button', { name: 'Записаться' }))
  expect(within(list()).getByRole('status')).toHaveTextContent(HINT)
  expect(within(list()).getByRole('heading', { level: 2, name: /^Клиники/ })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: /Открыть карту/ }))
  const map = await screen.findByRole('region', { name: 'Карта' })
  vi.mocked(Element.prototype.scrollIntoView).mockClear()
  ;(document.activeElement as HTMLElement).blur()
  await user.click(within(map).getByRole('button', { name: 'Записаться' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Карта' })).not.toBeInTheDocument())
  expect(window.location.search).toBe('')
  await waitFor(() => expect(within(list()).getByRole('heading', { level: 2, name: /^Клиники/ })).toHaveFocus())
  expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(list())
})

test('«Записаться» у карты: нашлась одна клиника — это сразу ссылка на её запись; магазины и «Для врачей» — без кнопки', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  await user.type(screen.getByRole('searchbox'), 'примеров')
  await waitFor(() => expect(cardNames()).toEqual(['Дент Пример']))
  expect(intro().getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/primer?from=tish#book')
  expect(intro().queryByRole('button', { name: 'Записаться' })).not.toBeInTheDocument()
  // Подсказка «выберите клинику» одной клинике не нужна
  expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  await user.clear(screen.getByRole('searchbox'))
  await user.click(await screen.findByRole('button', { name: /^Магазины/ }))
  expect(intro().queryByRole('button', { name: 'Записаться' })).not.toBeInTheDocument()
  expect(intro().queryByRole('link', { name: 'Записаться' })).not.toBeInTheDocument()
})

test('вкладки: магазины и «Для врачей» — с числом мест, вкладка остаётся в адресе', async () => {
  const user = userEvent.setup()
  render(<Home />)
  await opened()
  const tabs = within(await screen.findByRole('group', { name: 'Что показать' }))
  expect(tabs.getByRole('button', { name: 'Клиники 5' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(tabs.getByRole('button', { name: 'Магазины 1' }))
  expect(await screen.findByRole('heading', { name: 'Тест-Щётка' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Стоматология Тест' })).not.toBeInTheDocument()
  expect(window.location.search).toBe('?tab=shops')
  await user.click(tabs.getByRole('button', { name: 'Для врачей 1' }))
  expect(await screen.findByRole('heading', { name: 'Дент-Проба' })).toBeInTheDocument()
})

test('по-кыргызски: подборка, оценка и «Другие стоматологии» тоже переведены', async () => {
  localStorage.setItem('clinic.lang', 'ky')
  const user = userEvent.setup()
  render(<Home />)
  const kyList = () => screen.getByRole('region', { name: /^Клиникалар/ })
  const card = (await within(kyList()).findByRole('heading', { level: 3, name: 'Стоматология Тест' })).closest('article')!
  expect(card).toHaveTextContent('★ 5,0 — 18 текшерилген пикир боюнча')
  expect(await screen.findByRole('region', { name: /Башка стоматологиялар/ })).toBeInTheDocument()
  await user.click(within(screen.getByRole('group', { name: 'Эмнеси маанилүү' })).getByRole('button', { name: 'Эң арзан' }))
  const cheapest = (await within(kyList()).findByRole('heading', { level: 3, name: 'Дент Пример' })).closest('article')!
  expect(await within(cheapest).findByRole('list', { name: 'Эмне үчүн бул жерде' })).toBeInTheDocument()
})

test('точки карты: у вкладки — свои места, без точки места нет; на картинке города — только то, что в кадре', () => {
  const row = (c: DirectoryClinic) => ({ c })
  const places = { clinics: CLINICS.map(row), others: OTHERS.map((c) => ({ c, km: null })), labs: PLACES.labs, places: PLACES.places }
  expect(catalogSpots('clinics', places).map((s) => [s.key, s.tone])).toEqual([['/c/test', 'tish'], ['/c/primer', 'tish'], ['o1', 'other']])
  expect(catalogSpots('shops', places).map((s) => s.key)).toEqual(['p5-0'])
  expect(catalogSpots('doctors', places).map((s) => s.key)).toEqual(['lproba'])
  const [bishkek, osh] = AREAS
  const middle = onArea(bishkek!, { lat: bishkek!.lat, lon: bishkek!.lon })!
  expect(middle.x).toBeCloseTo(0.5)
  expect(middle.y).toBeCloseTo(0.5)
  // Севернее — выше, восточнее — правее; Ош на картинке Бишкека не показать
  const north = onArea(bishkek!, { lat: bishkek!.lat + 0.02, lon: bishkek!.lon + 0.05 })!
  expect(north.x).toBeGreaterThan(0.5)
  expect(north.y).toBeLessThan(0.5)
  expect(onArea(bishkek!, osh!)).toBeNull()
})

test('ряд кнопок: сколько поместилось — в одну строку с «Ещё», выбранная видна всегда; помещаются все — «Ещё» не нужна', () => {
  const widths = [100, 100, 100, 150, 60]
  expect(fitRow(widths, 600, 60, 10)).toEqual([0, 1, 2, 3, 4])
  // 100+10+100+10+100+10 + «Ещё» 60 = 390
  expect(fitRow(widths, 395, 60, 10)).toEqual([0, 1, 2])
  expect(fitRow(widths, 389, 60, 10)).toEqual([0, 1])
  // Нажали четвёртую: она шире — первых помещается меньше
  expect(fitRow(widths, 395, 60, 10, 3)).toEqual([0, 3])
  expect(fitRow(widths, 90, 60, 10, 4)).toEqual([4])
})

test('полоса «Вы стоматология? Всё о Tish для клиник» — белым по переливу: общее «.home a» (цвет ссылок) её не перекрашивает', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/site/home.css', 'utf8').replace(/@import[^;]+;/g, '')
  document.head.append(style)
  document.body.insertAdjacentHTML('beforeend', '<div class="home"><a class="home-strip" href="/about">Вы стоматология? <b>Всё о Tish</b></a><a href="/x">ссылка</a></div>')
  expect(getComputedStyle(document.querySelector<HTMLElement>('.home-strip')!).color).toBe('rgb(255, 255, 255)')
  expect(getComputedStyle(document.querySelector<HTMLElement>('.home a[href="/x"]')!).color).not.toBe('rgb(255, 255, 255)')
  style.remove()
  document.querySelector('.home')!.remove()
})
