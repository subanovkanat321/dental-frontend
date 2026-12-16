import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { appointment } from '../test/fixtures'
import { server } from '../test/server'
import { HuddleBlock } from './HuddleBlock'

/** «Летучка» в «Сводке дня»: только пациенты с пометками, нажатие открывает приём. Пациенты вымышленные. */
test('«Летучка»: долг, рассрочка, план, первый визит и день рождения; без пометок — не в списке', async () => {
  const date = todayIn()
  const a1 = appointment(1, 1, '09:00', 'Айгуль Т.')
  const a2 = appointment(2, 1, '10:00', 'Бакыт М.')
  const a3 = appointment(3, 1, '11:00', 'Чынара К.')
  const day: Schemas['HuddleDay'] = {
    date, patients: 3, withDebt: 1, debtSom: 2000, withPlan: 1, planLeftSom: 40000,
    visits: [
      { appointmentId: 1, patientId: 1, fullName: 'Айгуль Т.', startAt: a1.startAt, doctorId: 1, doctor: 'Айгерим', debtSom: 2000, planLeftSom: 40000, overdueSom: 10000, firstVisit: false, birthday: true },
      { appointmentId: 2, patientId: 2, fullName: 'Бакыт М.', startAt: a2.startAt, doctorId: 1, doctor: 'Айгерим', debtSom: 0, planLeftSom: 0, overdueSom: 0, firstVisit: true, birthday: false },
      { appointmentId: 3, patientId: 3, fullName: 'Чынара К.', startAt: a3.startAt, doctorId: 1, doctor: 'Айгерим', debtSom: 0, planLeftSom: 0, overdueSom: 0, firstVisit: false, birthday: false },
    ],
  }
  server.use(http.get('*/api/huddle', () => HttpResponse.json(day)))
  const onOpen = vi.fn()
  render(<QueryClientProvider client={new QueryClient()}><HuddleBlock date={date} all={[a1, a2, a3]} onOpen={onOpen} /></QueryClientProvider>)
  const block = await screen.findByRole('region', { name: 'Летучка' })
  expect(block).toHaveTextContent(/долги 2\s000 сом · несделанное по планам 40\s000 сом/)
  const first = within(block).getByRole('button', { name: /Айгуль Т\./ })
  expect(first).toHaveTextContent(/🎂 день рождения · долг 2\s000 сом · просрочка по рассрочке 10\s000 сом · по плану осталось 40\s000 сом/)
  expect(within(block).getByRole('button', { name: /Бакыт М\./ })).toHaveTextContent('первый визит')
  expect(block).not.toHaveTextContent('Чынара')
  await userEvent.click(first)
  expect(onOpen).toHaveBeenCalledWith(a1)
})

test('«Летучка»: ассистенту сервер отвечает 403 — блока нет', async () => {
  server.use(http.get('*/api/huddle', () => HttpResponse.json({ title: 'Нет доступа' }, { status: 403 })))
  render(<QueryClientProvider client={new QueryClient()}><HuddleBlock date={todayIn()} all={[]} onOpen={vi.fn()} /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Летучка' })).not.toBeInTheDocument()
})
