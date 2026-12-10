import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me } from '../test/fixtures'
import { server } from '../test/server'

import { greeting, todayLine, todayScope } from './today'
import { WelcomeView } from './Welcome'
import { welcomeWord } from './word'

// Часы по Бишкеку (UTC+6): 03:00Z = 09:00
test('слово приветствия по часам Бишкека, не по часам компьютера', () => {
  expect(welcomeWord(new Date('2026-11-30T03:00:00Z'))).toBe('Доброе утро')
  expect(welcomeWord(new Date('2026-11-30T07:30:00Z'))).toBe('Добрый день')
  expect(welcomeWord(new Date('2026-11-30T12:00:00Z'))).toBe('Добрый вечер')
  expect(welcomeWord(new Date('2026-11-30T19:00:00Z'))).toBe('Доброй ночи')
})

test('приветствие с первым словом имени; без имени — просто «Доброе утро!»', () => {
  expect(greeting('Доброе утро', 'Айгуль Тестова')).toBe('Доброе утро, Айгуль!')
  expect(greeting('Добрый вечер', '  Айгуль  ')).toBe('Добрый вечер, Айгуль!')
  expect(greeting('Доброе утро', '')).toBe('Доброе утро!')
  expect(greeting('Доброе утро', null)).toBe('Доброе утро!')
})

const doctor: Schemas['BookingViewsMe'] = { ...me, admin: false, reception: false, doctorId: 1 }
const reception: Schemas['BookingViewsMe'] = { ...me, admin: false, reception: true, doctorId: undefined }

test('чьи приёмы: врач — свои, регистратура и руководитель — вся клиника, ассистент — ничьи', () => {
  expect(todayScope(doctor)).toEqual({ kind: 'own', doctorIds: [1] })
  expect(todayScope(reception)).toEqual({ kind: 'clinic', doctorIds: [1, 2] })
  expect(todayScope({ ...me, admin: true })).toEqual({ kind: 'clinic', doctorIds: [1, 2] })
  expect(todayScope({ ...doctor, doctorId: undefined, assistantOf: [1] })).toBeNull()
  expect(todayScope({ ...doctor, doctor: false })).toBeNull()
})

test('строка дня: только числа; свободный день врача; нет данных — нет строки', () => {
  expect(todayLine('own', [8])).toBe('Сегодня у вас 8 приёмов')
  expect(todayLine('own', [1])).toBe('Сегодня у вас 1 приём')
  expect(todayLine('own', [3])).toBe('Сегодня у вас 3 приёма')
  expect(todayLine('own', [0])).toBe('Свободный день')
  expect(todayLine('clinic', [5, 7])).toBe('Сегодня в клинике 12 приёмов')
  expect(todayLine('clinic', [0, 0])).toBeNull()
  expect(todayLine('clinic', [5, null])).toBeNull()
  expect(todayLine('own', [])).toBeNull()
})

function renderView(user: Schemas['BookingViewsMe']) {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}><WelcomeView me={user} now={new Date('2026-07-20T03:00:00Z')} /></QueryClientProvider>)
}

const counts = (byDoctor: Record<string, number>) =>
  http.get('*/api/appointments/counts', ({ request }) => {
    const id = new URL(request.url).searchParams.get('doctorId') ?? ''
    return HttpResponse.json([{ date: '2026-07-20', booked: byDoctor[id] ?? 0, requested: 0 }] satisfies Schemas['DayCount'][])
  })

test('заставка врача: имя, клиника подзаголовком и его приёмы на сегодня', async () => {
  server.use(counts({ 1: 8, 2: 4 }))
  renderView(doctor)
  expect(screen.getByRole('heading', { name: 'Доброе утро, Айгерим!' })).toBeInTheDocument()
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
  expect(await screen.findByText('Сегодня у вас 8 приёмов')).toBeInTheDocument()
})

test('заставка регистратуры: всего по клинике', async () => {
  server.use(counts({ 1: 8, 2: 4 }))
  renderView(reception)
  expect(await screen.findByText('Сегодня в клинике 12 приёмов')).toBeInTheDocument()
})

test('без имени — «Доброе утро!»; счёт не пришёл — строки нет, экран не ждёт', async () => {
  server.use(http.get('*/api/appointments/counts', () => HttpResponse.json({ title: 'Ошибка' }, { status: 500 })))
  const { container } = renderView({ ...doctor, fullName: undefined })
  expect(screen.getByRole('heading', { name: 'Доброе утро!' })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(container.querySelector('.welcome-today')).toBeEmptyDOMElement()
})

test('вне сезона — обычный врач, в сезон — Дед Мороз (дата по Бишкеку)', () => {
  server.use(counts({}))
  const client = createQueryClient({ queries: { retry: false } })
  const { container, rerender } = render(<QueryClientProvider client={client}><WelcomeView me={doctor} now={new Date('2027-01-11T00:30:00+06:00')} /></QueryClientProvider>)
  expect(container.querySelector('.welcome-scene.ny')).toBeNull()
  rerender(<QueryClientProvider client={client}><WelcomeView me={doctor} now={new Date('2027-01-10T23:30:00+06:00')} /></QueryClientProvider>)
  expect(container.querySelector('.welcome-scene.ny')).not.toBeNull()
})
