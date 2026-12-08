import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/**
 * Каталог /clinics на телефоне (2026-12-08): заголовок «Наши клиники · N» перед списком, крупное имя клиники в карточке и
 * оглавление ≡ в шапке. Клиники — вымышленные.
 */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const clinic = (name: string, extra: Partial<DirectoryClinic> = {}): DirectoryClinic => ({
  name, pageUrl: `/c/${name.toLowerCase()}`, doctors: [{ fullName: `Врач ${name}` }], ...extra,
})

function backend(list: DirectoryClinic[]) {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json(list)),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
  )
}

test('заголовок «Наши клиники · N» — сколько клиник показано сейчас; имена клиник — заголовки карточек под ним', async () => {
  const services = [{ name: 'Консультация', group: 'EXAM' as const, topics: [] }]
  backend([clinic('Dent', { address: 'ул. Тестовая 1', services }), clinic('Smile', { address: 'ул. Примерная 2', services }), clinic('Ak-Tish', { address: 'ул. Тестовая 3', services })])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  const title = await screen.findByRole('heading', { level: 2, name: 'Наши клиники · 3' })
  const section = title.closest('section')!
  expect(within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Dent', 'Smile', 'Ak-Tish'])
  await user.type(screen.getByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'Тестовая')
  await waitFor(() => expect(title).toHaveTextContent('Наши клиники · 2'))
})

test('заголовок по-кыргызски и по-английски', async () => {
  backend([clinic('Dent'), clinic('Smile')])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { level: 2, name: 'Наши клиники · 2' })
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('heading', { level: 2, name: 'Клиникалар · 2' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'English' }))
  expect(screen.getByRole('heading', { level: 2, name: 'Our clinics · 2' })).toBeInTheDocument()
})

test('≡ «Разделы страницы»: открывается, показывает только разделы, что есть, ведёт к списку и закрывается; Esc и нажатие мимо закрывают', async () => {
  backend([clinic('Dent'), clinic('Smile')])
  window.history.replaceState(null, '', '/clinics')
  const scrolled: string[] = []
  const scrollIntoView = vi.fn(function (this: HTMLElement) { scrolled.push(this.id) })
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = scrollIntoView
  onTestFinished(() => { Element.prototype.scrollIntoView = original })
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { level: 2, name: 'Наши клиники · 2' })
  const menu = screen.getByRole('button', { name: 'Разделы страницы' })
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  const panel = document.getElementById(menu.getAttribute('aria-controls')!)!
  expect(panel).not.toBeVisible()

  await user.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  const nav = screen.getByRole('navigation', { name: 'На этой странице' })
  // «Свободно сегодня» пусто — пункта нет; «Подобрать клинику» — есть (клиник больше одной)
  expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
    'Подобрать клинику', 'Наши клиники', 'Для клиник: О Tish', 'Подключить клинику', 'Вход для врачей',
  ])
  expect(within(nav).getByRole('link', { name: 'Подобрать клинику' })).toHaveFocus()

  await user.click(within(nav).getByRole('link', { name: 'Наши клиники' }))
  expect(scrolled).toEqual(['clinics-title'])
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByRole('heading', { level: 2, name: 'Наши клиники · 2' })).toHaveFocus()

  await user.click(menu)
  await user.keyboard('{Escape}')
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(menu).toHaveFocus()

  await user.click(menu)
  await user.click(screen.getByRole('heading', { level: 1 }))
  expect(menu).toHaveAttribute('aria-expanded', 'false')
})
