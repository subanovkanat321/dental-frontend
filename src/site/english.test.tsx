import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import { EmbedBooking } from './EmbedBooking'
import { Home } from './Home'
import { homeLangOf, initialSiteLang, type ClinicPage, type DirectoryClinic, type WebBookingInfo } from './web'

/** English на публичных страницах (?lang=en, кнопка «English»/«Eng»). Клиники и врачи — вымышленные. */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  document.documentElement.lang = ''
})

const CLINIC: ClinicPage = {
  name: 'Улыбка', city: 'Бишкек', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], whatsapp: '996700999888',
  telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
  doctors: [{ fullName: 'Айгерим Садыкова', specialty: 'Терапевт', experienceYears: 7 }], services: [{ name: 'Чистка', durationMinutes: 60, priceSom: 2000 }],
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], start: '09:00', end: '18:00' }, settingUp: false,
}

const DIRECTORY: DirectoryClinic[] = [
  { name: 'Улыбка', address: 'Шевченко 6', city: 'Бишкек', pageUrl: '/c/abc123', doctors: [{ fullName: 'Айгерим Садыкова' }], services: [] },
  { name: 'Дента', address: 'Ахунбаева 1', city: 'Ош', pageUrl: '/c/def456', doctors: [{ fullName: 'Бакыт Маматов' }], services: [] },
] as DirectoryClinic[]

test('язык страницы: ?lang= → сохранённый выбор → язык браузера (кыргызский; English по браузеру сам не включается)', () => {
  expect(initialSiteLang('?lang=en', ['ru-RU'])).toBe('en')
  expect(initialSiteLang('?lang=de', ['ru-RU'])).toBe('ru')
  expect(initialSiteLang('', ['en-US'])).toBe('ru')
  expect(initialSiteLang('', ['ky-KG', 'en'])).toBe('ky')
  expect(initialSiteLang('', ['de-DE'])).toBe('ru')
  localStorage.setItem('clinic.lang', 'en')
  expect(initialSiteLang('', ['ru-RU'])).toBe('en')
  expect(initialSiteLang('?lang=ky', ['ru-RU'])).toBe('ky')
})

test('сайт клиники: «English» переводит страницу, ставит <html lang> и запоминает выбор; тексты клиники и сообщение в WhatsApp — как есть', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json(CLINIC)))
  const user = userEvent.setup()
  const { unmount } = render(<ClinicSite />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Улыбка' })).toBeInTheDocument()
  const switcher = screen.getByRole('group', { name: 'Тил / Язык / Language' })
  await user.click(within(switcher).getByRole('button', { name: 'English' }))

  expect(screen.getByText('Dental clinic · Bishkek')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Dentists' })).toBeInTheDocument()
  expect(screen.getAllByText(/from 2[\s,]?000 som/)[0]).toBeInTheDocument()
  expect(screen.getAllByText('7 years of experience')[0]).toBeInTheDocument()
  expect(screen.getAllByText(/Mon–Fri/)[0]).toBeInTheDocument()
  // Имя врача и название клиники не переводим; сообщение в WhatsApp читает администратор — по-русски
  expect(screen.getAllByText('Айгерим Садыкова')[0]).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Message on WhatsApp' }).getAttribute('href')).toContain(encodeURIComponent('Здравствуйте'))
  expect(document.documentElement.lang).toBe('en')
  expect(localStorage.getItem('clinic.lang')).toBe('en')

  // Выбор остаётся: страница, открытая заново, — сразу на English
  unmount()
  render(<ClinicSite />)
  expect(await screen.findByText('Dental clinic · Bishkek')).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Тил / Язык / Language' })).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
})

test('главная: кнопка «Eng» в шапке — английский текст для пациентов и сохранённый выбор', async () => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json(DIRECTORY)), http.get('*/web/stats', () => HttpResponse.json({})))
  const user = userEvent.setup()
  render(<Home />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Запишитесь к стоматологу без звонков' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'English' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Book a dentist without calling' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'How to book' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'English' })).toHaveTextContent('Eng')
  await waitFor(() => expect(document.title).toBe('Tish — book a dentist online in Bishkek'))
  expect(localStorage.getItem('clinic.lang')).toBe('en')
})

test('каталог /clinics по ?lang=en: заголовок, поиск, города латиницей; «Рус» возвращает русский', async () => {
  window.history.replaceState(null, '', '/clinics?lang=en')
  server.use(http.get('*/web/clinics', () => HttpResponse.json(DIRECTORY)))
  const user = userEvent.setup()
  render(<Directory />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Book a dentist' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Find a clinic' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /Osh/ })[0]).toBeInTheDocument()
  expect(document.documentElement.lang).toBe('en')
  await user.click(screen.getByRole('button', { name: 'Русский' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Запись к стоматологу' })).toBeInTheDocument()
  expect(localStorage.getItem('clinic.lang')).toBe('ru')
})

test('запись на сайте на English: шаги, даты по-английски и цена в som', async () => {
  window.history.replaceState(null, '', '/c/abc123/embed?lang=en')
  const info: WebBookingInfo = {
    clinicName: 'Улыбка', legalName: 'ИП Садыкова', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], available: true, daysAhead: 30,
    doctors: [{ id: 1, fullName: 'Айгерим Садыкова' }], services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60, priceSom: 2500 }],
  }
  server.use(
    http.get('*/web/booking', () => HttpResponse.json(info)),
    http.get('*/web/booking/slots', ({ request }) => {
      const date = new URL(request.url).searchParams.get('date')!
      return HttpResponse.json({ workingDay: true, starts: [`${date}T04:00:00Z`], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])
    }),
    http.get('*/web/booking/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
  )
  render(<EmbedBooking />)
  // Причины визита и подписи — по-английски; название услуги — из прайса клиники, как есть
  expect(await screen.findByText('What brings you in?')).toBeInTheDocument()
  expect(screen.getByText(/Step 1 of/)).toBeInTheDocument()
  expect(screen.getByText('Чистка · from 2,500 som')).toBeInTheDocument()
  // Выбрали причину — календарь по-английски (даты по Бишкеку)
  await userEvent.setup().click(screen.getByRole('button', { name: /Consultation \/ check-up/ }))
  expect(await screen.findByText('Choose a date')).toBeInTheDocument()
  expect(screen.getByText(/^Nearest available: [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+$/)).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Тил / Язык / Language' })).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
})

test('главная: Instagram Tish — значком в шапке', async () => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json(DIRECTORY)), http.get('*/web/stats', () => HttpResponse.json({})))
  render(<Home />)
  const banner = await screen.findByRole('banner')
  const insta = within(banner).getByRole('link', { name: 'Tish в Instagram @tish.app.kg' })
  expect(insta).toHaveAttribute('href', 'https://www.instagram.com/tish.app.kg/')
  expect(insta).toHaveAttribute('target', '_blank')
})

test('главная на языке по адресу: /ky и /en (их находит поисковик), адрес важнее ?lang= и сохранённого выбора', () => {
  expect(initialSiteLang('', ['ru-RU'], '/en')).toBe('en')
  expect(initialSiteLang('', ['ru-RU'], '/KY/')).toBe('ky')
  localStorage.setItem('clinic.lang', 'ky')
  expect(initialSiteLang('?lang=ru', ['ru-RU'], '/en')).toBe('en')
  expect(initialSiteLang('', ['ru-RU'], '/')).toBe('ky')
  expect(homeLangOf('/en/x')).toBeNull()
  expect(homeLangOf('/clinics')).toBeNull()
})

test('главная: смена языка меняет адрес («/», «/ky», «/en»); на английской — без русских ссылок на цены', async () => {
  const TOPIC = { slug: 'udalenie-zuba', title: 'Удаление зуба', genitive: 'удаление зуба', url: '/prices/udalenie-zuba', count: 3, minSom: 1000,
    words: [], spread: { count: 3, minSom: 1000, medianSom: 1500, maxSom: 2000, cheapestName: 'Тест', cheapestUrl: '/c/test' }, cities: [] } as unknown as Schemas['PricePagesTopic']
  const asked: string[] = []
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(DIRECTORY)), http.get('*/web/stats', () => HttpResponse.json({})),
    http.get('*/web/prices', ({ request }) => {
      asked.push(new URL(request.url).search)
      return HttpResponse.json([{ ...TOPIC, title: new URL(request.url).searchParams.get('lang') === 'ky' ? 'Тиш жулдуруу' : 'Удаление зуба' }])
    }),
  )
  window.history.replaceState(null, '', '/en')
  const user = userEvent.setup()
  render(<Home />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Book a dentist without calling' })).toBeInTheDocument()
  await waitFor(() => expect(asked.length).toBeGreaterThan(0))
  expect(screen.queryByRole('link', { name: 'Удаление зуба' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(window.location.pathname).toBe('/ky')
  const ky = await screen.findByRole('link', { name: 'Тиш жулдуруу' })
  expect(ky).toHaveAttribute('href', '/prices/udalenie-zuba?lang=ky')

  await user.click(screen.getByRole('button', { name: 'Русский' }))
  expect(window.location.pathname).toBe('/')
  expect(await screen.findByRole('link', { name: 'Удаление зуба' })).toHaveAttribute('href', '/prices/udalenie-zuba')
})
