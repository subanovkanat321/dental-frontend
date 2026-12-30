import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { readDeepLink } from '../lib/deepLink'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type View = Schemas['HolidayGreetingView']

const ready: View = { available: true, patients: 2, text: '🎄 С наступающим Новым годом!\n\n— Тест Клиника', textKy: '🎄 Келе жаткан Жаңы жылыңыз менен!', total: 0, sent: 0, failed: 0, running: false }

function backend(view: View = ready) {
  const sent: number[] = []
  let now = view
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: true })),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patient-groups/greeting', () => HttpResponse.json(now)),
    http.post('*/api/patient-groups/greeting', () => {
      sent.push(1)
      now = { ...ready, sentAt: '2026-12-31T06:00:00Z', total: 2, sent: 2 }
      return HttpResponse.json(now)
    }),
  )
  return sent
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-31T05:00:00Z'))
  localStorage.clear()
  window.location.hash = ''
})

test('над расписанием — плашка; «Поздравить» показывает готовый текст, «Отправить» — один раз, дальше итог', async () => {
  const sent = backend()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Поздравить пациентов' })
  expect(within(card).queryByText(/Тест Клиника/)).not.toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: 'Поздравить' }))
  expect(within(card).getByText(/Тест Клиника/)).toBeInTheDocument()
  expect(sent).toHaveLength(0)
  await userEvent.click(within(card).getByRole('button', { name: 'Отправить 2 пациентам' }))
  expect(await screen.findByText('Пациентов поздравили')).toBeInTheDocument()
  expect(screen.getByText('дошло 2 из 2')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Отправить/ })).not.toBeInTheDocument()
  expect(sent).toHaveLength(1)
})

test('«Не показывать» прячет плашку над расписанием; напоминание бота ведёт в «Дни рождения» — текст сразу открыт', async () => {
  backend()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Поздравить пациентов' })
  await userEvent.click(within(card).getByRole('button', { name: 'Поздравить' }))
  await userEvent.click(within(card).getByRole('button', { name: 'Не показывать' }))
  expect(screen.queryByRole('region', { name: 'Поздравить пациентов' })).not.toBeInTheDocument()
  expect(readDeepLink('?screen=greeting')).toMatchObject({ page: 'patients', tab: 'birthdays' })
  window.location.hash = '#/patients/birthdays'
  expect(await screen.findByRole('button', { name: 'Отправить 2 пациентам' })).toBeInTheDocument()
})

test('сервер не предлагает (нет права, не праздник) — плашки нет', async () => {
  let asked = 0
  backend()
  server.use(http.get('*/api/patient-groups/greeting', () => {
    asked++
    return HttpResponse.json({ ...ready, available: false })
  }))
  renderApp()
  await waitFor(() => expect(asked).toBeGreaterThan(0))
  expect(screen.queryByRole('region', { name: 'Поздравить пациентов' })).not.toBeInTheDocument()
})
