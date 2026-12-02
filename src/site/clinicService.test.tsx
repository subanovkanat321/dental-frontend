import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { doctorsOfGroup } from '../lib/servicePages'
import { ClinicServicePage } from './ClinicService'
import { ClinicSite } from './ClinicSite'
import type { ClinicPage, WebBookingInfo } from './web'

/** Страницы услуг сайта клиники /c/<код>/u/<раздел> (идеи olio.kg, 2026-12-02). Клиника, врачи и отзывы — вымышленные. */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  document.head.querySelectorAll('script[type="application/ld+json"]').forEach((s) => s.remove())
})

type Service = ClinicPage['services'][number]
const svc = (name: string, group: Service['group'], priceSom = 1000): Service => ({ name, durationMinutes: 30, priceSom, group })
const page: ClinicPage = {
  name: 'Улыбка Тест', city: 'Бишкек', address: 'ул. Тестовая 1', phones: ['996555000111'], whatsapp: '996700000999', settingUp: false,
  bookingUrl: '/c/test1#book',
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '18:00' },
  doctors: [
    { fullName: 'Нурлан Хирургов', id: 5, specialty: 'Хирург-имплантолог', groups: ['IMPLANTS', 'SURGERY'], experienceYears: 12 },
    { fullName: 'Айгерим Терапевтова', id: 6, groups: ['THERAPY'] },
    { fullName: 'Бакыт Всеумеев', id: 7 },
  ],
  services: [svc('Имплант Osstem', 'IMPLANTS', 45000), svc('Имплант Straumann', 'IMPLANTS', 70000), svc('Лечение кариеса', 'THERAPY', 3000),
    svc('Брекеты', 'ORTHODONTICS', 60000), svc('Справка', 'OTHER', 200)],
  reviews: [
    { author: 'Марат К.', rating: 5, text: 'Поставили имплант за один визит.', visitedOn: '2026-11-14', doctorName: 'Нурлан Хирургов' },
    { author: 'Ольга П.', rating: 5, text: 'Вылечили кариес.', visitedOn: '2026-11-10', doctorName: 'Айгерим Терапевтова' },
  ],
}

const INFO: WebBookingInfo = {
  clinicName: 'Улыбка Тест', address: 'ул. Тестовая 1', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 5, fullName: 'Нурлан Хирургов' }, { id: 7, fullName: 'Бакыт Всеумеев' }],
  services: [{ id: 1, name: 'Имплант Osstem', durationMinutes: 60, priceSom: 45000, group: 'IMPLANTS' },
    { id: 2, name: 'Имплант Straumann', durationMinutes: 60, priceSom: 70000, group: 'IMPLANTS' },
    { id: 3, name: 'Лечение кариеса', durationMinutes: 30, priceSom: 3000, group: 'THERAPY' },
    { id: 4, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500, group: 'EXAM' }],
}

function serve(data: ClinicPage, path = '/c/test1/u/implantaciya') {
  window.history.replaceState(null, '', path)
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(data)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
    http.get('*/web/booking', () => HttpResponse.json(INFO)),
  )
}

test('врачи раздела: с выбранными услугами — только с этим разделом, без выбора — все', () => {
  expect(doctorsOfGroup(page.doctors, 'IMPLANTS').map((d) => d.fullName)).toEqual(['Нурлан Хирургов', 'Бакыт Всеумеев'])
  expect(doctorsOfGroup(page.doctors, 'THERAPY').map((d) => d.fullName)).toEqual(['Айгерим Терапевтова', 'Бакыт Всеумеев'])
})

test('страница услуги: крошки, заголовок, цены раздела, его врачи и отзывы, запись сразу с разделом, вопросы, ссылки', async () => {
  serve(page)
  render(<ClinicServicePage />)
  expect(await screen.findByRole('heading', { level: 1, name: /Имплантация зубов/ })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Имплантация зубов — Стоматология «Улыбка Тест» в Бишкеке: цены и запись'))
  const crumbs = screen.getByRole('navigation', { name: 'Вы здесь' })
  expect(within(crumbs).getByRole('link', { name: 'Улыбка Тест' })).toHaveAttribute('href', '/c/test1')
  expect(screen.getAllByText('от 45 000 сом').length).toBeGreaterThan(0)

  const prices = screen.getByRole('region', { name: /Цены: имплантация/ })
  expect(within(prices).getAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent)).toEqual(['Имплант Osstem', 'Имплант Straumann'])

  const doctors = screen.getByRole('region', { name: 'Врачи' })
  expect(within(doctors).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Нурлан Хирургов', 'Бакыт Всеумеев'])
  expect(within(doctors).getAllByRole('link', { name: 'Записаться к врачу' })[0]).toHaveAttribute('href', '/c/test1?doctor=5#book')

  // Отзывы — только о врачах этого раздела
  const reviews = screen.getByRole('region', { name: 'Что говорят пациенты' })
  expect(within(reviews).getByText('Поставили имплант за один визит.')).toBeInTheDocument()
  expect(within(reviews).queryByText('Вылечили кариес.')).toBeNull()

  // Запись: шага «Что вас беспокоит?» нет — раскрыт раздел «Имплантация» с его услугами
  expect(await screen.findByRole('button', { name: /Имплант Osstem/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Консультация \/ осмотр/ })).toBeNull()

  expect(screen.getByText('Больно ли ставить имплант?')).toBeInTheDocument()
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? '{}'))
  expect(ld.find((x) => x['@type'] === 'FAQPage').mainEntity[0].name).toBe('Больно ли ставить имплант?')

  const other = screen.getByRole('navigation', { name: 'Другие услуги клиники' })
  expect(within(other).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/c/test1/u/lechenie-zubov', '/c/test1/u/ortodontiya'])
  const useful = screen.getByRole('navigation', { name: 'Полезно знать' })
  expect(within(useful).getByRole('link', { name: /Сколько стоит имплант/ })).toHaveAttribute('href', '/articles/skolko-stoit-implant')
  expect(within(useful).getByRole('link', { name: /УрокИмплант/ }).getAttribute('href')).toMatch(/\/learn\/implant\?c=test1$/)
})

test('раздела у клиники нет — на сайт клиники', async () => {
  const replace = vi.fn()
  const original = window.location
  Object.defineProperty(window, 'location', { configurable: true, value: { ...original, pathname: '/c/test1/u/detskaya-stomatologiya', search: '', replace } })
  try {
    server.use(http.get('*/web/clinic', () => HttpResponse.json(page)), http.get('*/web/prices/clinic/*', () => HttpResponse.json([])))
    render(<ClinicServicePage />)
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/c/test1'))
  } finally {
    Object.defineProperty(window, 'location', { configurable: true, value: original })
  }
})

test('главная клиники: «Подробнее →» в карточке ведёт на страницу услуги, панели «Подробно об услугах» и «Полезно знать»', async () => {
  serve(page, '/c/test1')
  render(<ClinicSite />)
  const cards = await screen.findByRole('region', { name: 'Услуги' })
  expect(within(cards).getAllByRole('link', { name: 'Подробнее →' }).map((a) => a.getAttribute('href')))
    .toEqual(['/c/test1/u/lechenie-zubov', '/c/test1/u/ortodontiya', '/c/test1/u/implantaciya'])
  // «Другое» — без страницы: у неё по-прежнему «Цены →»
  expect(within(cards).getByRole('link', { name: 'Цены →' })).toBeInTheDocument()
  expect(within(cards).getByRole('navigation', { name: 'Подробно об услугах' })).toBeInTheDocument()
  expect(within(cards).getByRole('navigation', { name: 'Полезно знать' })).toBeInTheDocument()
})

test('Instagram клиники: в шапке, контактах, подвале и в «Написать нам»; нет — нигде', async () => {
  serve({ ...page, instagram: 'https://instagram.com/smile.kg', mapUrl: 'https://2gis.kg/bishkek/firm/1' }, '/c/test1')
  const { unmount } = render(<ClinicSite />)
  await screen.findByRole('region', { name: 'Услуги' })
  const links = screen.getAllByRole('link', { name: /Instagram/ })
  expect(links.length).toBeGreaterThanOrEqual(3)
  links.forEach((a) => expect(a).toHaveAttribute('href', 'https://instagram.com/smile.kg'))
  expect(screen.getByRole('link', { name: '2ГИС' })).toHaveAttribute('href', 'https://2gis.kg/bishkek/firm/1')
  await userEvent.setup().click(screen.getByRole('button', { name: /Связаться/ }))
  expect(within(screen.getByRole('dialog')).getByRole('link', { name: /Instagram/ })).toHaveAttribute('href', 'https://instagram.com/smile.kg')
  unmount()
  serve(page, '/c/test1')
  render(<ClinicSite />)
  await screen.findByRole('region', { name: 'Услуги' })
  expect(screen.queryByRole('link', { name: /Instagram/ })).toBeNull()
})

test('«Почему нас рекомендуют»: карточки из данных клиники, «телефон» с отзывами, плашка «Принимаем по субботам»', async () => {
  serve({ ...page, rating: { average: 4.8, count: 23 } }, '/c/test1')
  render(<ClinicSite />)
  const why = await screen.findByRole('region', { name: 'Почему нас рекомендуют' })
  expect(within(why).getByText('3 врача в команде')).toBeInTheDocument()
  expect(within(why).getByText('Опыт — до 12 лет. Выберите своего врача — запись сразу к нему.')).toBeInTheDocument()
  expect(within(why).getByText('Оценка 4,8 из 5')).toBeInTheDocument()
  expect(within(why).getByRole('figure', { name: 'Отзывы' })).toHaveTextContent('Поставили имплант за один визит.')
  expect(within(why).getByRole('note')).toHaveTextContent('Принимаем по субботам. Суббота 9:00–18:00 — удобно прийти без отгула.')
})

test('«Почему нас рекомендуют»: будни до 18:00, один врач, без отзывов — блока нет', async () => {
  serve({ ...page, doctors: [page.doctors[1]!], reviews: [], hours: { days: ['MONDAY', 'TUESDAY'], start: '09:00', end: '18:00' } }, '/c/test1')
  render(<ClinicSite />)
  await screen.findByRole('region', { name: 'Услуги' })
  expect(screen.queryByRole('region', { name: 'Почему нас рекомендуют' })).toBeNull()
})

test('«Записаться» в карточке раздела: запись на весь экран сразу с этим разделом (?group=), «Назад» — снова страница', async () => {
  serve(page, '/c/test1')
  const user = userEvent.setup()
  render(<ClinicSite />)
  const cards = await screen.findByRole('region', { name: 'Услуги' })
  const implants = within(cards).getAllByRole('listitem').find((li) => li.textContent?.includes('Имплантация'))!
  await user.click(within(implants).getByRole('button', { name: 'Записаться' }))
  expect(window.location.search).toBe('?group=IMPLANTS')
  expect(window.location.hash).toBe('#book')
  // Раздел «Имплантация» раскрыт: его услуги — сразу кнопками, без «Что вас беспокоит?»
  expect(await screen.findByRole('button', { name: /Имплант Straumann/ })).toBeInTheDocument()
})

test('страница услуги синей клиники — та же синяя палитра, что у сайта клиники', async () => {
  serve({ ...page, profile: { amenities: [], faq: [], siteColor: 'BLUE' } })
  const { container } = render(<ClinicServicePage />)
  await screen.findByRole('heading', { level: 1, name: /Имплантация зубов/ })
  expect(container.querySelector('main')).toHaveClass('site-color-blue')
})
