import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'

import type { Schemas } from '../../api/client'
import { server } from '../../test/server'
import { Directory } from '../Directory'
import type { DirectoryClinic } from '../web'

/** «На карте» каталога. Рисунок карты (canvas) здесь пустой — проверяем метки и карточки. Все места вымышленные. */
vi.mock('protomaps-leaflet', async (original) => {
  const L = await import('leaflet')
  return { ...(await original<object>()), leafletLayer: () => L.layerGroup() }
})

const CLINIC: DirectoryClinic = {
  name: 'Улыбка', address: 'ул. Тестовая, 1', city: 'Бишкек', pageUrl: '/c/ulybka', doctors: [], services: [], bookingUrl: '/c/ulybka#book', lat: 42.87, lon: 74.59,
}
const OTHERS: Schemas['OtherClinicsOtherClinic'][] = [
  { id: 1, name: 'Зуб Даю', address: 'ул. Тестовая, 5', city: 'Бишкек', phone: '996555000701', whatsapp: '996555000701', lat: 42.89, lon: 74.63, open: false },
  { id: 2, name: 'Без Точки', address: 'за углом', city: 'Бишкек', phone: '996555000702', open: false },
]
const PLACES: Schemas['CityPlacesPlaces'] = {
  labs: [{ code: 'proba', name: 'Дент-Проба', city: 'Бишкек', address: 'ул. Тестовая, 9', works: 3, lat: 42.86, lon: 74.6 }],
  places: [{ id: 5, kinds: ['SHOP'], name: 'Тест-Щётка', city: 'Бишкек', delivery: false,
    spots: [{ address: 'ул. Тестовая, 7', lat: 42.87, lon: 74.6 }, { address: 'ул. Тестовая, 8', lat: 42.9, lon: 74.66 }] }],
}

beforeEach(() => {
  // jsdom не считает размеры, а карте нужен экран
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([CLINIC])),
    http.get('*/web/clinics/others', () => HttpResponse.json(OTHERS)),
    http.get('*/web/places', () => HttpResponse.json(PLACES)),
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

/** Нажать метку: карта сначала подгоняет масштаб и рисует метки заново — старая могла уже исчезнуть. detail: 2 — два теста подряд
 * жмут быстрее человека, и Leaflet принял бы это за двойное нажатие. */
async function press(name: string, nth = 0) {
  await waitFor(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[nth]!, { detail: 2 })
    expect(screen.getByRole('region', { name })).toBeInTheDocument()
  })
}

test('клиники на карте: нажали метку — карточка с записью; без точки — только в списке; «Списком» закрывает карту', async () => {
  const user = userEvent.setup()
  render(<Directory />)
  await user.click(await screen.findByRole('button', { name: 'На карте' }))
  const map = await screen.findByRole('region', { name: 'Карта' })
  expect(window.location.search).toBe('?view=map')
  await press('Улыбка')
  const tish = within(map).getByRole('region', { name: 'Улыбка' })
  expect(within(tish).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/ulybka?from=tish#book')
  expect(within(map).queryByRole('button', { name: 'Без Точки' })).not.toBeInTheDocument()
  // Клиника не из Tish — та же запись, что в списке
  await press('Зуб Даю')
  await user.click(within(within(map).getByRole('region', { name: 'Зуб Даю' })).getByRole('button', { name: 'Записаться: Зуб Даю' }))
  expect(within(map).getByRole('button', { name: 'Болит зуб' })).toBeInTheDocument()
  await user.click(within(map).getByRole('button', { name: 'Закрыть' }))
  expect(within(map).queryByRole('region', { name: 'Зуб Даю' })).not.toBeInTheDocument()
  await user.click(within(map).getByRole('button', { name: 'Списком' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Карта' })).not.toBeInTheDocument())
  expect(window.location.search).toBe('')
})

test('вкладки на карте: у магазина каждая точка — своя метка, у врачей — лаборатории', async () => {
  window.history.replaceState(null, '', '/clinics?view=map&tab=shops')
  const user = userEvent.setup()
  render(<Directory />)
  const map = await screen.findByRole('region', { name: 'Карта' })
  await waitFor(() => expect(within(map).getAllByRole('button', { name: 'Тест-Щётка' })).toHaveLength(2))
  await press('Тест-Щётка', 1)
  expect(within(map).getByRole('region', { name: 'Тест-Щётка' })).toHaveTextContent(/ул\. Тестовая, 8.*Ещё 1 адрес/)
  await user.click(within(map).getByRole('button', { name: 'Для врачей' }))
  await press('Дент-Проба')
  expect(within(map).getByRole('link', { name: 'Цены и фото работ: Дент-Проба' })).toHaveAttribute('href', '/lab/proba')
})
