import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { DoctorsConversionTile } from './DoctorsConversionTile'

test('«Конверсия по врачам»: строка на врача — пациенты, первичные, повторные, не вернулись, выручка', async () => {
  server.use(http.get('*/api/appointments/conversion', ({ request }) => {
    const doctor = new URL(request.url).searchParams.get('doctorId')
    const first = doctor === '1'
    return HttpResponse.json({
      from: '2026-12-01', to: '2026-12-31', booked: 10, done: 8, cancelled: 1, noShow: 1, waiting: 0, patients: first ? 10 : 6, continued: first ? 7 : 2,
      newPatients: first ? 4 : 3, returningPatients: first ? 6 : 3, money: true, revenueSom: first ? 90000 : 30000, paidVisits: 8, avgCheckSom: 5000, creators: [],
    } satisfies Schemas['OwnerReportsConversionView'])
  }))
  const two: typeof me = { ...me, doctors: [{ id: 1, fullName: 'Айгерим', active: true, telegramLinked: true }, { id: 2, fullName: 'Дастан', active: true, telegramLinked: true }] }
  render(<QueryClientProvider client={new QueryClient()}><DoctorsConversionTile me={two} from="2026-12-01" to="2026-12-31" label="за декабрь" /></QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Конверсия по врачам' })
  const rows = await within(tile).findAllByRole('row')
  expect(rows).toHaveLength(3)
  expect(rows[1]).toHaveTextContent(/Айгерим\s*10\s*4\s*6\s*7\s*3\s*90\s000 сом/)
  expect(rows[2]).toHaveTextContent(/Дастан\s*6\s*3\s*3\s*2\s*4\s*30\s000 сом/)
})
