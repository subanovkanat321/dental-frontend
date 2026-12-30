import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { labInvite } from '../../lib/labInvite'
import type { LabSiteData } from '../../lib/labSite'
import { plain } from '../../test/lab'
import { server } from '../../test/server'
import { LabSite } from './LabSite'

/** Открытая страница лаборатории /lab/<код>: её видят клиники и поисковики. Лаборатория вымышлена. */
const site: LabSiteData = {
  code: 'dent-art', name: 'Дент-Арт Проба', city: 'Бишкек', address: 'ул. Пробная, 12', hours: 'Пн–Сб, 9:00–18:00', about: 'Пять техников и свой фрезер.', phone: '996700000971', instagram: 'dentart_proba',
  prices: [{ name: 'Коронка циркониевая', priceSom: 9000, days: 5, per: 'UNIT' }, { name: 'Хирургический шаблон', per: 'WORK' }, ...Array.from({ length: 12 }, (_, i) => ({ name: `Работа ${i + 1}`, priceSom: 1000 + i, days: 3, per: 'UNIT' as const }))],
  photos: [{ id: 1, url: '/web/lab-photos/1', caption: 'Цирконий, 11' }, { id: 2, url: '/web/lab-photos/2' }],
}
function open(data: LabSiteData | number, search = '') {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', `/lab/dent-art${search}`)
  server.use(http.get('*/web/labs/:code', () => typeof data === 'number' ? HttpResponse.json({ status: data }, { status: data }) : HttpResponse.json(data)))
  render(<LabSite />)
  return userEvent.setup()
}
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

test('Прайс, фото и контакты; длинный прайс — «Все работы»; сообщение в WhatsApp — о работе, а не о записи', async () => {
  const user = open(site)
  expect(await screen.findByRole('heading', { level: 1, name: 'Дент-Арт Проба' })).toBeInTheDocument()
  // Заголовок вкладки ставит эффект — сразу после отрисовки, а не вместе с ней
  await waitFor(() => expect(document.title).toBe('Зуботехническая лаборатория «Дент-Арт Проба» в Бишкеке — цены и фото работ'))
  const facts = plain(document.querySelector('.cs-facts')!.textContent!)
  expect(facts).toContain('14видов работ')
  expect(facts).toContain('от 1 000 сомсамая низкая цена')
  expect(facts).toContain('от 3 дней')
  const prices = within(screen.getByRole('region', { name: 'Работы и цены' }))
  expect(prices.getAllByRole('listitem')).toHaveLength(12)
  expect(prices.getByText('Хирургический шаблон').closest('li')).toHaveTextContent('по договорённости')
  await user.click(prices.getByRole('button', { name: 'Все работы — 14' }))
  expect(prices.getAllByRole('listitem')).toHaveLength(14)
  const contacts = within(screen.getByRole('region', { name: 'Контакты' }))
  expect(contacts.getByRole('link', { name: '+996 700 000 971' })).toHaveAttribute('href', 'tel:+996700000971')
  expect(contacts.getByRole('link', { name: 'Маршрут' }).getAttribute('href')).toContain(encodeURIComponent('Бишкек, ул. Пробная, 12'))
  for (const link of screen.getAllByRole('link', { name: 'Написать в WhatsApp' })) {
    expect(decodeURIComponent(link.getAttribute('href')!)).toBe('https://wa.me/996700000971?text=Здравствуйте, Дент-Арт Проба! Пишу с вашей страницы в Tish, хочу отдать работу.')
  }
  expect(document.body).not.toHaveTextContent('записаться')
  // Фото — во весь экран, без подписи — «Работа 2»
  await user.click(screen.getByRole('button', { name: 'Работа 2 — открыть' }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
})

test('«Добавить к себе» и «Подключить клинику» запоминают лабораторию', async () => {
  const user = open(site)
  const add = await screen.findByRole('link', { name: 'Добавить к себе' })
  expect(add).toHaveAttribute('href', '/#/lab')
  add.addEventListener('click', (e) => e.preventDefault())
  await user.click(add)
  expect(labInvite()).toEqual({ code: 'dent-art' })
  expect(screen.getByRole('link', { name: 'Подключить клинику' }).getAttribute('href')).toContain('from=lab')
})

test('Фото нет, но цены есть — первый экран показывает только работы с ценой', async () => {
  const price = (name: string, priceSom?: number) => ({ name, days: 3, per: 'UNIT' as const, priceSom })
  open({ code: 'dent-art', name: 'Дент-Арт Проба', phone: '996700000971', photos: [], prices: [price('Винир'), price('Коронка', 4000), price('Вкладка', 2500), price('Каппа', 1500)] })
  await screen.findByRole('heading', { level: 1, name: 'Дент-Арт Проба' })
  expect([...document.querySelectorAll('.cs-hero .cs-svc-name')].map((x) => x.textContent)).toEqual(['Коронка', 'Вкладка', 'Каппа'])
})

test('Мало данных: ни пустых разделов, ни чужих фото; о себе — только известное; по-кыргызски', async () => {
  open({ code: 'dent-art', name: 'Дент-Арт Проба', phone: '996700000971', prices: [{ name: 'Коронка', days: 1, per: 'UNIT' }], photos: [] }, '?lang=ky')
  expect(await screen.findByRole('heading', { level: 1, name: 'Дент-Арт Проба' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Жумуштардын сүрөттөрү' })).toBeNull()
  // Ни фото, ни цен — в первом экране наша модель, а не столбик «по договорённости»; подписи у рисунка нет: это не работа лаборатории
  expect(document.querySelector('.cs-hero .cs-svc-name')).toBeNull()
  expect(document.querySelector('.cs-hero-photo img')).toHaveAttribute('src', '/about/lab-model.webp')
  expect(document.querySelector('.cs-hero-photo img')).toHaveAttribute('alt', '')
  const about = within(screen.getByRole('region', { name: 'Лаборатория жөнүндө' }))
  expect(about.getByText('Тиш-техникалык лаборатория. Клиника иштин абалын каалаган убакта шилтемеден көрөт.')).toBeInTheDocument()
  expect(about.getByRole('heading', { name: 'Жасайбыз' }).nextElementSibling).toHaveTextContent('Коронка')
  expect(screen.queryByRole('link', { name: 'Маршрут' })).toBeNull()
})

test('Прайс по разделам: «Делаем» — разделы, цена «за челюсть» подписана; длинный список сворачивается по порядку разделов', async () => {
  const user = open({ ...site, about: undefined, prices: [
    { name: 'Коронка циркониевая', priceSom: 9000, days: 5, per: 'UNIT', section: 'Коронки' }, { name: 'Wax-up', priceSom: 700, per: 'WORK' }, { name: 'Протез полный', priceSom: 18000, days: 10, per: 'JAW', section: 'Съёмные протезы' },
    ...Array.from({ length: 11 }, (_, i) => ({ name: `Коронка ${i + 1}`, priceSom: 5000 + i, per: 'UNIT' as const, section: 'Коронки' })),
  ] })
  const about = within(await screen.findByRole('region', { name: 'О лаборатории' }))
  expect(about.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Коронки', 'Съёмные протезы'])
  const prices = within(screen.getByRole('region', { name: 'Работы и цены' }))
  expect(prices.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Коронки'])
  await user.click(prices.getByRole('button', { name: 'Все работы — 14' }))
  expect(prices.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Коронки', 'Съёмные протезы', 'Другие работы'])
  expect(plain(prices.getByText('Протез полный').closest('li')!.textContent!)).toBe('Протез полный10 дней18 000 сомза челюсть')
  expect(plain(prices.getByText('Wax-up').closest('li')!.textContent!)).toBe('Wax-up700 сомза работу')
})

test.each([[404, 'Страница закрыта'], [500, 'Не удалось загрузить страницу']])('Ответ %i — «%s»', async (status, text) => {
  open(status)
  expect(await screen.findByText(new RegExp(text))).toBeInTheDocument()
})
