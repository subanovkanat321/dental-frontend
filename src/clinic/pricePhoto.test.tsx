import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

// Сжатие фото — на холсте браузера, в jsdom его нет: отдаём файл как есть
vi.mock('../medical/thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

/**
 * «📷 Загрузить прайс (фото или PDF)»: черновик от ИИ (сервер подменён MSW), правка строки, снятая галочка, «Обновить
 * цену» у совпадения и «Сохранить выбранные». Прайс вымышленный.
 */
const services: Schemas['ServiceTypeView'][] = [
  { id: 7, name: 'Пломба', durationMinutes: 45, priceSom: 2000, group: 'THERAPY', active: true },
  { id: 8, name: 'Консультация', durationMinutes: 30, group: 'EXAM', active: true },
]

const draft: Schemas['PricePhotosDraft'] = {
  files: 1, pages: 1, cut: false,
  rows: [
    { name: 'Удаление зуба простое', priceSom: 1500, group: 'SURGERY' },
    { name: 'Пломба', priceSom: 2500, durationMinutes: 60, group: 'THERAPY', match: { id: 7, name: 'Пломба', priceSom: 2000, durationMinutes: 45, active: true } },
    { name: 'Консультация', priceSom: 500, group: 'EXAM', match: { id: 8, name: 'Консультация', durationMinutes: 30, active: true } },
    { name: 'Отбеливание', priceSom: 9000, durationMinutes: 90, group: 'AESTHETICS' },
  ],
}

beforeEach(() => {
  window.location.hash = '/settings/services'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/service-types', () => HttpResponse.json(services)),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('прайс из фото: черновик, правка, галочки, «Обновить цену» и «Сохранить выбранные»', async () => {
  const user = userEvent.setup()
  let files = 0
  let saved: Schemas['PricePhotoControllerSave'] | null = null
  server.use(
    http.post('*/api/clinic/import/price-photo', async ({ request }) => {
      files = (await request.formData()).getAll('files').length
      return HttpResponse.json(draft)
    }),
    http.post('*/api/clinic/import/price-photo/save', async ({ request }) => {
      saved = await request.json() as Schemas['PricePhotoControllerSave']
      return HttpResponse.json({ added: 1, updated: 2, unchanged: 0, summary: 'x' } satisfies Schemas['PricePhotosSaved'])
    }),
  )
  renderApp()
  await user.click(await waitForSlow(() => screen.findByRole('button', { name: '📷 Загрузить прайс (фото или PDF)' })))
  const panel = await screen.findByRole('complementary', { name: 'Прайс из фото или PDF' })
  await user.upload(within(panel).getByLabelText('Фото или PDF прайса'), [
    new File(['x'], 'прайс-1.jpg', { type: 'image/jpeg' }), new File(['%PDF-1.4'], 'прайс-2.pdf', { type: 'application/pdf' }),
  ])
  const list = await within(panel).findByRole('list', { name: 'Черновик прайса' })
  expect(files).toBe(2)
  expect(within(panel).getByText(/Нашли услуг: 4\. Отмечено: 3\./)).toBeInTheDocument()

  // Совпадение со своей ценой — галочка не стоит сама; без цены — стоит
  const update = within(list).getByRole('checkbox', { name: 'Обновить цену: Пломба' })
  expect(update).not.toBeChecked()
  expect(within(list).getByRole('checkbox', { name: 'Обновить цену: Консультация' })).toBeChecked()
  expect(within(list).getByText(/уже в прайсе, сейчас 2\s000 сом/)).toBeInTheDocument()
  await user.click(update)

  // Правка новой строки и снятая галочка
  const name = within(list).getByRole('textbox', { name: 'Название: Удаление зуба простое' })
  await user.clear(name)
  await user.type(name, 'Удаление зуба')
  await user.clear(within(list).getByRole('spinbutton', { name: 'Цена: Удаление зуба' }))
  await user.type(within(list).getByRole('spinbutton', { name: 'Цена: Удаление зуба' }), '1800')
  await user.click(within(list).getByRole('checkbox', { name: 'Добавить: Отбеливание' }))

  // Неверное время — сохранить нельзя, пока не поправили
  await user.type(within(list).getByRole('spinbutton', { name: 'Время, минут: Удаление зуба' }), '5')
  expect(within(list).getByText('Время — от 15 до 240 минут')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Сохранить выбранные (3)' })).toBeDisabled()
  await user.type(within(list).getByRole('spinbutton', { name: 'Время, минут: Удаление зуба' }), '0')

  await user.click(within(panel).getByRole('button', { name: 'Сохранить выбранные (3)' }))
  expect(await within(panel).findByText(/добавлено услуг — 1, обновлено цен — 2/)).toBeInTheDocument()
  expect(saved!.items).toEqual([
    { name: 'Удаление зуба', priceSom: 1800, durationMinutes: 50, group: 'SURGERY' },
    { name: 'Пломба', priceSom: 2500, durationMinutes: 60, group: 'THERAPY', updateId: 7 },
    { name: 'Консультация', priceSom: 500, group: 'EXAM', updateId: 8 },
  ])
})

test('прайс из фото: без ключа ИИ — понятный текст сервера; больше 5 файлов — не отправляем', async () => {
  const user = userEvent.setup()
  let calls = 0
  server.use(http.post('*/api/clinic/import/price-photo', () => {
    calls++
    return HttpResponse.json({ status: 409, code: 'ai-unavailable', detail: 'ИИ не подключён на сервере — добавьте услуги из справочника' },
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
  }))
  renderApp()
  await user.click(await waitForSlow(() => screen.findByRole('button', { name: '📷 Загрузить прайс (фото или PDF)' })))
  const panel = await screen.findByRole('complementary', { name: 'Прайс из фото или PDF' })
  const input = within(panel).getByLabelText('Фото или PDF прайса')
  await user.upload(input, Array.from({ length: 6 }, (_, i) => new File(['x'], `p${i}.jpg`, { type: 'image/jpeg' })))
  expect(within(panel).getByRole('alert')).toHaveTextContent('Не больше 5 файлов за раз')
  expect(calls).toBe(0)
  await user.upload(input, new File(['x'], 'прайс.jpg', { type: 'image/jpeg' }))
  expect(await within(panel).findByRole('alert')).toHaveTextContent('ИИ не подключён на сервере')
  expect(calls).toBe(1)
})

test('прайс из фото: кнопки нет у врача — прайс меняет руководитель', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })))
  renderApp()
  expect(await waitForSlow(() => screen.findByRole('table', { name: 'Услуги' }))).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '📷 Загрузить прайс (фото или PDF)' })).not.toBeInTheDocument()
})
