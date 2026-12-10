import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Me = Schemas['BookingViewsMe']

/** Вымышленные пациенты: два именинника, 12 с планом, 3 вопроса, одна заявка, 149 пациентов, 42 % в боте. */
function busy(who: Me) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 149, debt: 3, advance: 0 } satisfies Schemas['PatientListControllerCounts'])),
    http.get('*/api/patients/bot-coverage', () => HttpResponse.json({ inBot: 63, total: 149, percent: 42 } satisfies Schemas['BotCoverageControllerCoverage'])),
    http.get('*/api/birthdays/today', () => HttpResponse.json({ date: todayIn(), items: [
      { patient: { id: 5, fullName: 'Тест Именинница', phone: '996555000005', telegram: false }, age: 30, giftUsed: false },
      { patient: { id: 6, fullName: 'Тест Именинник', phone: '996555000006', telegram: true }, age: 41, giftUsed: false },
    ] } satisfies Schemas['BirthdaysToday'])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 3 } satisfies Schemas['QuestionControllerNewCount'])),
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 1 } satisfies Schemas['AppointmentControllerRequestCount'])),
    http.get('*/api/comebacks/plans', () => HttpResponse.json({ patients: [], total: 12, totalSom: 0, allPatients: 12, allSom: 300000, days: 30,
      doctors: [], sent: 0 } satisfies Schemas['ComebacksPlanBoard'])),
  )
}

beforeEach(() => {
  window.location.hash = '/patients/all'
  localStorage.clear()
})
afterEach(() => {
  window.location.hash = ''
})

test('сводка и карточки дел: только с числами, нажатие — в подраздел', async () => {
  busy(me)
  renderApp()
  const summary = await screen.findByRole('group', { name: 'Ваши пациенты' })
  await waitFor(() => expect(summary).toHaveTextContent(/пациентов\s*149/))
  await waitFor(() => expect(summary).toHaveTextContent(/в боте\s*42 %/))
  const cards = await screen.findByRole('list', { name: 'Что сделать сегодня' })
  await waitFor(() => expect(within(cards).getByRole('button', { name: /^2 — дни рождения сегодня\. Поздравить/ })).toBeInTheDocument())
  await waitFor(() => expect(within(cards).getByRole('button', { name: /^12 — с планом, не записались\. Позвать/ })).toBeInTheDocument())
  expect(within(cards).getByRole('button', { name: /^3 — вопросы ждут ответа/ })).toBeInTheDocument()
  expect(within(cards).getByRole('button', { name: /^1 — заявки ждут подтверждения/ })).toBeInTheDocument()
  // Нулей нет: ни листа ожидания, ни задач, ни оценок
  expect(within(cards).queryByRole('button', { name: /листа ожидания|задачи|оценку/ })).not.toBeInTheDocument()
  await userEvent.click(within(cards).getByRole('button', { name: /Поздравить/ }))
  await waitFor(() => expect(window.location.hash).toBe('#/patients/birthdays'))
  expect(await screen.findByRole('region', { name: 'Дни рождения сегодня' })).toBeInTheDocument()
})

test('дел нет — только сводка, без пустого ряда; при поиске верха нет', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 20, debt: 0, advance: 0 } satisfies Schemas['PatientListControllerCounts'])),
  )
  renderApp()
  const summary = await screen.findByRole('group', { name: 'Ваши пациенты' })
  await waitFor(() => expect(summary).toHaveTextContent(/пациентов\s*20/))
  expect(screen.queryByRole('list', { name: 'Что сделать сегодня' })).not.toBeInTheDocument()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск пациента' }), 'Ас')
  expect(screen.queryByRole('group', { name: 'Ваши пациенты' })).not.toBeInTheDocument()
})

test('ассистент: без «С планом» (суммы планов) и без дней рождения (поздравляет регистратура)', async () => {
  busy({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })
  renderApp()
  const cards = await screen.findByRole('list', { name: 'Что сделать сегодня' })
  await waitFor(() => expect(within(cards).getByRole('button', { name: /вопросы ждут ответа/ })).toBeInTheDocument())
  expect(within(cards).queryByRole('button', { name: /с планом/ })).not.toBeInTheDocument()
  expect(within(cards).queryByRole('button', { name: /дни рождения/ })).not.toBeInTheDocument()
})
