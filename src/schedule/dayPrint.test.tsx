import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «🖨 Распечатать день» (2026-12-07): лист поверх расписания — время, врач, кресло, пациент, услуга, телефон; только приёмы
 * врачей на экране, без отменённых; адрес страницы не меняется (данных пациентов в URL нет). Пациенты вымышленные.
 */
beforeEach(() => {
  localStorage.setItem('crm.schedule.view.v2', 'all')
  vi.stubGlobal('print', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function backend() {
  const day: Schemas['AppointmentView'][] = [
    appointment(11, 2, '11:00', 'Асель Вымышленная', { serviceName: 'Чистка', chairId: 7, patient: { id: 11, fullName: 'Асель Вымышленная', phone: '996700111222', telegram: false } }),
    appointment(10, 1, '09:00', 'Бакыт Тестов', { serviceName: 'Лечение кариеса' }),
    appointment(12, 1, '12:00', 'Отменённый Тестов', { status: 'CANCELLED' }),
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => {
      const doctorId = Number(new URL(request.url).searchParams.get('doctorId'))
      return HttpResponse.json(day.filter((a) => a.doctorId === doctorId))
    }),
    http.get('*/api/chairs', () => HttpResponse.json([{ id: 7, name: 'Кресло 2' }] as Schemas['ChairOverview'][])),
  )
}

test('«Распечатать день» — таблица приёмов дня по времени, без отменённых; адрес не меняется', async () => {
  backend()
  renderApp()
  const before = window.location.href
  await screen.findByRole('button', { name: /Бакыт Тестов/ })
  await userEvent.click(screen.getByRole('button', { name: 'Распечатать день' }))

  const sheet = await screen.findByRole('dialog', { name: /^Печать: Расписание: / })
  const table = within(sheet).getByRole('table')
  const header = within(table).getAllByRole('columnheader').map((c) => c.textContent)
  expect(header).toEqual(['Время', 'Врач', 'Кресло', 'Пациент', 'Услуга', 'Телефон'])
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent('09:00–09:30')
  expect(rows[0]).toHaveTextContent('Бакыт Тестов')
  expect(rows[0]).toHaveTextContent('Лечение кариеса')
  expect(await within(rows[1]!).findByText('Кресло 2')).toBeInTheDocument()
  expect(rows[1]).toHaveTextContent('Асель Вымышленная')
  expect(rows[1]).toHaveTextContent('+996 700 111 222')
  expect(sheet).not.toHaveTextContent('Отменённый Тестов')
  expect(window.location.href).toBe(before)
  expect(window.location.href).not.toContain('Бакыт')

  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: /^Печать: / })).toBeNull()
})

test('в листе — только врач на экране: выбран один врач — чужих приёмов нет', async () => {
  localStorage.setItem('crm.schedule.view.v2', '1')
  backend()
  renderApp()
  await screen.findByRole('button', { name: /Бакыт Тестов/ })
  await userEvent.click(screen.getByRole('button', { name: 'Распечатать день' }))
  const sheet = await screen.findByRole('dialog', { name: /^Печать: Расписание: / })
  expect(sheet).toHaveTextContent('Бакыт Тестов')
  expect(sheet).not.toHaveTextContent('Асель Вымышленная')
  expect(sheet).toHaveTextContent(todayIn().slice(0, 4))
})
