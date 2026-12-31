import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { Home } from './Home'
import { Labs } from './Labs'
import { LABS } from './labsTexts'

/**
 * /labs — страница для зуботехнических лабораторий (2026-12-28, владелец: «напиши про лабораторию тоже или сделай отдельную
 * страницу и сделай ссылку от главной и назад тоже»).
 */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  document.documentElement.lang = 'ru'
})

test('/labs: что умеет кабинет, регистрация и вход лаборатории, дорога назад — на главную и к клиникам', async () => {
  render(<Labs />)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(LABS.ru.title.join('').replace(/\s+/g, ' '))
  // Разделы — заказы, этапы, техники, клиники, деньги, своя страница
  for (const part of LABS.ru.parts) {
    const region = within(screen.getByRole('region', { name: part.title.replace(/ — /g, '\u00a0— ') }))
    expect(region.getAllByRole('listitem').length).toBeGreaterThanOrEqual(part.points.length)
  }
  // Кабинет бесплатный — регистрация сама, без заявки: в шапке, вверху, в «Как начать», внизу (липкая — на телефоне)
  const joins = screen.getAllByRole('link', { name: LABS.ru.signup })
  expect(joins.length).toBeGreaterThanOrEqual(4)
  for (const a of joins) expect(a).toHaveAttribute('href', '/l?new=1')
  for (const a of screen.getAllByRole('link', { name: new RegExp(`^${LABS.ru.loginLong}$`) })) expect(a).toHaveAttribute('href', '/l')
  // Назад — на главную и на страницу клиник: из шапки и из подвала
  for (const a of screen.getAllByRole('link', { name: new RegExp(LABS.ru.toHome) })) expect(a).toHaveAttribute('href', '/')
  expect(screen.getAllByRole('link', { name: new RegExp(LABS.ru.toHome) }).length).toBeGreaterThanOrEqual(2)
  expect(screen.getByRole('link', { name: LABS.ru.forClinics })).toHaveAttribute('href', '/about')
  await waitFor(() => expect(document.title).toBe(LABS.ru.docTitle))
})

test('/labs по-кыргызски: заголовок вкладки, разделы и кнопки — без русских слов из русской версии', async () => {
  const user = userEvent.setup()
  render(<Labs />)
  await user.click(screen.getByRole('button', { name: /Кыргызча/ }))
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(LABS.ky.title.join('').replace(/\s+/g, ' '))
  expect(document.documentElement.lang).toBe('ky')
  await waitFor(() => expect(document.title).toBe(LABS.ky.docTitle))
  for (const a of screen.getAllByRole('link', { name: LABS.ky.signup })) expect(a).toHaveAttribute('href', '/l?new=1')
  for (const part of LABS.ru.parts) expect(screen.queryByText(part.text)).not.toBeInTheDocument()
})

test('снимки страницы лежат в public/about, у каждого — подпись для тех, кто её слушает', () => {
  const { container } = render(<Labs />)
  const shots = [...container.querySelectorAll('img')].filter((i) => i.getAttribute('src')?.startsWith('/about/'))
  expect(shots.length).toBeGreaterThanOrEqual(12)
  for (const i of shots) {
    expect(existsSync(resolve(import.meta.dirname, '../../public', `.${i.getAttribute('src') ?? ''}`)), i.getAttribute('src') ?? '').toBe(true)
    expect((i.getAttribute('alt') ?? '').length, i.getAttribute('src') ?? '').toBeGreaterThan(20)
  }
})

test('с главной на /labs: полоса сверху, меню «три полоски», карточка «Кабинет лаборатории» и подвал', async () => {
  const user = userEvent.setup()
  render(<Home />)
  expect(await screen.findByRole('link', { name: /Зубной техник.*Tish для лабораторий/ })).toHaveAttribute('href', '/labs')
  await user.click(screen.getByRole('button', { name: /^Меню:/ }))
  expect(within(screen.getByRole('navigation', { name: /^Меню:/ })).getByRole('link', { name: 'Кабинет лаборатории' })).toHaveAttribute('href', '/labs')
  const door = within(screen.getByRole('group', { name: 'Кабинет лаборатории' }))
  expect(door.getByRole('link', { name: 'Регистрация лаборатории' })).toHaveAttribute('href', '/l?new=1')
  expect(door.getByRole('link', { name: 'Вход: Кабинет лаборатории' })).toHaveAttribute('href', '/l')
  expect(door.getByRole('link', { name: /Что умеет кабинет/ })).toHaveAttribute('href', '/labs')
  const footer = within(screen.getByRole('navigation', { name: 'Лабораториям' }))
  expect(footer.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/labs', '/l', '/l?new=1'])
})
