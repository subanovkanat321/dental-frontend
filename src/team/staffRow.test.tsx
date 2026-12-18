import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { todayStatus, weekdayOf } from './todayStatus'

beforeEach(() => {
  window.location.hash = '/settings/doctors'
})
afterEach(() => {
  window.location.hash = ''
})

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const
const everyDay = WEEKDAYS.map((weekday) => ({ weekday, start: '09:00:00', end: '18:00:00' }))

test('статус на сегодня: часы, выходной недели, отпуск на даты, «График не задан»', () => {
  // 2026-12-07 — понедельник
  expect(weekdayOf('2026-12-07')).toBe('MONDAY')
  expect(weekdayOf('2026-12-13')).toBe('SUNDAY')
  const date = '2026-12-07'
  expect(todayStatus({ days: everyDay, date })).toEqual({ tone: 'ok', text: 'Сегодня 09:00–18:00' })
  expect(todayStatus({ days: everyDay.filter((d) => d.weekday !== 'MONDAY'), date })).toEqual({ tone: 'off', text: 'Сегодня выходной' })
  expect(todayStatus({ days: everyDay, weeklyOff: { MONDAY: true }, date })).toEqual({ tone: 'off', text: 'Сегодня выходной' })
  expect(todayStatus({ days: [], date })).toEqual({ tone: 'wait', text: 'График не задан' })
  const vacation: Schemas['TimeOffView'] = { id: 1, doctorId: 5, firstDay: '2026-12-01', lastDay: '2026-12-10', title: 'Отпуск', emoji: '🌴' }
  expect(todayStatus({ days: everyDay, timeOff: [vacation], doctorId: 5, date })).toEqual({ tone: 'wait', text: 'Сегодня: Отпуск' })
  // Чужой отпуск и перерыв на часть дня («ушёл в 15:00») день не закрывают
  expect(todayStatus({ days: everyDay, timeOff: [vacation], doctorId: 6, date }).tone).toBe('ok')
  const leftEarly: Schemas['TimeOffView'] = { id: 2, doctorId: 5, firstDay: date, startTime: '15:00:00', endTime: '18:00:00', title: 'Ушёл' }
  expect(todayStatus({ days: everyDay, timeOff: [leftEarly], doctorId: 5, date }).tone).toBe('ok')
  // Ночная смена
  expect(todayStatus({ days: [{ weekday: 'MONDAY', start: '18:00:00', end: '08:00:00' }], date }).text).toBe('Сегодня 18:00–08:00 (ночь)')
})

test('строка «Персонала»: специальность вместо «Врач» (края почищены), статус на сегодня с точкой, пометка «это вы» отдельно', async () => {
  const today = weekdayOf(todayIn())
  const doctors: Schemas['DoctorAdminView'][] = [
    { id: 1, fullName: 'Азамат Тестов', active: true, telegramId: 111, phoneOnly: false },
    { id: 2, fullName: 'Айпери Примерова', active: true, telegramId: 222, phoneOnly: false },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({
      ...me, doctors: [{ id: 1, fullName: 'Азамат Тестов', active: true, telegramLinked: true, specialty: ' Терапевт, ортопед |' },
        { id: 2, fullName: 'Айпери Примерова', active: true, telegramLinked: true }],
    } satisfies Schemas['BookingViewsMe'])),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/doctors/:id/hours', ({ params }) => HttpResponse.json({
      custom: true, days: params.id === '1' ? everyDay : everyDay.filter((d) => d.weekday !== today),
    } satisfies Schemas['DoctorHoursView'])),
    // Отпуск с завтрашнего дня — сегодня ещё работает
    http.get('*/api/time-off', () => HttpResponse.json([
      { id: 9, doctorId: 1, firstDay: addDays(todayIn(), 1), lastDay: addDays(todayIn(), 5), title: 'Отпуск' },
    ] satisfies Schemas['TimeOffView'][])),
  )
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  const azamat = within(table).getByRole('button', { name: 'Азамат Тестов' }).closest('tr')!
  expect(within(azamat).getByText('Терапевт, ортопед')).toBeInTheDocument()
  expect(within(azamat).getByText('это вы')).toHaveClass('staff-note')
  expect(await within(azamat).findByText('Сегодня 09:00–18:00')).toHaveClass('tone-ok')
  const aiperi = within(table).getByRole('button', { name: 'Айпери Примерова' }).closest('tr')!
  // Без специальности — роль, как раньше
  expect(within(aiperi).getByText('Врач')).toBeInTheDocument()
  expect(await within(aiperi).findByText('Сегодня выходной')).toHaveClass('tone-off')
  // Мало людей — поиска нет
  expect(screen.queryByRole('searchbox', { name: 'Поиск сотрудника' })).not.toBeInTheDocument()
})

test('«Поиск сотрудника» от 7 человек: по имени и по номеру; ничего — «Никого не нашли»', async () => {
  const names = ['Азамат Тестов', 'Айпери Примерова', 'Бакыт Пробный', 'Гульнара Образцова', 'Данияр Макетов', 'Элнура Черновая', 'Жыргал Демо']
  const doctors: Schemas['DoctorAdminView'][] = names.map((fullName, i) => ({
    id: i + 1, fullName, active: true, telegramId: 100 + i, phoneOnly: false, phone: `99670000010${i}`,
  }))
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
  )
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  const search = screen.getByRole('searchbox', { name: 'Поиск сотрудника' })
  await user.type(search, 'айп')
  expect(within(table).getAllByRole('row')).toHaveLength(2) // шапка и одна строка
  expect(table).toHaveTextContent('Айпери Примерова')
  await user.clear(search)
  await user.type(search, '700 000 104')
  expect(await screen.findByRole('table', { name: 'Персонал' })).toHaveTextContent('Данияр Макетов')
  expect(screen.getByRole('table', { name: 'Персонал' })).not.toHaveTextContent('Азамат Тестов')
  await user.clear(search)
  await user.type(search, 'нет такого')
  expect(screen.getByText('Никого не нашли')).toBeInTheDocument()
})

test('колонка «Телефон»: врач без номера входа (Telegram) — его «Телефон для пациентов» с подписью; есть оба — двумя строками', async () => {
  const doctors: Schemas['DoctorAdminView'][] = [
    { id: 1, fullName: 'Азамат Тестов', active: true, telegramId: 111, phoneOnly: false, patientPhone: '996703000538' },
    { id: 2, fullName: 'Айпери Примерова', active: true, telegramId: 222, phoneOnly: false, phone: '996503000103', patientPhone: '996555000222' },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
  )
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  const [, first, second] = within(table).getAllByRole('row')
  expect(first).toHaveTextContent('Азамат Тестов')
  expect(first).toHaveTextContent(/703 000 538\s*для пациентов/)
  expect(second).toHaveTextContent('503 000 103')
  expect(second).toHaveTextContent(/555 000 222\s*для пациентов/)
})
