import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { MedicalRecord } from './MedicalRecord'

// Кнопки «Протез на имплантах» и «Брекеты» под картой — только если клиника это делает (владелец 2026-12-14). Пациент вымышленный

const price = (id: number, name: string, group?: Schemas['ServiceTypeView']['group'], active = true): Schemas['ServiceTypeView'] =>
  ({ id, name, durationMinutes: 30, active, group })

async function renderWith(services: Schemas['ServiceTypeView'][]) {
  server.use(http.get('*/api/service-types', () => HttpResponse.json(services)))
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}>
    <MedicalRecord patient={{ id: 7, fullName: 'Вымышленная Айпери', birthDate: '1991-02-03', telegram: false }} onBack={() => {}} />
  </QueryClientProvider>)
  await screen.findByText(/Нажмите зуб/)
}

test('в прайсе только терапия — ни протеза на имплантах, ни брекетов', async () => {
  await renderWith([price(1, 'Пломба', 'THERAPY'), price(2, 'Брекеты (архив)', 'ORTHODONTICS', false)])
  // прайс загрузился — кнопок нет и после
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('button', { name: /Протез на имплантах/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Брекеты: дуги/ })).not.toBeInTheDocument()
})

test('имплантация и брекеты в прайсе (по группе или названию) — обе кнопки', async () => {
  await renderWith([price(1, 'Пломба', 'THERAPY'), price(2, 'Имплант Osstem', 'SURGERY'), price(3, 'Консультация ортодонта', 'ORTHODONTICS')])
  expect(await screen.findByRole('button', { name: /Протез на имплантах/ })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /Брекеты: дуги/ })).toBeInTheDocument()
})

test('прайс пуст (новая клиника) — кнопки есть: не знаем, что она делает', async () => {
  await renderWith([])
  expect(await screen.findByRole('button', { name: /Протез на имплантах/ })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /Брекеты: дуги/ })).toBeInTheDocument()
})
