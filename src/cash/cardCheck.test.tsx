import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { CardCheckTile } from './CardCheckTile'

type Report = Schemas['CardChecksReport']

/** «Проверка карт» в «Аналитике»: итоги, причины у каждого приёма, открыть пациента. Пациенты вымышленные. */
const report: Report = {
  visits: 12, noNote: 0, noDiagnosis: 1, noConsent: 2, noService: 1, noTeeth: 1, noOrder: 0, checks: ['SERVICE', 'TEETH', 'DIAGNOSIS', 'CONSENT'], total: 2,
  rows: [
    { appointmentId: 5, startAt: '2026-12-12T04:00:00Z', patientId: 7, patient: 'Айбек Т.', doctorId: 1, doctor: 'Айгерим', gaps: ['SERVICE', 'CONSENT'] },
    { appointmentId: 4, startAt: '2026-12-11T04:00:00Z', patientId: 8, patient: 'Нурай Т.', doctorId: 1, doctor: 'Айгерим', gaps: ['DIAGNOSIS', 'CONSENT'] },
  ],
}

function renderTile(body: Report, onOpen = vi.fn(), seen: URLSearchParams[] = [], client = new QueryClient()) {
  server.use(http.get('*/api/reports/card-check', ({ request }) => {
    seen.push(new URL(request.url).searchParams)
    return HttpResponse.json(body)
  }))
  render(<QueryClientProvider client={client}>
    <CardCheckTile from="2026-12-01" to="2026-12-16" label="за 16 дней" doctorId={3} onOpenPatient={onOpen} />
  </QueryClientProvider>)
  return onOpen
}

test('приёмы без услуги, зубов, диагноза и договора; имя открывает пациента', async () => {
  const seen: URLSearchParams[] = []
  const onOpen = renderTile(report, vi.fn(), seen)
  const tile = await screen.findByRole('region', { name: 'Проверка карт' })
  expect(seen[0]!.get('from')).toBe('2026-12-01')
  expect(seen[0]!.get('doctorId')).toBe('3')
  expect(tile).toHaveTextContent('2 приёма из 12 не дописаны')
  expect(tile).toHaveTextContent('не выбрана услуга — 1 · не отмечены зубы — 1 · нет диагноза — 1 · нет договора — 2')
  const rows = within(within(tile).getByRole('list', { name: 'Приёмы, где не хватает записей' })).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('не выбрана услуга, нет договора')
  expect(rows[1]).toHaveTextContent('нет диагноза, нет договора')
  expect(rows[1]).toHaveTextContent('Айгерим')
  await userEvent.click(within(rows[0]!).getByRole('button', { name: 'Айбек Т.' }))
  expect(onOpen).toHaveBeenCalledWith(7)
  expect(tile).not.toHaveTextContent('разделами')
})

test('без разделов заметки — подсказка, где их включить', async () => {
  renderTile({ ...report, checks: ['SERVICE', 'TEETH'], noDiagnosis: 0, noConsent: 0, total: 1, rows: [{ ...report.rows[0]!, gaps: ['SERVICE'] }] })
  const tile = await screen.findByRole('region', { name: 'Проверка карт' })
  expect(within(tile).getByRole('link', { name: '«Шаблоны приёма»' })).toHaveAttribute('href', '#/settings/visits/visit-templates')
  expect(tile).not.toHaveTextContent('нет договора')
})

test('всё дописано — плитки нет', async () => {
  renderTile({ ...report, total: 0, rows: [] })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Проверка карт' })).not.toBeInTheDocument()
})

test('повторный визит без услуги — «Продолжение» прямо в строке; отметили — список перечитан', async () => {
  let body: unknown
  server.use(http.post('*/api/appointments/5/services/continue', async ({ request }) => {
    body = await request.json()
    return HttpResponse.json({ id: 5 })
  }))
  const seen: URLSearchParams[] = []
  // Рядом в «Аналитике» — календарь приёмов: под ключом 'appointments' лежит не список
  const client = new QueryClient()
  client.setQueryData(['appointments', 'calendar'], { days: [] })
  renderTile({ ...report, rows: [{ ...report.rows[0]!, continuation: { lineId: 9, name: 'Лечение каналов', teeth: [36], startedAt: '2026-12-02T04:00:00Z' } }] }, vi.fn(), seen, client)
  await userEvent.click(await screen.findByRole('button', { name: 'Продолжение: Лечение каналов · 36' }))
  await waitForSlow(() => expect(seen.length).toBeGreaterThan(1))
  expect(body).toEqual({ lineId: 9 })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
