import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import type { FreeWindow } from './FreeToday'
import type { ClinicPage } from './web'

/** Сайт клиники «богатый» (2026-12-02): услуги свёрнуты, ближайшее время на первом экране, цифры, виджет «Связаться». Данные вымышленные. */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

type Service = ClinicPage['services'][number]
const svc = (name: string, group: Service['group'], priceSom = 1000): Service => ({ name, durationMinutes: 30, priceSom, group })
const services: Service[] = [
  svc('Чистка зубов', 'HYGIENE', 2500), svc('Фторирование', 'HYGIENE'), svc('Лечение кариеса', 'THERAPY', 3000), svc('Пломба', 'THERAPY'),
  svc('Лечение каналов', 'THERAPY', 6000), svc('Удаление зуба', 'SURGERY', 1500), svc('Удаление восьмёрки', 'SURGERY'),
  svc('Коронка', 'PROSTHETICS', 15000), svc('Винир', 'AESTHETICS', 20000), svc('Отбеливание', 'AESTHETICS', 9000),
  svc('Брекеты', 'ORTHODONTICS', 60000), svc('Имплант', 'IMPLANTS', 45000), svc('Первичная консультация', 'EXAM', 500),
  svc('Снимок', 'XRAY', 400),
]
const page: ClinicPage = {
  name: 'Улыбка Тест', city: 'Бишкек', address: 'ул. Тестовая 1', phones: ['996555000111'], whatsapp: '996700000999', settingUp: false,
  telegramUrl: 'https://t.me/tish_bot?start=c_test1', bookingUrl: '/c/test1#book', rating: { average: 4.8, count: 23 }, visitsDone: 1240,
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '18:00' },
  doctors: [{ fullName: 'Айгерим Тестова', id: 5 }, { fullName: 'Бакыт Тестов', id: 6 }], services,
}
const slot: FreeWindow = {
  startAt: new Date(Date.now() + 3 * 3600_000).toISOString(), clinicName: 'Улыбка Тест', doctorName: 'Айгерим Тестова', serviceName: 'Первичная консультация',
  durationMinutes: 30, pageUrl: '/c/test1', bookingUrl: '/c/test1?service=13&doctor=5&at=2026-12-02T09:30:00Z#book', clinicCode: 'test1', doctorId: 5, serviceTypeId: 13,
}

function serve(data: ClinicPage, windows: FreeWindow[] = []) {
  window.history.replaceState(null, '', '/c/test1')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(data)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
    http.get('*/web/free-today', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('code') === 'test1' ? windows : [])),
  )
}

test('услуги: свёрнуты до 8 популярных (консультация первой), «Показать все 14 услуг», чипы разделов и поиск', async () => {
  serve(page)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const prices = await screen.findByRole('region', { name: 'Цены на услуги' })
  const rows = () => within(prices).getAllByRole('listitem').filter((li) => li.closest('.site-services'))
  expect(rows()).toHaveLength(8)
  expect(rows()[0]).toHaveTextContent('Первичная консультация')
  await user.click(within(prices).getByRole('button', { name: 'Показать все 14 услуг' }))
  expect(rows()).toHaveLength(14)
  expect(within(prices).getByRole('heading', { level: 3, name: 'Хирургия' })).toBeInTheDocument()
  await user.click(within(prices).getByRole('button', { name: 'Свернуть' }))
  await user.click(within(within(prices).getByRole('group', { name: 'Разделы прайса' })).getByRole('button', { name: /Терапия/ }))
  expect(rows().map((r) => r.querySelector('strong')?.textContent)).toEqual(['Лечение кариеса', 'Пломба', 'Лечение каналов'])
  await user.type(within(prices).getByRole('searchbox', { name: 'Найти услугу' }), 'удален')
  expect(rows().map((r) => r.querySelector('strong')?.textContent)).toEqual(['Удаление зуба', 'Удаление восьмёрки'])
  await user.clear(within(prices).getByRole('searchbox'))
  await user.type(within(prices).getByRole('searchbox'), 'нет такой')
  expect(within(prices).getByText('Такой услуги в прайсе нет — спросите клинику.')).toBeInTheDocument()
})

test('мало услуг — без чипов, поиска и «Показать все»', async () => {
  serve({ ...page, services: services.slice(0, 3) })
  render(<ClinicSite />)
  const prices = await screen.findByRole('region', { name: 'Цены на услуги' })
  expect(within(prices).queryByRole('searchbox')).toBeNull()
  expect(within(prices).queryByRole('button', { name: /Показать все/ })).toBeNull()
})

test('ближайшее свободное время — на первом экране, ссылка с готовым выбором; нет окон — блока нет', async () => {
  serve(page, [slot])
  const app = render(<ClinicSite />)
  const box = await screen.findByRole('complementary', { name: 'Ближайшее свободное время' })
  expect(box).toHaveTextContent(/Свободно (сегодня|завтра) в \d\d:\d\d/)
  expect(box).toHaveTextContent('у Айгерим Т.')
  expect(within(box).getByRole('link', { name: 'Записаться на это время' })).toHaveAttribute('href', slot.bookingUrl)
  expect(box.closest('.cs-hero')).not.toBeNull()
  app.unmount()

  serve(page, [])
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Улыбка Тест' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('complementary', { name: 'Ближайшее свободное время' })).toBeNull()
})

test('цифры: без наблюдателя и при «меньше движения» — сразу итог', async () => {
  const before = window.matchMedia
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  serve(page)
  render(<ClinicSite />)
  const stats = await screen.findByRole('list', { name: 'Клиника в цифрах' })
  expect(stats).toHaveTextContent('4,8оценка')
  expect(stats).toHaveTextContent('2врача')
  window.matchMedia = before
})

test('«Связаться»: только доступные каналы, WhatsApp с готовым текстом, Esc закрывает и возвращает фокус; нет контактов — виджета нет', async () => {
  serve({ ...page, telegramUrl: undefined })
  const user = userEvent.setup()
  const app = render(<ClinicSite />)
  const toggle = await screen.findByRole('button', { name: 'Связаться: Улыбка Тест' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await user.click(toggle)
  const card = screen.getByRole('dialog', { name: 'Улыбка Тест' })
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(decodeURIComponent(within(card).getByRole('link', { name: 'WhatsApp' }).getAttribute('href')!))
    .toBe('https://wa.me/996700000999?text=Здравствуйте, Улыбка Тест! Хочу записаться на приём')
  expect(within(card).getByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')
  expect(within(card).queryByRole('link', { name: 'Telegram' })).toBeNull()
  expect(within(card).getByRole('button', { name: /Записаться онлайн/ })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(toggle).toHaveFocus())
  // Подвал: адрес, телефон, «Сайт работает на Tish»
  const footer = screen.getByRole('contentinfo')
  expect(footer).toHaveTextContent('ул. Тестовая 1')
  expect(within(footer).getByRole('link', { name: 'Tish' })).toHaveAttribute('href', 'https://tish.kg')
  app.unmount()

  serve({ ...page, phones: [], whatsapp: undefined, telegramUrl: undefined, bookingUrl: undefined })
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Улыбка Тест' })
  expect(screen.queryByRole('button', { name: /Связаться/ })).toBeNull()
})

test('онлайн-запись прямо в первом экране: тот же мастер (причина визита нажатием), без перехода на #book; самозаписи нет — формы нет', async () => {
  serve(page)
  server.use(http.get('*/web/booking', () => HttpResponse.json({
    clinicName: 'Улыбка Тест', available: true, daysAhead: 14, doctors: [{ id: 5, fullName: 'Айгерим Тестова' }],
    services: [{ id: 1, name: 'Первичная консультация', durationMinutes: 30, priceSom: 500, group: 'EXAM' }, { id: 2, name: 'Чистка зубов', durationMinutes: 60, group: 'HYGIENE' }],
  })))
  const app = render(<ClinicSite />)
  const form = await screen.findByRole('region', { name: 'Запись на сайте' })
  expect(form.closest('.cs-hero')).not.toBeNull()
  expect(await within(form).findByRole('button', { name: /Консультация \/ осмотр/ })).toBeInTheDocument()
  // Своей кнопки «Закрыть» у формы в странице нет; адрес не меняется
  expect(within(form).queryByRole('button', { name: /К странице клиники/ })).toBeNull()
  expect(window.location.hash).toBe('')
  app.unmount()

  serve({ ...page, bookingUrl: undefined })
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Улыбка Тест' })
  expect(screen.queryByRole('region', { name: 'Запись на сайте' })).toBeNull()
})

test('первый экран: фото клиники рядом с формой и «команда» врачей (без фото — рисунком); своих фото нет — фото-пример с плашкой', async () => {
  const faces = [
    { fullName: 'Айгерим Тестова', id: 5, photoUrl: '/web/doc/5' }, { fullName: 'Бакыт Тестов', id: 6, photoUrl: '/web/doc/6' }, { fullName: 'Нурия Тестова', id: 7 },
  ]
  const hero = async () => (await screen.findByRole('heading', { level: 1, name: 'Улыбка Тест' })).closest('section')!
  serve({ ...page, doctors: faces, photos: [{ id: 1, url: '/web/clinic-photos/1', caption: 'Холл' }] })
  const { unmount } = render(<ClinicSite />)
  let h = await hero()
  expect(within(h).getByRole('img', { name: 'Холл' })).toHaveAttribute('fetchpriority', 'high')
  expect(h.querySelector('.cs-sample-badge')).toBeNull()
  // Число врачей — всех (3): двое с фото, третья — рисунком; «команда» нажимается — кнопки, а не картинка для диктора
  const team = h.querySelector('.cs-team')!
  expect(team).toHaveTextContent('3 врача')
  expect(team).not.toHaveAttribute('aria-hidden')
  expect(within(team as HTMLElement).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
    'Записаться к Айгерим Тестова', 'Записаться к Бакыт Тестов', 'Записаться к Нурия Тестова', '3 врача · запись к любому онлайн',
  ])
  expect(team.querySelectorAll('img')).toHaveLength(2)
  expect(team.querySelectorAll('svg.doctor-art')).toHaveLength(1)
  unmount()

  serve({ ...page, doctors: faces })
  render(<ClinicSite />)
  h = await hero()
  const cover = within(h).getByRole('img', { name: 'Пример фото стоматологии: Кабинет лечения' })
  expect(cover.getAttribute('src')).toMatch(/samples\/kabinet-1200\.webp$/)
  expect(within(h).getByText('Фото-пример')).toBeInTheDocument()
  expect(h.querySelector('.cs-team')).toHaveTextContent('3 врача')
})

test('«команда» первого экрана нажимается: плашка — к форме записи и фокус на неё, лицо врача — запись сразу к нему', async () => {
  const scrolled: Element[] = []
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this) }
  const freeDays: (string | null)[] = []
  serve(page)
  server.use(
    http.get('*/web/booking', () => HttpResponse.json({
      clinicName: 'Улыбка Тест', available: true, daysAhead: 14,
      doctors: [{ id: 5, fullName: 'Айгерим Тестова' }, { id: 6, fullName: 'Бакыт Тестов' }],
      services: [{ id: 1, name: 'Первичная консультация', durationMinutes: 30, priceSom: 500, group: 'EXAM' }, { id: 2, name: 'Чистка зубов', durationMinutes: 60, group: 'HYGIENE' }],
    })),
    http.get('*/web/booking/free-days', ({ request }) => {
      freeDays.push(new URL(request.url).searchParams.get('doctorId'))
      return HttpResponse.json([])
    }),
    http.get('*/web/booking/short-days', () => HttpResponse.json([])),
  )
  try {
    const user = userEvent.setup()
    render(<ClinicSite />)
    const form = await screen.findByRole('region', { name: 'Запись на сайте' })
    // С нуля — первый шаг «Причина визита»
    expect(await within(form).findByRole('button', { name: /Консультация \/ осмотр/ })).toBeInTheDocument()
    const box = document.getElementById('forma')!

    // Вся плашка: к форме, фокус на неё, шаг тот же (врача выбирают после услуги)
    await user.click(screen.getByRole('button', { name: '2 врача · запись к любому онлайн' }))
    expect(scrolled).toContain(box)
    expect(box).toHaveFocus()
    expect(within(form).getByRole('button', { name: /Консультация \/ осмотр/ })).toBeInTheDocument()

    // Шапка формы «Онлайн-запись» — тоже кнопка: к форме и фокус
    box.blur()
    scrolled.length = 0
    await user.click(within(box).getByRole('button', { name: /Онлайн-запись/ }))
    expect(scrolled).toContain(box)
    expect(box).toHaveFocus()

    // Лицо врача: запись заново и сразу к нему — шага «Причина» нет, после услуги врач уже выбран
    scrolled.length = 0
    await user.click(screen.getByRole('button', { name: 'Записаться к Бакыт Тестов' }))
    expect(scrolled).toContain(box)
    const fresh = screen.getByRole('region', { name: 'Запись на сайте' })
    expect(within(fresh).queryByRole('button', { name: /Консультация \/ осмотр/ })).toBeNull()
    await user.click(await within(fresh).findByRole('button', { name: /Профилактика и гигиена/ }))
    await user.click(await within(fresh).findByRole('button', { name: /Чистка зубов/ }))
    await waitFor(() => expect(freeDays).toContain('6'))
    expect(fresh).toHaveTextContent('Бакыт Тестов')
    expect(window.location.search).toBe('')
  } finally {
    Element.prototype.scrollIntoView = original
  }
})
