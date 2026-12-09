import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { MedicalExtractButton } from './MedicalExtract'

/** «🖨 Выписка» из медкарты: период → лист с аллергией, диагнозами, приёмами, услугами с зубами и назначениями. Пациент вымышленный. */

const extract: Schemas['MedicalExtractsExtract'] = {
  from: '2025-12-09', to: '2026-12-09', patientName: 'Асель Вымышленная', birthDate: '1990-05-04', doctorName: 'Врач Выписок',
  alerts: ['⚠️ Аллергия: лидокаин'],
  diagnoses: [{ on: '2026-11-30', code: 'K02.1', title: 'Кариес дентина', tooth: 36 }, { on: '2026-11-30', text: 'глубокий' }],
  visits: [{
    appointmentId: 5, startAt: '2026-11-30T05:00:00Z', doctorName: 'Врач Выписок', note: 'Лечение: пломба',
    services: [{ name: 'Пломба', teeth: [36], qty: 1 }], prescriptions: [{ drug: 'Тестомицин', dose: '500 мг', how: 'после еды', days: 5 }],
  }],
  createdAt: '2026-12-09T06:00:00Z',
}

test('«🖨 Выписка»: период по умолчанию — год, «Распечатать» — лист с разделами и подписью врача', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/patients/7/medical-extract', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json(extract)
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['me'], me)
  render(<QueryClientProvider client={client}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  // Без нажатия — ни запроса, ни записи в журнал
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(within(screen.getByRole('form', { name: 'Выписка из медкарты' })).getByRole('button', { name: '🖨 Распечатать' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: Выписка из медкарты' })
  expect(asked).toEqual([{ from: addDays(todayIn(), -365), to: todayIn() }])
  expect(sheet).toHaveTextContent('Асель Вымышленная')
  expect(sheet).toHaveTextContent('04.05.1990')
  expect(sheet).toHaveTextContent('⚠️ Аллергия: лидокаин')
  expect(sheet).toHaveTextContent('30.11.2026 — K02.1 Кариес дентина, зуб 36')
  expect(sheet).toHaveTextContent('30.11.2026 — глубокий')
  expect(sheet).toHaveTextContent('Пломба (зуб 36)')
  expect(sheet).toHaveTextContent('Тестомицин 500 мг — после еды · 5 дн.')
  expect(sheet).toHaveTextContent('Врач: Врач Выписок')
})

test('нет прав (регистратура) — текст сервера под кнопкой', async () => {
  server.use(http.post('*/api/patients/7/medical-extract', () => HttpResponse.json(
    { status: 403, title: 'Forbidden', detail: 'Карту зубов видят врачи, у которых был приём с этим пациентом, и руководитель' }, { status: 403 })))
  const client = new QueryClient()
  render(<QueryClientProvider client={client}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Карту зубов видят врачи')
})

test('период чипом: «3 года» — без календаря', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/patients/5/medical-extract', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json(extract)
  }))
  render(<QueryClientProvider client={new QueryClient()}><MedicalExtractButton patientId={5} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: '3 года' }))
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  expect(asked).toEqual([{ from: addDays(todayIn(), -365 * 3), to: todayIn() }])
})
