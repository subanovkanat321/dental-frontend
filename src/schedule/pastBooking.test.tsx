import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { addDays, earliestTime, startInPast, todayIn } from '../lib/time'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { TimePicker } from './TimePicker'

/**
 * Запись в прошлое (ошибка, 2026-11-30): сотрудник не записывает и не переносит на время раньше «сейчас минус 15 минут» —
 * как сервер (422 у startAt). Прошедшие начала не предлагаем, прошедший день — «День уже прошёл».
 */
const at = (date: string, time: string) => new Date(`${date}T${time}:00+06:00`).toISOString()

afterEach(() => { vi.useRealTimers() })

test('earliestTime и startInPast: сегодня — «сейчас − 15 минут» вниз до 5 минут, вчера — ничего, завтра — без ограничения', () => {
  const now = new Date(at('2026-11-30', '12:07'))
  expect(earliestTime('2026-11-30', now)).toBe('11:50')
  expect(earliestTime('2026-11-29', now)).toBe('24:00')
  expect(earliestTime('2026-12-01', now)).toBeUndefined()
  expect(earliestTime('2026-11-30', new Date(at('2026-11-30', '00:05')))).toBe('00:00')
  expect(startInPast(at('2026-11-30', '11:30'), now)).toBe(true)
  expect(startInPast(at('2026-11-30', '11:55'), now)).toBe(false)
  expect(startInPast(at('2026-12-01', '09:00'), now)).toBe(false)
})

function renderPicker(date: string, notBefore = earliestTime(date)) {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}>
    <TimePicker date={date} doctorId={1} duration={30} value="" onChange={() => {}} notBefore={notBefore} />
  </QueryClientProvider>)
}

test('сегодня в 12:00: свободные 10:00 и 11:00 уже прошли — их нет, 13:00 есть', async () => {
  const today = todayIn()
  fixNow(at(today, '12:00'))
  server.use(http.get('*/api/slots', () => HttpResponse.json({
    workingDay: true, starts: ['10:00', '11:00', '13:00'].map((t) => at(today, t)),
  } satisfies Partial<Schemas['SlotsView']>)))
  renderPicker(today)
  expect(await screen.findByRole('button', { name: '13:00' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '10:00' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '11:00' })).not.toBeInTheDocument()
})

test('прошедший день: «День уже прошёл», ни сетки, ни «Другого времени»', async () => {
  const today = todayIn()
  server.use(http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, starts: [at(addDays(today, -1), '10:00')] })))
  renderPicker(addDays(today, -1))
  expect(await screen.findByText('День уже прошёл — выберите сегодня или позже')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Другое время' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '10:00' })).not.toBeInTheDocument()
})
