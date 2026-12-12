import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { HomeStats } from './HomeStats'

type Stats = Schemas['PublicStatsControllerStats']

test('«Tish в цифрах»: только числа, что прислал сервер; по-кыргызски', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({ clinics: 12, visits: 1200, rating: 4.7, ratings: 230, at: '2026-12-02T06:00:00Z' } satisfies Stats)))
  const first = render(<HomeStats lang="ru" />)
  const list = await screen.findByRole('list', { name: 'Tish в цифрах' })
  expect(list).toHaveTextContent('12 клиник в каталоге')
  // Клиники — одна строка-ссылка в каталог
  expect(screen.getByRole('link', { name: /12 клиник в каталоге/ })).toHaveAttribute('href', '/clinics')
  expect(list).toHaveTextContent(/1\s200\+ приёмов прошло через Tish/)
  expect(list).toHaveTextContent('★ 4,7 по 230+ оценкам после приёма')
  first.unmount()

  server.use(http.get('*/web/stats', () => HttpResponse.json({ clinics: 21, at: '2026-12-02T06:00:00Z' } satisfies Stats)))
  render(<HomeStats lang="ky" />)
  const ky = await screen.findByRole('list', { name: 'Tish сандарда' })
  expect(ky.querySelectorAll('li')).toHaveLength(1)
  expect(ky).toHaveTextContent('21 клиника каталогдо')
})

test('чисел нет (мало) или сервер не ответил — блока нет', async () => {
  server.use(http.get('*/web/stats', () => HttpResponse.json({ at: '2026-12-02T06:00:00Z' } satisfies Stats)))
  const { container } = render(<HomeStats lang="ru" />)
  await new Promise((r) => setTimeout(r, 50))
  expect(container).toBeEmptyDOMElement()
})

test('«клиника / клиники / клиник» по числу', async () => {
  for (const [n, text] of [[1, '1 клиника в каталоге'], [3, '3 клиники в каталоге'], [11, '11 клиник в каталоге'], [22, '22 клиники в каталоге']] as const) {
    server.use(http.get('*/web/stats', () => HttpResponse.json({ clinics: n, at: '2026-12-02T06:00:00Z' } satisfies Stats)))
    const r = render(<HomeStats lang="ru" />)
    expect(await screen.findByRole('link', { name: text })).toBeInTheDocument()
    r.unmount()
  }
})
