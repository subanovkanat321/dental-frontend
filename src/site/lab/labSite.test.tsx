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
  prices: [{ name: 'Коронка циркониевая', priceSom: 9000, days: 5 }, { name: 'Хирургический шаблон' }, ...Array.from({ length: 12 }, (_, i) => ({ name: `Работа ${i + 1}`, priceSom: 1000 + i, days: 3 }))],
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
  expect(facts).toContain('от 1 000 сомза единицу работы')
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

test('Мало данных: ни пустых разделов, ни чужих фото; о себе — только известное; по-кыргызски', async () => {
  open({ code: 'dent-art', name: 'Дент-Арт Проба', phone: '996700000971', prices: [{ name: 'Коронка', days: 1 }], photos: [] }, '?lang=ky')
  expect(await screen.findByRole('heading', { level: 1, name: 'Дент-Арт Проба' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Жумуштардын сүрөттөрү' })).toBeNull()
  // Фото нет — в первом экране начало прайса
  expect(document.querySelector('.cs-hero .cs-svc-name')).toHaveTextContent('Коронка')
  expect(document.querySelector('.cs-hero img')).toBeNull()
  expect(screen.getByText('Тиш-техникалык лаборатория. Жасайбыз: коронка. Клиника иштин абалын каалаган убакта шилтемеден көрөт.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Маршрут' })).toBeNull()
})

test.each([[404, 'Страница закрыта'], [500, 'Не удалось загрузить страницу']])('Ответ %i — «%s»', async (status, text) => {
  open(status)
  expect(await screen.findByText(new RegExp(text))).toBeInTheDocument()
})
