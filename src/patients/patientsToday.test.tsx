import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'

type Me = Schemas['BookingViewsMe']

/** Вымышленные пациенты: два именинника, 12 с планом, 3 вопроса, одна заявка, 149 пациентов, 42 % в боте. */
function busy(who: Me) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    // Сколько — по тому же врачу, что и список: свой врач (по умолчанию) — 8, вся клиника — 149
    http.get('*/api/patients/recent/counts', ({ request }) => HttpResponse.json({ all: new URL(request.url).searchParams.get('doctorId') ? 8 : 149, debt: 3,
      advance: 0 } satisfies Schemas['PatientListControllerCounts'])),
    http.get('*/api/appointments/month-forecast', () => HttpResponse.json({ month: todayIn().slice(0, 7), today: todayIn(), soFarSom: 0, bookedSom: 0,
      bookedVisits: 0, fillSom: 0, fillDays: 0, avgDaySom: 0, avgCheckSom: 0, sampleDays: 0, workDaysLeft: 10, forecastSom: 0, lastMonthSom: 0,
      lastMonthToDateSom: 0, newPatientsSoFar: 37 } satisfies Schemas['MonthForecastView'])),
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
  // По умолчанию — свои пациенты: число то же, что у списка; процент в боте и «новых» — по всей клинике, их нет
  const own = await screen.findByRole('group', { name: 'Ваши пациенты' })
  await waitFor(() => expect(own).toHaveTextContent(/пациентов\s*8/))
  expect(own).not.toHaveTextContent(/в боте|новых/)
  expect(screen.queryByText(/^Пациентов врача:/)).not.toBeInTheDocument()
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

test('сводка следует фильтру «Чьи пациенты»: вся клиника — с «новых» и «в боте», другой врач — только его число', async () => {
  busy(me)
  renderApp()
  await screen.findByRole('group', { name: 'Ваши пациенты' })
  await choose(screen.getByRole('button', { name: /^Чьи пациенты:/ }), 'Все врачи')
  const clinic = await screen.findByRole('group', { name: 'Пациенты клиники' })
  await waitFor(() => expect(clinic).toHaveTextContent(/пациентов\s*149/))
  await waitFor(() => expect(clinic).toHaveTextContent(/новых за месяц\s*37/))
  await waitFor(() => expect(clinic).toHaveTextContent(/в боте\s*42 %/))
  await choose(screen.getByRole('button', { name: /^Чьи пациенты:/ }), 'Дастан Т.')
  const other = await screen.findByRole('group', { name: 'Пациенты врача: Дастан Т.' })
  await waitFor(() => expect(other).toHaveTextContent(/пациентов\s*8/))
  expect(other).not.toHaveTextContent(/в боте|новых/)
})

test('выбран врач — «с планом» и «попросить оценку» по нему; нажатие открывает подраздел с этим врачом', async () => {
  busy(me)
  const ask = (appointmentId: number, doctorId: number) => ({ appointmentId, doctorId, startAt: `${todayIn()}T05:00:00Z`,
    patient: { id: appointmentId, fullName: `Тест Пациент ${appointmentId}`, phone: `99655500${appointmentId}`, telegram: false } })
  server.use(
    // С планом: у врача 2 — 3 пациента, по клинике — 12; оценку можно попросить у двух пациентов врача 1 и одного врача 2
    http.get('*/api/comebacks/plans', ({ request }) => {
      const doctor = new URL(request.url).searchParams.get('doctorId')
      const n = doctor === '2' ? 3 : 12
      return HttpResponse.json({ patients: [], total: n, totalSom: 0, allPatients: n, allSom: 0, days: 30, doctors: [], sent: 0 } satisfies Schemas['ComebacksPlanBoard'])
    }),
    http.get('*/api/appointments/review-asks', () => HttpResponse.json([ask(901, 1), ask(902, 1), ask(903, 2)] as Schemas['ReviewLinksCandidate'][])),
  )
  renderApp()
  await screen.findByRole('group', { name: 'Ваши пациенты' })
  await choose(screen.getByRole('button', { name: /^Чьи пациенты:/ }), 'Дастан Т.')
  await screen.findByRole('group', { name: 'Пациенты врача: Дастан Т.' })
  const cards = await screen.findByRole('list', { name: 'Что сделать сегодня' })
  await waitFor(() => expect(within(cards).getByRole('button', { name: /^3 — с планом, не записались/ })).toBeInTheDocument())
  await waitFor(() => expect(within(cards).getByRole('button', { name: /^1 — можно попросить оценку/ })).toBeInTheDocument())
  await userEvent.click(within(cards).getByRole('button', { name: /Позвать/ }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/patients\/comeback/))
  await waitFor(() => expect(screen.getByRole('button', { name: /^Врач: Дастан/ })).toBeInTheDocument())
})
