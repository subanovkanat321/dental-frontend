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
  id: n, name: `Тест-Берег ${n}`, address: `ул. Вымышленная, ${n}`, city: 'Бишкек', phone: `99655500${1000 + n}`, whatsapp: `99655500${1000 + n}`, ...over,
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
  // «Это ваша клиника?» — регистрация, где её название уже в поиске
  expect(decoded(within(others).getAllByRole('link', { name: 'Это ваша клиника?' })[0]!)).toBe('/start?from=catalog&find=Тест-Берег 1')
  expect(decoded(within(others).getByRole('link', { name: 'Исправить или убрать карточку' }))).toContain('убрать карточку')
})

/** Что ушло на сервер при записи. */
function takesRequests(answer: () => Response = () => HttpResponse.json({ clinicToken: 'c'.repeat(43), patientToken: 'p'.repeat(43), botUrl: `https://t.me/test_bot?start=z_${'p'.repeat(43)}` }, { status: 201 })) {
  const sent: { id: string; body: unknown }[] = []
  server.use(http.post('*/web/clinics/others/:id/requests', async ({ params, request }) => {
    sent.push({ id: String(params.id), body: await request.json() })
    return answer()
  }))
  return sent
}

test('«Записаться»: работа, день и точный час; клинике — готовое сообщение со ссылкой, пациенту — ответ в Telegram', async () => {
  const sent = takesRequests()
  const user = catalog([OTHER(1)])
  const card = within(await section()).getByRole('article')
  const press = (name: string) => user.click(within(card).getByRole('button', { name }))
  await press('Записаться: Тест-Берег 1')
  await press('Записаться')
  expect(within(card).getByRole('alert')).toHaveTextContent('Выберите, что нужно')
  await press('Болит зуб')
  await press('Завтра')
  await press('15:00')
  await user.type(within(card).getByRole('textbox', { name: 'Как вас зовут' }), 'Айгуль')
  await press('Записаться')
  const link = await within(card).findByRole('link', { name: 'Отправить в WhatsApp' })
  expect(sent).toEqual([{ id: '1', body: { lang: 'ru', name: 'Айгуль', what: 'PAIN', date: '2026-11-12', time: '15:00', part: 'ANY' } }])
  expect(decoded(link)).toBe('https://wa.me/996555001001?text=Здравствуйте! Пишу с tish.kg. Хочу записаться на приём.\nМеня зовут: Айгуль.\nЧто нужно: болит зуб.\n'
    + `Удобно: завтра, 12 ноября, в 15:00.\nПодтвердите время одним нажатием: ${window.location.origin}/z#${'c'.repeat(43)}`)
  expect(within(card).getByRole('link', { name: 'Получить ответ в Telegram' })).toHaveAttribute('href', `https://t.me/test_bot?start=z_${'p'.repeat(43)}`)
  expect(within(card).getByRole('link', { name: 'Моя заявка' })).toHaveAttribute('href', `/z#${'p'.repeat(43)}`)
})

test('без дня — часть дня; сегодня прошедших часов нет; сервер отказал — причина на карточке', async () => {
  const sent = takesRequests(() => HttpResponse.json({ detail: 'С этого устройства сегодня уже было несколько заявок' }, { status: 429 }))
  const user = catalog([OTHER(1)])
  const card = within(await section()).getByRole('article')
  const press = (name: string) => user.click(within(card).getByRole('button', { name }))
  await press('Записаться: Тест-Берег 1')
  await press('Сегодня')
  expect(within(card).queryByRole('button', { name: '12:00' })).toBeNull()
  expect(within(card).getByRole('button', { name: '13:00' })).toBeInTheDocument()
  await press('Любой день')
  await press('вечером')
  await press('Осмотр')
  await press('Записаться')
  expect(await within(card).findByRole('alert')).toHaveTextContent('уже было несколько заявок')
  expect(sent[0]!.body).toMatchObject({ what: 'CHECKUP', date: null, time: null, part: 'EVENING', name: null })
})

test('городской номер — только позвонить; нет телефона — Instagram', async () => {
  catalog([OTHER(1, { phone: '996312000502', whatsapp: undefined }), OTHER(2, { phone: undefined, whatsapp: undefined, instagram: 'test_bereg' })])
  const [city, insta] = within(await section()).getAllByRole('article')
  expect(within(city!).queryByRole('button', { name: /Записаться/ })).toBeNull()
  expect(within(city!).queryByRole('link', { name: /WhatsApp/ })).toBeNull()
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
