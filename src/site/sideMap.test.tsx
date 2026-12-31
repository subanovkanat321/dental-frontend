import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

import { SideMap } from './SideMap'

/** Кусок карты не скачался (сервер обновили, пропала связь): страница со списком работает, и с карты есть дорога назад. */
vi.mock('./map/CatalogMap', () => ({ default: () => { throw new Error('карта не скачалась') } }))

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })

const map = { lang: 'ru', tab: 'clinics', clinics: [], others: [], labs: [], places: [], tabs: null, me: null, locating: false, denied: false, onLocate: () => {}, wait: null } as const

test('карта вместо списка не загрузилась — «обновите страницу» и «Списком»', async () => {
  const onList = vi.fn()
  render(<SideMap {...map} clinics={[]} others={[]} labs={[]} places={[]} onList={onList} />)
  expect(await screen.findByRole('status')).toHaveTextContent('Карта не загрузилась — обновите страницу.')
  await userEvent.setup().click(screen.getByRole('button', { name: 'Списком' }))
  expect(onList).toHaveBeenCalledOnce()
})

test('карта рядом со списком — кнопки «Списком» нет: список и так на экране', async () => {
  render(<SideMap {...map} clinics={[]} others={[]} labs={[]} places={[]} beside onList={() => {}} />)
  expect(await screen.findByRole('status')).toHaveTextContent('Карта не загрузилась')
  expect(screen.queryByRole('button', { name: 'Списком' })).not.toBeInTheDocument()
})
