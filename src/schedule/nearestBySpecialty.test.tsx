import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { server } from '../test/server'
import { NearestBySpecialty } from './NearestBySpecialty'

const doctors = [
  { id: 1, fullName: 'Асанова Айгерим', active: true, telegramLinked: true },
  { id: 2, fullName: 'Бекова Нурия', active: true, telegramLinked: true },
  { id: 3, fullName: 'Садыков Эрмек', active: true, telegramLinked: true },
] as Schemas['DoctorView'][]

test('«Ближайшие свободные»: ссылкой, раскрыли — время у врачей; специальность — только её врачи; нажали — врач, день и время', async () => {
  const tomorrow = addDays(todayIn(), 1)
  const asked: (string | null)[] = []
  server.use(http.get('*/api/slots/nearest', ({ request }) => {
    const specialty = new URL(request.url).searchParams.get('specialty')
    asked.push(specialty)
    const all = [
      { doctorId: 2, startAt: slotInstant(tomorrow, 11 * 60 + 30), specialty: 'Хирург' },
      { doctorId: 1, startAt: slotInstant(tomorrow, 15 * 60), specialty: 'Терапевт' },
      { doctorId: 3, startAt: slotInstant(addDays(tomorrow, 2), 10 * 60), specialty: 'Хирург' },
    ]
    return HttpResponse.json({
      specialties: ['Терапевт', 'Хирург'],
      slots: specialty ? all.filter((s) => s.specialty === specialty) : all,
    } satisfies Schemas['SpecialtySlotsView'])
  }))
  const onPick = vi.fn()
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><NearestBySpecialty duration={45} doctors={doctors} onPick={onPick} /></QueryClientProvider>)

  // Пока не раскрыли — сервер не спрашиваем
  expect(asked).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Ближайшие свободные ›' }))
  const box = await screen.findByRole('region', { name: 'Ближайшие свободные' })
  expect(await within(box).findByRole('button', { name: /завтра 11:30.*Бекова Н\..*Хирург/ })).toBeInTheDocument()
  expect(within(box).getAllByRole('button', { name: /Бекова|Асанова|Садыков/ })).toHaveLength(3)

  await user.click(within(box).getByRole('button', { name: 'Хирург' }))
  expect(await within(box).findByRole('button', { name: /Садыков Э\./ })).toBeInTheDocument()
  expect(within(box).queryByRole('button', { name: /Асанова/ })).toBeNull()
  expect(asked).toContain('Хирург')

  await user.click(within(box).getByRole('button', { name: /Бекова Н\./ }))
  expect(onPick).toHaveBeenCalledWith(2, tomorrow, '11:30')
})
