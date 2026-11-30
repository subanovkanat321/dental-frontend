import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Directory } from './Directory'
import type { DirectoryClinic } from './web'

/**
 * Каталог /clinics, этап 3а: акции клиник (V283), «✓ Проверена Tish», рассрочка и «📍 Рядом со мной». Клиники и акции —
 * вымышленные.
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

const cards = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).filter((n) => n !== 'Цены на услуги')

test('акция: бейдж «🎁 Акция», заголовок, условия, срок и промокод — ссылкой с промокодом; фильтр «🎁 Акции» в адресе', async () => {
  backend([
    clinic('Dent'),
    clinic('Smile', { promos: [{ title: 'Первый осмотр бесплатно', terms: 'Для новых пациентов', validUntil: '2026-12-31', code: 'OSMOTR' }] }),
  ])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  expect(screen.getByText('🎁 Акция')).toBeInTheDocument()
  const promo = screen.getByRole('link', { name: /Первый осмотр бесплатно/ })
  expect(promo).toHaveAttribute('href', '/c/smile?promo=OSMOTR')
  expect(promo).toHaveTextContent('Для новых пациентов · до 31.12 · промокод OSMOTR')
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: '🎁 Акции' }))
  expect(cards()).toEqual(['Smile'])
  expect(window.location.search).toContain('promo=1')
})

test('«✓ Проверена Tish»: значок с подсказкой и фильтр «✓ Проверенные»', async () => {
  backend([clinic('Dent'), clinic('Smile', { verified: true })])
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Dent' })
  expect(screen.getByText('✓ Проверена Tish')).toHaveAttribute('title', 'Лицензию клиники проверила команда Tish')
  await user.click(within(screen.getByRole('group', { name: 'Фильтры' })).getByRole('button', { name: '✓ Проверенные' }))
  expect(cards()).toEqual(['Smile'])
  expect(window.location.search).toContain('verified=1')
})
