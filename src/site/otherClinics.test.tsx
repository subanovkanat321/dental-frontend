import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/** «Другие стоматологии» — клиники не из Tish в каталоге. Все вымышленные. */
type Other = Schemas['OtherClinicsOtherClinic']

const TISH = (name: string): DirectoryClinic => ({
  name, address: 'ул. Тестовая, 1', city: 'Бишкек', pageUrl: `/c/${name}`, doctors: [{ fullName: 'Айгуль Тестова' }], bookingUrl: `/c/${name}#book`, openNow: name === 'Улыбка',
  services: [{ name: 'Чистка', priceSom: 2000, group: 'HYGIENE', topics: [] }],
})
const OTHER = (n: number, over: Partial<Other> = {}): Other => ({
  name: `Тест-Берег ${n}`, address: `ул. Вымышленная, ${n}`, city: 'Бишкек', phone: `99655500${1000 + n}`, whatsapp: `99655500${1000 + n}`, ...over,
})

function catalog(others: Other[]) {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([TISH('Улыбка'), TISH('Жемчуг')])),
    http.get('*/web/clinics/others', () => HttpResponse.json(others)),
  )
  render(<Directory />)
  return userEvent.setup()
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  vi.unstubAllGlobals()
})

const section = () => screen.findByRole('region', { name: /Другие стоматологии/ })
const decoded = (link: HTMLElement) => decodeURIComponent(link.getAttribute('href')!)

test('сначала клиники Tish, ниже — остальные; без оценок и цен, список не бесконечный', async () => {
  const user = catalog([...Array(30).keys()].map((i) => OTHER(i + 1)))
  const others = await section()
  expect(others).toHaveTextContent('Другие стоматологии · 30')
  const own = screen.getByRole('heading', { name: /Наши клиники/ })
  expect(own.compareDocumentPosition(others) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(within(others).getAllByRole('article')).toHaveLength(24)
  await user.click(within(others).getByRole('button', { name: 'Показать ещё 6' }))
  expect(within(others).getAllByRole('article')).toHaveLength(30)
  expect(within(others).getByRole('link', { name: 'Подключить онлайн-запись бесплатно' })).toHaveAttribute('href', '/start')
  expect(decoded(within(others).getByRole('link', { name: 'Исправить или убрать карточку' }))).toContain('убрать карточку')
})

test('«Написать в WhatsApp»: что нужно, когда и имя — готовым сообщением с tish.kg', async () => {
  const user = catalog([OTHER(1)])
  const card = within(await section()).getByRole('article')
  await user.click(within(card).getByRole('button', { name: 'Написать в WhatsApp' }))
  await user.click(within(card).getByRole('button', { name: 'Болит зуб' }))
  await user.click(within(card).getByRole('button', { name: 'завтра' }))
  await user.click(within(card).getByRole('button', { name: 'вечером' }))
  await user.type(within(card).getByRole('textbox', { name: 'Как вас зовут' }), 'Айгуль')
  expect(decoded(within(card).getByRole('link', { name: 'Открыть WhatsApp' }))).toBe('https://wa.me/996555001001?text=Здравствуйте! Пишу с tish.kg. '
    + 'Хочу записаться на приём.\nМеня зовут: Айгуль.\nЧто нужно: болит зуб.\nУдобно: завтра, вечером.\nПодтвердите, пожалуйста, время.')
  expect(card).toHaveTextContent('Вы записаны, когда клиника ответит')
})

test('городской номер — только позвонить; нет телефона — Instagram', async () => {
  catalog([OTHER(1, { phone: '996312000502', whatsapp: undefined }), OTHER(2, { phone: undefined, whatsapp: undefined, instagram: 'test_bereg' })])
  const [city, insta] = within(await section()).getAllByRole('article')
  expect(within(city!).queryByRole('button', { name: /WhatsApp/ })).toBeNull()
  expect(within(city!).getByRole('link', { name: 'Позвонить: Тест-Берег 1' })).toHaveAttribute('href', 'tel:+996312000502')
  expect(city).not.toHaveTextContent(/312/)
  expect(within(insta!).getByRole('link', { name: 'Instagram: Тест-Берег 2' })).toHaveAttribute('href', 'https://instagram.com/test_bereg')
})

test('поиск общий; включили фильтр — клиник, про которые мы этого не знаем, нет', async () => {
  const user = catalog([OTHER(1), OTHER(2, { name: 'Тест-Гора' })])
  await section()
  await user.type(screen.getByRole('searchbox'), 'гора')
  expect(within(await section()).getAllByRole('article')).toHaveLength(1)
  expect(screen.getByText('Среди клиник с онлайн-записью не нашлось — посмотрите ниже.')).toBeInTheDocument()
  await user.clear(screen.getByRole('searchbox'))
  await user.click(screen.getByRole('button', { name: 'Открыто сейчас' }))
  expect(screen.queryByRole('region', { name: /Другие стоматологии/ })).toBeNull()
})

test('показ выключен — раздела нет', async () => {
  catalog([])
  expect(await screen.findByRole('heading', { name: /Наши клиники/ })).toBeInTheDocument()
  expect(screen.queryByText(/Другие стоматологии/)).toBeNull()
})

test('номера на карточке нет; с компьютера не позвонить — после нажатия «Позвонить» номер виден', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: fine'), addEventListener() {}, removeEventListener() {} }))
  const user = catalog([OTHER(1)])
  const card = within(await section()).getByRole('article')
  expect(card).not.toHaveTextContent('555')
  await user.click(within(card).getByRole('link', { name: 'Позвонить: Тест-Берег 1' }))
  expect(card).toHaveTextContent('+996 555 001 001')
})
