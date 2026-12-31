import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { searchClinic, fromPrice } from '../lib/serviceSearch'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import { presetFromUrl } from './bookingPreset'
import type { ClinicPage, DirectoryClinic, WebBookingInfo } from './web'

/** Клиники, врачи и цены — вымышленные. */
type Window = Schemas['FreeTodayWindow']

/** Завтра 10:00 по Бишкеку (UTC+6) — 04:00 UTC. */
const TOMORROW = addDays(todayIn(), 1)
const AT = `${TOMORROW}T04:00:00Z`

const WINDOW: Window = {
  startAt: AT, clinicName: 'Улыбка Тест', address: 'ул. Тестовая 1', city: 'Бишкек', doctorName: 'Айгерим Садыкова Бакытовна',
  serviceName: 'Первичная консультация', durationMinutes: 30, priceSom: 500, pageUrl: '/c/abc123',
  bookingUrl: `/c/abc123?service=5&doctor=2&at=${AT}#book`, clinicCode: 'abc123', doctorId: 2, serviceTypeId: 5,
}

const clinic = (name: string, extra: Partial<DirectoryClinic> = {}): DirectoryClinic => ({ name, pageUrl: `/c/${name}`, doctors: [], ...extra })

const CLINICS: DirectoryClinic[] = [
  clinic('Дент', { services: [{ name: 'Удаление зуба', priceSom: 3000, group: 'SURGERY', topics: [] }, { name: 'Чистка зубов', priceSom: 2500, group: 'HYGIENE', topics: [] }],
    openNow: true, weekends: true, kids: false }),
  clinic('Улыбка', { services: [{ name: 'Удаление зуба мудрости', priceSom: 1500, group: 'SURGERY', topics: [] },
    { name: 'Осмотр ребёнка', group: 'KIDS', topics: [] }], openNow: false, weekends: false, kids: true }),
  clinic('Ак-Тиш', { services: [{ name: 'Установка импланта', priceSom: 40000, group: 'IMPLANTS', topics: [] }], openNow: true, weekends: false, kids: false }),
]

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('поиск по услуге: окончания, слова пациентов и кыргызский; цена «от» по найденным', () => {
  const services = CLINICS[1]!.services
  expect(searchClinic(['Улыбка'], services, 'удаление').hits.map((s) => s.name)).toEqual(['Удаление зуба мудрости'])
  expect(searchClinic(['Улыбка'], services, 'детский').hits.map((s) => s.name)).toEqual(['Осмотр ребёнка'])
  expect(searchClinic(['Улыбка'], CLINICS[0]!.services, 'гигиена').hits.map((s) => s.name)).toEqual(['Чистка зубов'])
  expect(searchClinic(['Улыбка'], services, 'тиш жулдуруу').hits.map((s) => s.name)).toEqual(['Удаление зуба мудрости'])
  expect(searchClinic(['Улыбка'], services, 'жулдуруу').hits.map((s) => s.name)).toEqual(['Удаление зуба мудрости'])
  expect(searchClinic(['Улыбка'], services, 'улыбка').hits).toEqual([])
  expect(searchClinic(['Улыбка'], services, 'улыбка').match).toBe(true)
  expect(searchClinic(['Улыбка'], services, 'имплант').match).toBe(false)
  expect(fromPrice(searchClinic(['Дент'], CLINICS[0]!.services, 'зуб').hits)).toBe(2500)
})

test('каталог: «удаление» — клиники с услугой, дешевле выше, цена «от»; «до 2 000 сом» и фильтры — в адресе', async () => {
  window.history.replaceState(null, '', '/clinics')
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  const user = userEvent.setup()
  render(<Directory />)
  await user.type(await screen.findByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'удаление')

  const cards = screen.getAllByRole('article')
  expect(cards.map((c) => within(c).getByRole('heading').textContent)).toEqual(['Улыбка', 'Дент'])
  expect(within(cards[0]!).getByText('Удаление зуба мудрости')).toBeInTheDocument()
  expect(within(cards[0]!).getByText('от 1 500 сом')).toBeInTheDocument()
  expect(within(cards[1]!).getByText('от 3 000 сом')).toBeInTheDocument()

  await user.click(within(screen.getByRole('group', { name: 'Цена' })).getByRole('button', { name: /до 2\s000 сом/ }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  expect(new URLSearchParams(window.location.search).get('max')).toBe('2000')
  expect(new URLSearchParams(window.location.search).get('q')).toBe('удаление')

  await user.click(within(screen.getByRole('group', { name: 'Цена' })).getByRole('button', { name: 'Любая' }))
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Открыто сейчас' }))
  expect(screen.getAllByRole('article').map((c) => within(c).getByRole('heading').textContent)).toEqual(['Дент'])
  expect(new URLSearchParams(window.location.search).get('open')).toBe('1')
})

test('каталог: фильтры из ссылки (?kids=1, ?weekend=1) и «Показать все клиники» их снимает', async () => {
  window.history.replaceState(null, '', '/clinics?kids=1')
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  const user = userEvent.setup()
  const { unmount } = render(<Directory />)
  expect((await screen.findAllByRole('article')).map((c) => within(c).getByRole('heading').textContent)).toEqual(['Улыбка'])
  expect(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: 'Детский врач' })).toHaveAttribute('aria-pressed', 'true')
  unmount()

  window.history.replaceState(null, '', '/clinics?kids=1&weekend=1')
  render(<Directory />)
  expect(await screen.findByText('Ничего не нашлось — попробуйте другое слово.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Показать все клиники' }))
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(window.location.search).toBe('')
})

test('«Болит зуб? Свободно сегодня»: окна над каталогом, кнопка — запись на это время; KY; пусто — блока нет', async () => {
  let cityAsked: string | null = 'none'
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/free-today', ({ request }) => {
      cityAsked = new URL(request.url).searchParams.get('city')
      return HttpResponse.json([WINDOW] satisfies Window[])
    }),
  )
  const { unmount } = render(<Directory />)
  const block = await screen.findByRole('region', { name: /Болит зуб\? Свободно сегодня/ })
  expect(cityAsked).toBeNull()
  expect(within(block).getByText('Завтра')).toBeInTheDocument()
  expect(within(block).getByText('10:00')).toBeInTheDocument()
  expect(within(block).getByText('Улыбка Тест')).toBeInTheDocument()
  // Врач — коротко, без отчества
  expect(within(block).getByText(/Айгерим Садыкова$/)).toBeInTheDocument()
  expect(within(block).getByText(/от 500 сом/)).toBeInTheDocument()
  expect(within(block).getByRole('link', { name: /Записаться: Завтра 10:00, Улыбка Тест/ })).toHaveAttribute('href', WINDOW.bookingUrl.replace('#', '&from=tish#'))
  // Название клиники — ссылка на её сайт (владелец 2026-12-03)
  expect(within(block).getAllByRole('link', { name: 'Улыбка Тест' })[0]).toHaveAttribute('href', '/c/abc123?from=tish')
  // Памятка «пока ждёте приёма» — свёрнута, раскрывается нажатием: когда срочно (103), что можно и нельзя, «не заменяет осмотр»
  const tips = within(block).getByText('Что делать, пока ждёте приёма ›')
  expect(within(block).getByText('Срочно к врачу или звоните 103, если:', { exact: false })).not.toBeVisible()
  await userEvent.click(tips)
  expect(within(block).getByText('Срочно к врачу или звоните 103, если:', { exact: false })).toBeVisible()
  expect(within(block).getByText('прикладывать таблетку к десне или зубу')).toBeVisible()
  expect(within(block).getByText(/не заменяют осмотр/)).toBeVisible()
  unmount()

  localStorage.setItem('clinic.lang', 'ky')
  render(<Directory />)
  const ky = await screen.findByRole('region', { name: /Тиш ооруйбу\? Бүгүн бош убакыт/ })
  expect(within(ky).getByText('Эртең')).toBeInTheDocument()
  expect(within(ky).getByRole('link', { name: /Жазылуу/ })).toBeInTheDocument()
  expect(within(ky).getByText('Кабыл алууну күтүп жатканда эмне кылуу керек ›')).toBeInTheDocument()
})

test('«Свободно сегодня» пусто — блока нет', async () => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  render(<Directory />)
  expect(await screen.findAllByRole('article')).toHaveLength(3)
  expect(screen.queryByRole('region', { name: /Болит зуб/ })).not.toBeInTheDocument()
})

const PAGE: ClinicPage = {
  name: 'Улыбка Тест', address: 'ул. Тестовая 1', phones: ['996555000111'], doctors: [{ fullName: 'Айгерим Садыкова' }],
  services: [], bookingUrl: '/c/abc123#book', settingUp: false,
}

const INFO: WebBookingInfo = {
  clinicName: 'Улыбка Тест', legalName: 'ИП Тестова', address: 'ул. Тестовая 1', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 1, fullName: 'Бакыт Маматов' }, { id: 2, fullName: 'Айгерим Садыкова' }],
  services: [{ id: 5, name: 'Первичная консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60 }],
}

function booking(starts: string[]) {
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(PAGE)),
    http.get('*/web/booking', () => HttpResponse.json(INFO)),
    http.get('*/web/booking/slots', () => HttpResponse.json({ workingDay: true, starts, taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])),
    http.get('*/web/booking/free-days', () => HttpResponse.json([TOMORROW])),
  )
}

test('ссылка «Свободно сегодня» открывает запись сразу на шаге «Контакты» с выбранными услугой, врачом и временем', async () => {
  window.history.replaceState(null, '', `/c/abc123?service=5&doctor=2&at=${AT}#book`)
  booking([AT])
  render(<ClinicSite />)
  expect(await screen.findByRole('textbox', { name: 'Имя пациента' })).toBeVisible()
  const summary = screen.getByRole('region', { name: 'Ваша запись' })
  expect(within(summary).getByText('Первичная консультация')).toBeInTheDocument()
  expect(within(summary).getByText('Айгерим Садыкова')).toBeInTheDocument()
  expect(within(summary).getByText('10:00')).toBeInTheDocument()
})

test('время из ссылки уже заняли — шаг «Время» с подсказкой', async () => {
  window.history.replaceState(null, '', `/c/abc123?service=5&doctor=2&at=${AT}#book`)
  booking([`${TOMORROW}T05:00:00Z`])
  render(<ClinicSite />)
  expect(await screen.findByText('Это время уже заняли — выберите другое')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '11:00' })).toBeInTheDocument()
})

test('готовый выбор из адреса: только целые id и время UTC, иначе — запись с начала', () => {
  expect(presetFromUrl(`?service=5&doctor=2&at=${AT}`)).toEqual({ serviceId: 5, doctorId: 2, date: TOMORROW, time: '10:00' })
  expect(presetFromUrl('?service=5&doctor=2')).toBeNull()
  expect(presetFromUrl(`?service=x&doctor=2&at=${AT}`)).toBeNull()
  expect(presetFromUrl('?service=5&doctor=2&at=2026-13-45T99:00:00Z')).toBeNull()
})

test('«Свободно сегодня»: одно ближайшее окно на клинику и не больше шести карточек', async () => {
  // 8 клиник по два окна (как присылает сервер): первая клиника — 10:00 и 11:00
  const many: Window[] = Array.from({ length: 8 }, (_, i) => [0, 1].map((k) => {
    const at = `${TOMORROW}T0${4 + k}:00:00Z`
    return { ...WINDOW, clinicName: `Клиника ${i + 1}`, clinicCode: `c${i + 1}`, pageUrl: `/c/c${i + 1}`, startAt: at, bookingUrl: `/c/c${i + 1}?at=${at}#book` }
  })).flat()
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/free-today', () => HttpResponse.json(many satisfies Window[])),
  )
  render(<Directory />)
  const block = await screen.findByRole('region', { name: /Болит зуб\? Свободно сегодня/ })
  const slots = within(within(block).getByRole('list', { name: 'Свободное время' })).getAllByRole('listitem')
  expect(slots).toHaveLength(6)
  expect(within(block).getAllByText('10:00')).toHaveLength(6)
  expect(within(block).queryByText('11:00')).not.toBeInTheDocument()
  expect(within(block).queryByText('Клиника 7')).not.toBeInTheDocument()
})
