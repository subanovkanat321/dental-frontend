import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { XrayPage } from './XrayPage'
import { xrayToken } from './xrayToken'

/** Снимок по ссылке /x#<секрет> (V270 бэкенда): только картинка, клиника, дата и «Скачать». Данные вымышленные. */
const TOKEN = 'x'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('секрет — только из фрагмента #<43 знака>', () => {
  expect(xrayToken(`#${TOKEN}`)).toBe(TOKEN)
  expect(xrayToken('#short')).toBeNull()
  expect(xrayToken('')).toBeNull()
})

test('/x#<секрет>: снимок, клиника, дата и «Скачать» — без имени пациента', async () => {
  window.history.replaceState(null, '', `/x#${TOKEN}`)
  server.use(http.get(`*/web/x/${TOKEN}`, () => HttpResponse.json({
    clinic: 'Стоматология «Тест»', takenOn: '2026-11-20', expiresAt: '2026-12-27T06:00:00Z', pdf: false, lang: 'ru',
  } satisfies Schemas['FileLinksPage'])))
  render(<XrayPage />)
  expect(await screen.findByRole('heading', { name: 'Снимок от 20.11.2026' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Снимок от 20.11.2026' })).toHaveAttribute('src', `/web/x/${TOKEN}/image`)
  const download = screen.getByRole('link', { name: '⬇ Скачать' })
  expect(download).toHaveAttribute('href', `/web/x/${TOKEN}/image?download=true&lang=ru`)
  expect(download).toHaveAttribute('download')
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
  expect(screen.getByText(/Ссылка действует до 27\.12\.2026/)).toBeInTheDocument()
})

test('PDF по ссылке — карточка «Открыть PDF» и «Скачать», без картинки', async () => {
  window.history.replaceState(null, '', `/x#${TOKEN}`)
  server.use(http.get(`*/web/x/${TOKEN}`, () => HttpResponse.json({
    clinic: 'Стоматология «Тест»', takenOn: '2026-11-20', expiresAt: '2026-12-27T06:00:00Z', pdf: true, lang: 'ru',
  } satisfies Schemas['FileLinksPage'])))
  render(<XrayPage />)
  expect(await screen.findByRole('heading', { name: 'Документ от 20.11.2026' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Открыть PDF/ })).toHaveAttribute('href', `/web/x/${TOKEN}/image`)
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: '⬇ Скачать' })).toHaveAttribute('href', `/web/x/${TOKEN}/image?download=true&lang=ru`)
  expect(screen.getByText(/файл сохранится на телефон/)).toBeInTheDocument()
})

test('истекла или отозвана — «попросите клинику прислать снова»', async () => {
  window.history.replaceState(null, '', `/x#${TOKEN}`)
  server.use(http.get(`*/web/x/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<XrayPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела — попросите клинику прислать снова')
})

test('не похоже на секрет — сразу «устарела», без запроса', () => {
  window.history.replaceState(null, '', '/x#abc')
  render(<XrayPage />)
  expect(screen.getByRole('alert')).toHaveTextContent('Ссылка устарела')
})

test('кыргызоязычному пациенту — по-кыргызски, имя файла тоже; переключатель меняет язык', async () => {
  window.history.replaceState(null, '', `/x#${TOKEN}`)
  server.use(http.get(`*/web/x/${TOKEN}`, () => HttpResponse.json({
    clinic: 'Стоматология «Тест»', takenOn: '2026-11-20', expiresAt: '2026-12-27T06:00:00Z', pdf: false, lang: 'ky',
  } satisfies Schemas['FileLinksPage'])))
  render(<XrayPage />)
  expect(await screen.findByRole('heading', { name: '20.11.2026 күнкү сүрөт' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '⬇ Жүктөп алуу' })).toHaveAttribute('href', `/web/x/${TOKEN}/image?download=true&lang=ky`)
  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))
  expect(screen.getByRole('heading', { name: 'Снимок от 20.11.2026' })).toBeInTheDocument()
  // Выбор — в адресе (переживёт перезагрузку), секрет во фрагменте цел
  expect(window.location.search).toBe('?lang=ru')
  expect(window.location.hash).toBe(`#${TOKEN}`)
})

test('общая ссылка «Отправить все»: все снимки подряд, у каждого «Скачать», сверху «Скачать все» — без имени', async () => {
  window.history.replaceState(null, '', `/x#${TOKEN}`)
  server.use(http.get(`*/web/x/${TOKEN}`, () => HttpResponse.json({
    clinic: 'Стоматология «Тест»', takenOn: '2026-11-20', expiresAt: '2026-12-27T06:00:00Z', pdf: false, lang: 'ru',
    files: [{ n: 1, takenOn: '2026-11-20', pdf: false }, { n: 2, takenOn: '2026-11-15', pdf: true }],
  } satisfies Schemas['FileLinksPage'])))
  render(<XrayPage />)
  expect(await screen.findByRole('heading', { name: 'Снимки от врача' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Снимок 1 от 20.11.2026' })).toHaveAttribute('src', `/web/x/${TOKEN}/files/1`)
  expect(screen.getByRole('heading', { name: 'Документ 2 от 15.11.2026' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Открыть PDF/ })).toHaveAttribute('href', `/web/x/${TOKEN}/files/2`)
  expect(screen.getByRole('link', { name: 'Скачать: Документ 2 от 15.11.2026' }))
    .toHaveAttribute('href', `/web/x/${TOKEN}/files/2?download=true&lang=ru`)
  expect(screen.getByRole('link', { name: '⬇ Скачать все одним архивом' })).toHaveAttribute('href', `/web/x/${TOKEN}/zip?lang=ru`)
  expect(screen.getByText(/Ссылка действует до 27\.12\.2026/)).toBeInTheDocument()
})
