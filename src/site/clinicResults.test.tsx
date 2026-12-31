import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { ClinicResults } from './ClinicResults'

type Results = Schemas['PublicResultsControllerResults']

test('«Результаты клиник в Tish»: обезличенные суммы и клиники, что сами разрешили; без выручки клиники', async () => {
  server.use(http.get('*/web/results', () => HttpResponse.json({
    clinics: 5, returnedPatients: 140, returnedRevenueSom: 512000, noShowReductionPoints: 9, selfBookedPercent: 38, days: 90,
    shown: [{ name: 'Клиника «Улыбка-Тест»', city: 'Бишкек', returnedPatients: 31, selfBookedPercent: 40 }], at: '2026-12-05T06:00:00Z',
  } satisfies Results)))
  render(<ClinicResults />)
  const section = await screen.findByRole('region', { name: 'Результаты клиник в Tish' })
  expect(section).toHaveTextContent('За последние 90 дней, клиник: 5')
  const numbers = within(section).getAllByRole('list')[0]
  expect(numbers).toHaveTextContent('140пациентов вернули через «Позвать снова»')
  expect(numbers).toHaveTextContent(/~512\s000сом принесли вернувшиеся пациенты/)
  expect(numbers).toHaveTextContent('−9п.п. меньше неявок')
  expect(numbers).toHaveTextContent('38%записей пациенты сделали сами')
  expect(section).toHaveTextContent('Клиника «Улыбка-Тест»Бишкеквернули 31 пац. · 40% записей — сами')
})

test.each([
  ['данных мало — сервер прячет числа', () => HttpResponse.json({ days: 90, shown: [], at: '2026-12-05T06:00:00Z' } satisfies Results)],
  ['сервер не ответил', () => new HttpResponse(null, { status: 500 })],
])('%s — раздела нет, пустого места тоже', async (_, answer) => {
  let asked = 0
  server.use(http.get('*/web/results', () => { asked++; return answer() }))
  const { container } = render(<ClinicResults />)
  await waitFor(() => expect(asked).toBe(1))
  await Promise.resolve()
  expect(container).toBeEmptyDOMElement()
})
