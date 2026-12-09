import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { NoBookingBox, NoBookingNote } from './NoBooking'
import { noBookingText } from './noBooking'

type Patient = Schemas['PatientView']

const patient: Patient = { id: 5, fullName: 'Вымышленный Пациент', telegram: false }

test('подпись «Не записывать»: причина и уточнение; «Другое» — уточнением', () => {
  expect(noBookingText(patient)).toBeNull()
  expect(noBookingText({ noBooking: { reason: 'NO_PAY', note: 'долг с весны' } })).toBe('⛔ Не записывать: не платит — долг с весны')
  expect(noBookingText({ noBooking: { reason: 'RUDE' } })).toBe('⛔ Не записывать: грубил')
  expect(noBookingText({ noBooking: { reason: 'OTHER', note: 'просил не записывать' } })).toBe('⛔ Не записывать: просил не записывать')
})

test('при записи — предупреждение, что решает сотрудник', () => {
  render(<NoBookingNote patient={{ noBooking: { reason: 'RUDE' } }} booking />)
  expect(screen.getByRole('note')).toHaveTextContent('⛔ Не записывать: грубил')
  expect(screen.getByRole('note')).toHaveTextContent('Записать можно — решаете вы')
})

test('«Не записывать…»: руководитель ставит причину; врачу без прав блока нет', async () => {
  const sent: unknown[] = []
  server.use(http.put('*/api/patients/5/no-booking', async ({ request }) => {
    sent.push(await request.json())
    return HttpResponse.json({ ...patient, noBooking: { reason: 'NO_PAY' } } satisfies Patient)
  }))
  const user = userEvent.setup()
  const client = new QueryClient()
  const { rerender } = render(<QueryClientProvider client={client}><NoBookingBox patient={patient} me={{ ...me, admin: true }} /></QueryClientProvider>)
  await user.click(screen.getByRole('button', { name: 'Не записывать…' }))
  const form = screen.getByRole('form', { name: 'Не записывать' })
  await choose(within(form).getByRole('combobox', { name: 'Причина' }), 'не платит')
  await user.type(within(form).getByLabelText('Уточнение — можно не писать'), 'долг')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await screen.findByRole('button', { name: 'Не записывать…' })
  expect(sent).toEqual([{ reason: 'NO_PAY', note: 'долг' }])

  rerender(<QueryClientProvider client={client}><NoBookingBox patient={patient} me={{ ...me, admin: false, reception: false }} /></QueryClientProvider>)
  expect(screen.queryByRole('region', { name: 'Не записывать' })).not.toBeInTheDocument()
})
