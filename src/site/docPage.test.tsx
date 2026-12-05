import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { DocPage } from './DocPage'

/** Квитанция по ссылке /doc#<секрет> (V321 бэкенда): текст документа без имени пациента. Данные вымышленные. */
const TOKEN = 'd'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

test('/doc#<секрет>: текст квитанции как прислал сервер и «Распечатать»', async () => {
  window.history.replaceState(null, '', `/doc#${TOKEN}`)
  server.use(http.get(`*/web/doc/${TOKEN}`, () => HttpResponse.json({
    kind: 'RECEIPT', text: '🧾 Квитанция об оплате\n\nКвитанция № 000012 от 05.12.2026\nОплачено: 3 000 сом\n\n— Стоматология «Тест»',
  } satisfies Schemas['ReceiptsPage'])))
  render(<DocPage />)
  const doc = await screen.findByRole('article', { name: 'Квитанция об оплате' })
  expect(doc).toHaveTextContent('Квитанция № 000012 от 05.12.2026')
  expect(screen.getByRole('button', { name: '🖨 Распечатать' })).toBeInTheDocument()
})

test('заменённая или неизвестная ссылка — «Ссылка устарела»', async () => {
  window.history.replaceState(null, '', `/doc#${TOKEN}`)
  server.use(http.get(`*/web/doc/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<DocPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела')
  window.history.replaceState(null, '', '/doc#short')
})
