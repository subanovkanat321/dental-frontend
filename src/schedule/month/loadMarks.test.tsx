import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { expect, test } from 'vitest'

import type { Schemas } from '../../api/client'
import { createQueryClient } from '../../api/queryClient'
import { DateInput } from '../../layout/DateInput'
import { appointment } from '../../test/fixtures'
import { server } from '../../test/server'
import { mergeMarks, useLoadMarks } from './loadMarks'

// Мини-календарь «Расписания» по загрузке. Пациенты вымышленные

function Calendar({ onPick }: { onPick: (d: string) => void }) {
  const [month, setMonth] = useState<string | null>(null)
  const marks = useLoadMarks(month, [1])
  return <DateInput iconOnly value="2099-06-01" marks={marks} onMonthView={setMonth} aria-label="Выбрать дату"
    onChange={(e) => onPick(e.target.value)} />
}

/** Приём врача 1 в этот день по Бишкеку, length минут. */
const visit = (id: number, day: string, time: string, minutes: number) => {
  const a = appointment(id, 1, time, `Пациент ${id}`, { version: 1 })
  const start = new Date(`${day}T${time}:00+06:00`)
  return { ...a, startAt: start.toISOString(), endAt: new Date(start.getTime() + minutes * 60000).toISOString() }
}

test('мини-календарь: день залит по занятости рабочего времени, выходной — без заливки; нажали — этот день', async () => {
  server.use(
    http.get('*/api/appointments/range', () => HttpResponse.json([
      // пн 1 июня: 9 ч работы, занято 9 ч — 100 %; вт 2 июня: занято 1 ч из 9 — 11 %; ср 3 июня: 5 ч из 9 — 56 %
      visit(1, '2099-06-01', '09:00', 540), visit(2, '2099-06-02', '10:00', 60), visit(3, '2099-06-03', '09:00', 300),
    ] satisfies Schemas['AppointmentView'][])),
    http.get('*/api/doctors/1/hours', () => HttpResponse.json({
      custom: true, days: (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const).map((weekday) => ({ weekday, start: '09:00:00', end: '18:00:00' })),
    } satisfies Schemas['DoctorHoursView'])),
    http.get('*/api/time-off', () => HttpResponse.json([] satisfies Schemas['TimeOffView'][])),
  )
  const picked: string[] = []
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><Calendar onPick={(d) => picked.push(d)} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Выбрать дату' }))
  const dialog = await screen.findByRole('dialog', { name: 'Выбрать дату' })
  const tuesday = await within(dialog).findByRole('button', { name: /2 июня.*занято 11%, записей 1/ })
  expect(tuesday).toHaveAttribute('data-load', '1')
  expect(within(dialog).getByRole('button', { name: /3 июня.*занято 56%/ })).toHaveAttribute('data-load', '2')
  expect(within(dialog).getByRole('button', { name: /1 июня.*занято 100%/ })).toHaveAttribute('data-load', '4')
  // Суббота — выходной по часам: без заливки и подсказки
  expect(within(dialog).getByRole('button', { name: /^сб, 6 июня/ })).not.toHaveAttribute('data-load')
  expect(within(dialog).getByText('темнее — больше занято')).toBeInTheDocument()
  expect(within(dialog).queryByText('есть свободное время')).toBeNull()

  await userEvent.click(tuesday)
  expect(picked).toEqual(['2099-06-02'])
})

test('загрузка и свободные дни врача — одна отметка на день', () => {
  expect(mergeMarks({ '2099-06-02': { load: 0.5, hint: 'занято 50%' } }, { '2099-06-02': { kind: 'free', hint: 'свободно 4 ч' }, '2099-06-07': { kind: 'off' } }))
    .toEqual({ '2099-06-02': { kind: 'free', load: 0.5, hint: 'занято 50%, свободно 4 ч' }, '2099-06-07': { kind: 'off' } })
  expect(mergeMarks(undefined, { a: { kind: 'off' } })).toEqual({ a: { kind: 'off' } })
})
