import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ClinicContacts } from './ClinicSections'
import type { ClinicPage } from './web'

/** Вымышленная клиника: только то, что нужно блоку «Как добраться». */
const base: ClinicPage = {
  name: 'Жемчуг', city: 'Бишкек', address: 'ул. Тестовая 7', phones: ['996555123456', '996312000111'], whatsapp: '996555123456', settingUp: false,
  telegramUrl: 'https://t.me/tish_bot?start=c_test01', instagram: 'https://instagram.com/zhemchug.test', bookingUrl: '/c/test01#book',
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '08:00:00', end: '20:00:00' },
  profile: { amenities: ['CARD'], landmark: '2 этаж, рядом с парком', faq: [] },
  doctors: [], services: [],
}

/** Подменный IntersectionObserver: блок «показывается» только по команде теста. */
function stubObserver() {
  const callbacks: IntersectionObserverCallback[] = []
  class IO {
    constructor(cb: IntersectionObserverCallback) { callbacks.push(cb) }
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() { return [] }
  }
  vi.stubGlobal('IntersectionObserver', IO)
  return () => act(() => callbacks.forEach((cb) => cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)))
}

afterEach(() => vi.unstubAllGlobals())

test('карточка как у olio.kg: заголовок, ориентир, адрес с «Маршрутом», телефон крупно, часы сгруппированы, запись и соцсети', async () => {
  const onBook = vi.fn()
  render(<ClinicContacts d={base} lang="ru" id="kontakty" onBook={onBook} />)
  const block = screen.getByRole('region', { name: 'Нас легко найти' })
  expect(block).toHaveTextContent('Контакты')
  expect(block).toHaveTextContent('2 этаж, рядом с парком')
  expect(block).toHaveTextContent('ул. Тестовая 7')
  // Точки на карте нет — «Маршрут» и кнопка на карте ведут в Google Карты по адресу
  expect(within(block).getByRole('link', { name: 'Маршрут' })).toHaveAttribute('href', expect.stringContaining('google.com/maps/search/?api=1&query=%D0%91'))
  expect(within(block).getByRole('link', { name: 'Google Карты' })).toBeInTheDocument()
  expect(within(block).getByRole('link', { name: 'Позвонить +996 555 123 456' })).toHaveAttribute('href', 'tel:+996555123456')
  expect(within(block).getByRole('link', { name: /Позвонить \+996 312/ })).toHaveAttribute('href', 'tel:+996312000111')
  expect(block).toHaveTextContent('звонки и WhatsApp')
  expect(block).toHaveTextContent('Пн–Сб: 08:00–20:00')
  expect(block).toHaveTextContent('Вс: выходной')
  expect(block).not.toHaveTextContent('Понедельник')
  expect(block).toHaveTextContent('Оплата: Наличные · Оплата картой')
  expect(within(block).getByRole('link', { name: 'Написать в WhatsApp' })).toHaveAttribute('href', expect.stringContaining('wa.me/996555123456'))
  expect(within(block).getByRole('link', { name: 'Telegram' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_test01')
  expect(within(block).getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/zhemchug.test')
  await userEvent.setup().click(within(block).getByRole('button', { name: 'Записаться онлайн' }))
  expect(onBook).toHaveBeenCalled()
  // Координат нет — настоящей карты нет, остаётся рисунок
  expect(block.querySelector('iframe')).toBeNull()
  expect(block.querySelector('.cs-map svg')).not.toBeNull()
})

test('без WhatsApp, Telegram и Instagram — без круглых значков; WhatsApp на другом номере — подпись «звонки»', () => {
  render(<ClinicContacts d={{ ...base, whatsapp: undefined, telegramUrl: undefined, instagram: undefined }} lang="ru" id="kontakty" onBook={null} />)
  const block = screen.getByRole('region', { name: 'Нас легко найти' })
  expect(block.querySelector('.cs-socials')).toBeNull()
  expect(within(block).queryByRole('button', { name: 'Записаться онлайн' })).toBeNull()
  expect(block).toHaveTextContent(/звонки$|звонкиПн/)
  expect(block).not.toHaveTextContent('звонки и WhatsApp')
})

test('точка на карте есть: карта Яндекса грузится только когда блок доскроллили; до загрузки — рисунок; жесты — после нажатия', async () => {
  const intersect = stubObserver()
  render(<ClinicContacts d={{ ...base, lat: 42.8746, lon: 74.5698 }} lang="ky" id="kontakty" onBook={null} />)
  const block = screen.getByRole('region', { name: 'Бизди табуу оңой' })
  expect(block).toHaveTextContent('Дш–Иш: 08:00–20:00')
  expect(block).toHaveTextContent('Жк: дем алыш')
  expect(within(block).getByRole('link', { name: 'Маршрут' })).toHaveAttribute('href', 'https://2gis.kg/?m=74.5698,42.8746/17')
  expect(within(block).getByRole('link', { name: '2ГИСте ачуу' })).toHaveAttribute('href', 'https://2gis.kg/?m=74.5698,42.8746/17')
  expect(block.querySelector('iframe')).toBeNull()
  intersect()
  const frame = within(block).getByTitle('Карта: Жемчуг — кантип жетүү')
  expect(frame).toHaveAttribute('src', 'https://yandex.ru/map-widget/v1/?ll=74.569800,42.874600&z=16&pt=74.569800,42.874600,pm2rdm&lang=ru_RU')
  expect(frame).toHaveAttribute('loading', 'lazy')
  const box = block.querySelector('.cs-map-box')!
  expect(box).not.toHaveClass('is-loaded')
  fireEvent.load(frame)
  expect(box).toHaveClass('is-loaded')
  // Слой поверх карты: прокрутка страницы не застревает в карте, пока не нажали
  await userEvent.setup().click(within(block).getByRole('button', { name: 'Картаны жылдыруу үчүн басыңыз' }))
  expect(box).toHaveClass('is-active')
  expect(within(block).queryByRole('button', { name: 'Картаны жылдыруу үчүн басыңыз' })).toBeNull()
})

test('ссылка на карточку 2ГИС клиники — её и открывают «Маршрут» и кнопка на карте', () => {
  render(<ClinicContacts d={{ ...base, lat: 42.87, lon: 74.6, mapUrl: 'https://2gis.kg/bishkek/firm/700000000000001' }} lang="ru" id="kontakty" onBook={null} />)
  const block = screen.getByRole('region', { name: 'Нас легко найти' })
  expect(within(block).getByRole('link', { name: 'Маршрут' })).toHaveAttribute('href', 'https://2gis.kg/bishkek/firm/700000000000001')
  expect(within(block).getByRole('link', { name: 'Открыть в 2ГИС' })).toHaveAttribute('href', 'https://2gis.kg/bishkek/firm/700000000000001')
})
