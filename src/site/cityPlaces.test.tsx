import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/** «Всё для зубов» на /clinics: вкладки «Магазины» и «Для врачей». Все места вымышленные. */
type Places = Schemas['CityPlacesPlaces']

const CLINIC = (name: string): DirectoryClinic => ({
  name, address: 'ул. Тестовая, 1', city: 'Бишкек', pageUrl: `/c/${name}`, doctors: [{ fullName: 'Айгуль Тестова' }], bookingUrl: `/c/${name}#book`, openNow: true,
  services: [{ name: 'Чистка', priceSom: 2000, group: 'HYGIENE', topics: [] }],
})
const PLACES: Places = {
  labs: [{ code: 'dent-proba', name: 'Дент-Проба', city: 'Бишкек', address: 'ул. Вымышленная, 3', works: 12, fromSom: 2500 }],
  places: [
    { id: 1, kinds: ['SHOP'], name: 'Тест-Щётка', what: 'щётки и ирригаторы', city: 'Бишкек', delivery: true, site: 'instagram.com/test_shop, test-shop.example',
      spots: [{ address: 'ул. Вымышленная, 7', hours: 'Пн–Сб 9–18', phone: '996312000701', whatsapp: '996555000702' }, { address: 'ул. Вымышленная, 17' }] },
    { id: 2, kinds: ['MATERIALS'], name: 'Тест-Склад', what: 'пломбы', city: 'Бишкек', delivery: false, spots: [{ address: 'ул. Вымышленная, 8', phone: '996312000703' }] },
    { id: 3, kinds: ['LAB'], name: 'Тест-Лаба', city: 'Ош', delivery: false, spots: [{ address: 'ул. Вымышленная, 9' }] },
  ],
}

function catalog(places: Places = PLACES) {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([CLINIC('Улыбка'), CLINIC('Жемчуг')])),
    http.get('*/web/places', () => HttpResponse.json(places)),
  )
  render(<Directory />)
  return userEvent.setup()
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const tabs = () => screen.findByRole('group', { name: 'Что ищете' })

test('магазины: контакты кнопками, номера на карточке нет, второй адрес свёрнут; вкладка — в адресе страницы', async () => {
  const user = catalog()
  await user.click(within(await tabs()).getByRole('button', { name: 'Магазины' }))
  const shops = screen.getByRole('region', { name: /Магазины для зубов/ })
  expect(within(shops).getAllByRole('article')).toHaveLength(1)
  expect(shops).toHaveTextContent('щётки и ирригаторы')
  expect(shops).toHaveTextContent('Доставка')
  expect(shops).not.toHaveTextContent('996')
  const wa = within(shops).getByRole('link', { name: 'WhatsApp: Тест-Щётка' }).getAttribute('href')!
  expect(wa).toContain('996555000702')
  expect(decodeURIComponent(wa)).toContain('Пишу с tish.kg')
  expect(within(shops).getByRole('link', { name: 'Позвонить: Тест-Щётка' })).toHaveAttribute('href', 'tel:+996312000701')
  expect(within(shops).getByRole('link', { name: 'Instagram: Тест-Щётка' })).toHaveAttribute('href', 'https://instagram.com/test_shop')
  expect(within(shops).getByText('Ещё 1 адрес')).toBeInTheDocument()
  // Клиники на другой вкладке не мешают
  expect(screen.queryByRole('heading', { name: /Наши клиники/ })).not.toBeInTheDocument()
  expect(window.location.search).toBe('?tab=shops')
  await user.click(within(await tabs()).getByRole('button', { name: 'Клиники' }))
  expect(await screen.findByRole('heading', { name: /Наши клиники/ })).toBeInTheDocument()
  expect(window.location.search).toBe('')
})

test('для врачей: лаборатория в Tish первой, с ценой и ссылкой; фильтры по виду и городу', async () => {
  window.history.replaceState(null, '', '/clinics?tab=doctors')
  const user = catalog()
  const region = await screen.findByRole('region', { name: /Лаборатории и склады/ })
  const cards = within(region).getAllByRole('article')
  expect(cards).toHaveLength(3)
  expect(cards[0]).toHaveTextContent('12 работ в прайсе · от 2 500 сом')
  expect(within(cards[0]!).getByRole('link', { name: 'Цены и фото работ: Дент-Проба' })).toHaveAttribute('href', '/lab/dent-proba')
  await user.click(within(region).getByRole('button', { name: 'Материалы' }))
  expect(within(region).getAllByRole('article').map((a) => a.querySelector('h3')!.textContent)).toEqual(['Тест-Склад'])
  await user.click(within(region).getByRole('button', { name: 'Ош' }))
  expect(region).toHaveTextContent('Ничего не нашлось')
  await user.click(within(region).getByRole('button', { name: 'Показать всё' }))
  expect(within(region).getAllByRole('article')).toHaveLength(3)
})

test('показывать нечего — вкладок нет, старая ссылка на магазины открывает клиники', async () => {
  window.history.replaceState(null, '', '/clinics?tab=shops')
  catalog({ labs: [], places: [] })
  expect(await screen.findByRole('heading', { name: /Наши клиники/ })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Что ищете' })).not.toBeInTheDocument()
})
