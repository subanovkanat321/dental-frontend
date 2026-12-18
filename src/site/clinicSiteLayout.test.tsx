import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import { DoctorSite } from './DoctorSite'
import type { ClinicPage } from './web'

/**
 * Сайт клиники на всю ширину (2026-12-04): плотный прайс (строка — запись с разделом, «по консультации» / «бесплатно»),
 * сегодняшний день в часах, «Все отзывы», галерея и новая клиника без пустых разделов. Данные вымышленные.
 */
afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

type Service = ClinicPage['services'][number]
const svc = (name: string, group: Service['group'], priceSom: number | null = 1000): Service => ({ name, durationMinutes: 45, priceSom: priceSom ?? undefined, group })
const many: Service[] = [
  svc('Первичная консультация', 'EXAM', 0), svc('Чистка зубов', 'HYGIENE', 2500), svc('Фторирование', 'HYGIENE'), svc('Лечение кариеса', 'THERAPY', 3000),
  svc('Пломба', 'THERAPY'), svc('Лечение каналов', 'THERAPY', 6000), svc('Удаление зуба', 'SURGERY', 1500), svc('Синус-лифтинг', 'SURGERY', null),
  svc('Коронка', 'PROSTHETICS', 15000), svc('Брекеты', 'ORTHODONTICS', 60000), svc('Имплант', 'IMPLANTS', 45000), svc('Снимок', 'XRAY', 400), svc('Элайнеры', 'ORTHODONTICS', null),
]
const review = (author: string, rating: number) => ({ author, rating, text: `Отзыв ${author}`, visitedOn: '2026-11-20' })
const rich: ClinicPage = {
  name: 'Улыбка Тест', city: 'Бишкек', address: 'ул. Вымышленная 1', phones: ['996555000111'], whatsapp: '996700000999', settingUp: false,
  telegramUrl: 'https://t.me/tish_bot?start=c_test1', bookingUrl: '/c/test1#book', rating: { average: 4.7, count: 30 }, visitsDone: 900,
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], start: '09:00', end: '18:00' },
  doctors: [{ fullName: 'Айгерим Тестова', id: 5 }, { fullName: 'Бакыт Тестов', id: 6 }], services: many,
  photos: [{ id: 1, url: '/p/1.jpg', caption: 'Ресепшен' }, { id: 2, url: '/p/2.jpg' }, { id: 3, url: '/p/3.jpg' }],
  reviews: [review('Анна В.', 5), review('Марат К.', 5), review('Елена П.', 4), review('Олег М.', 3), review('Айсулуу Т.', 5)],
}
const sparse: ClinicPage = {
  name: 'Новая Тест', city: 'Бишкек', address: 'ул. Примерная 5', phones: ['996555000333'], settingUp: false,
  telegramUrl: 'https://t.me/tish_bot?start=c_test2', bookingUrl: '/c/test1#book',
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], start: '10:00', end: '18:00' },
  doctors: [{ fullName: 'Айгерим Тестова', id: 5 }],
  services: [svc('Консультация', 'EXAM', 0), svc('Лечение кариеса', 'THERAPY', 2500), svc('Удаление зуба', 'SURGERY', null)],
}

function serve(data: ClinicPage) {
  window.history.replaceState(null, '', '/c/test1')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(data)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
  )
}

const rows = (prices: HTMLElement) => within(prices).getAllByRole('listitem').filter((li) => li.closest('.site-services'))

test('прайс: строка — длительность чипом и цена справа; 0 — «бесплатно», без цены — «по консультации»; «Показать все» с числом', async () => {
  serve(rich)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const prices = await screen.findByRole('region', { name: 'Цены на услуги' })
  expect(rows(prices)).toHaveLength(8)
  const consult = within(prices).getByRole('button', { name: /Первичная консультация/ })
  expect(consult).toHaveTextContent('45 мин')
  expect(consult.querySelector('.cs-price')).toHaveTextContent('бесплатно')
  await user.click(within(prices).getByRole('button', { name: 'Показать все 13 услуг' }))
  expect(rows(prices)).toHaveLength(13)
  const sinus = within(prices).getByRole('button', { name: /Синус-лифтинг/ })
  expect(sinus.querySelector('.cs-price')).toHaveTextContent('по консультации')
  expect(within(prices).getByRole('button', { name: /Коронка/ }).querySelector('.cs-price')).toHaveTextContent('от 15 000 сом')
  // Разделы прайса — вкладками-чипами, у каждого число услуг
  expect(within(within(prices).getByRole('group', { name: 'Разделы прайса' })).getByRole('button', { name: /Терапия/ })).toHaveTextContent('3')
})

test('нажатие на услугу в прайсе — запись сразу с её разделом (?group=…#book)', async () => {
  serve(rich)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const prices = await screen.findByRole('region', { name: 'Цены на услуги' })
  await user.click(within(prices).getByRole('button', { name: /Лечение кариеса/ }))
  expect(window.location.search).toBe('?group=THERAPY')
  expect(window.location.hash).toBe('#book')
})

test('часы: строка с сегодняшним днём подсвечена и подписана «сегодня», рядом «Сейчас открыто до …»', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-06T06:00:00Z')) // воскресенье, 12:00 в Бишкеке — выходной
  serve(rich)
  render(<ClinicSite />)
  const contacts = await screen.findByRole('region', { name: 'Нас легко найти' })
  const today = contacts.querySelector('[aria-current="date"]')
  expect(today).toHaveTextContent('Сб, Вс: выходнойсегодня')
  expect(contacts.querySelectorAll('.cs-hours-line.today')).toHaveLength(1)
  expect(contacts).toHaveTextContent('Закрыто · откроемся завтра в 9:00')
})

test('часы в будний день: подсвечена строка «Пн–Пт», открыто до конца дня', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T06:00:00Z')) // пятница, 12:00 в Бишкеке
  serve(rich)
  render(<ClinicSite />)
  const contacts = await screen.findByRole('region', { name: 'Нас легко найти' })
  expect(contacts.querySelector('[aria-current="date"]')).toHaveTextContent('Пн–Пт: 09:00–18:00')
  expect(contacts).toHaveTextContent('Сейчас открыто до 18:00')
})

test('галерея: фото по нажатию — во весь экран, стрелка листает, Esc закрывает', async () => {
  serve(rich)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const gallery = await screen.findByRole('region', { name: 'Какая она — наша клиника' })
  const imgs = within(gallery).getAllByRole('img')
  expect(imgs.every((img) => img.getAttribute('loading') === 'lazy')).toBe(true)
  await user.click(within(gallery).getAllByRole('button', { name: /открыть/ })[0]!)
  const box = screen.getByRole('dialog')
  expect(box).toHaveTextContent('Ресепшен · 1 / 3')
  await user.click(within(box).getByRole('button', { name: 'Следующее' }))
  expect(box).toHaveTextContent('2 / 3')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('отзывы: «Все отзывы · 5» разворачивает ленту в сетку', async () => {
  serve(rich)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const reviews = await screen.findByRole('region', { name: 'Отзывы пациентов' })
  const more = within(reviews).getByRole('button', { name: 'Все отзывы · 5' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  await user.click(more)
  expect(reviews.querySelector('.cs-review-track')).toHaveClass('all')
  expect(within(reviews).getByRole('button', { name: 'Свернуть отзывы' })).toHaveAttribute('aria-expanded', 'true')
})

test('цифры: только настоящие данные — без оценки и приёмов плиток с ними нет', async () => {
  serve({ ...rich, rating: undefined, visitsDone: undefined, reviews: [] })
  render(<ClinicSite />)
  const stats = await screen.findByRole('list', { name: 'Клиника в цифрах' })
  expect(stats).not.toHaveTextContent('оценка')
  expect(stats).not.toHaveTextContent('приёмов')
  expect(stats).toHaveTextContent('врача')
})

test('новая клиника (1 врач, 3 услуги, без фото и отзывов): без пустых разделов, чипов и поиска; галерея — фото-примеры', async () => {
  serve(sparse)
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Новая Тест' })
  const nav = screen.getByRole('navigation', { name: 'Разделы страницы' })
  expect(within(nav).queryByRole('link', { name: 'Отзывы' })).toBeNull()
  expect(within(nav).queryByRole('link', { name: 'Вопросы' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Отзывы пациентов' })).toBeNull()
  const prices = screen.getByRole('region', { name: 'Цены на услуги' })
  expect(rows(prices)).toHaveLength(3)
  expect(within(prices).queryByRole('group', { name: 'Разделы прайса' })).toBeNull()
  expect(within(prices).queryByRole('searchbox')).toBeNull()
  expect(within(prices).queryByRole('button', { name: /Показать все/ })).toBeNull()
  expect(within(prices).getByRole('button', { name: /Удаление зуба/ })).toHaveTextContent('по консультации')
  // Без оценки плитки «оценка» нет; врач и часы — настоящие
  const stats = screen.getByRole('list', { name: 'Клиника в цифрах' })
  expect(stats).not.toHaveTextContent('оценка')
  expect(screen.getByRole('region', { name: 'Какой бывает хорошая стоматология' })).toBeInTheDocument()
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test('пока страница клиники или врача грузится — та же раскладка, что у готовой: шапка не прыгает из узкой колонки к краям (CLS)', async () => {
  window.history.replaceState(null, '', '/c/test1')
  server.use(http.get('*/web/clinic', () => new Promise<Response>(() => {})), http.get('*/web/doctor', () => new Promise<Response>(() => {})))
  const { unmount } = render(<ClinicSite />)
  const loading = await screen.findByText('Загрузка…')
  expect(loading.closest('main')).toHaveClass('site-page', 'clinic-site')
  expect(screen.getByRole('link', { name: /Клиники Tish/ }).closest('.cs-header .cs-wrap')).not.toBeNull()
  unmount()
  window.history.replaceState(null, '', '/c/test1/d/7')
  render(<DoctorSite />)
  const doctorLoading = await screen.findByText('Загрузка…')
  expect(doctorLoading.closest('main')).toHaveClass('site-page', 'clinic-site', 'doctor-site')
  expect(screen.getByRole('link', { name: /Назад/ }).closest('.cs-header .cs-wrap')).not.toBeNull()
})
