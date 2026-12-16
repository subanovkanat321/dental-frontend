import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { PotentialTile } from './PotentialTile'

/** «Потенциал лечения»: сумма живых планов, без записи, этапы и кого позвать. Пациенты вымышленные. */
const potential: Schemas['PlanStatesPotential'] = {
  all: { count: 4, leftSom: 1_250_000 }, notBooked: { count: 3, leftSom: 900_000 },
  proposed: { count: 2, leftSom: 400_000 }, agreed: { count: 1, leftSom: 500_000 }, inProgress: { count: 1, leftSom: 350_000 },
  call: [
    { patientId: 1, fullName: 'Айгуль Т.', status: 'AGREED', leftSom: 500_000, lastVisit: '2026-10-20T04:00:00Z', doctor: 'Айгерим' },
    { patientId: 2, fullName: 'Бакыт М.', status: 'PROPOSED', leftSom: 250_000 },
  ],
}

const renderTile = (body: Schemas['PlanStatesPotential'], onOpen = vi.fn()) => {
  server.use(http.get('*/api/plans/potential', () => HttpResponse.json(body)))
  render(<QueryClientProvider client={new QueryClient()}><PotentialTile onOpenPatient={onOpen} /></QueryClientProvider>)
  return onOpen
}

test('«Потенциал лечения»: сумма, без записи, этапы; имя открывает пациента', async () => {
  const onOpen = renderTile(potential)
  const tile = await screen.findByRole('region', { name: 'Потенциал лечения' })
  expect(tile).toHaveTextContent(/1\s250\s000 сом осталось сделать в 4 планах/)
  expect(tile).toHaveTextContent(/Из них без записи: 900\s000 сом · 3 пациента/)
  expect(within(tile).getByLabelText('По этапам')).toHaveTextContent(/Предложен: 400\s000 сом \(2\) · Согласован: 500\s000 сом \(1\) · В работе: 350\s000 сом \(1\)/)
  const call = within(tile).getByRole('list', { name: 'Кого позвать первым' })
  expect(call).toHaveTextContent('Согласован · визит')
  expect(call).toHaveTextContent('Предложен · визитов не было')
  await userEvent.click(within(call).getByRole('button', { name: 'Айгуль Т.' }))
  expect(onOpen).toHaveBeenCalledWith(1)
})

test('живых планов нет — плитки нет', async () => {
  renderTile({ ...potential, all: { count: 0, leftSom: 0 }, call: [] })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Потенциал лечения' })).not.toBeInTheDocument()
})
