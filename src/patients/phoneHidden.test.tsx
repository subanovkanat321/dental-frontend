import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Не показывать врачам телефон пациента» (V509 бэкенда): сервер прислал врачу пациента без номера и с me.phoneHidden —
 * экран говорит «номер скрыт», а не «＋ Добавить номер» и «без телефона», и форма не просит номер. Пациенты вымышленные.
 */
beforeEach(() => { window.location.hash = '/patients' })
afterEach(() => { window.location.hash = '' })

const patient: Schemas['PatientView'] = { id: 21, fullName: 'Азиза Скрытая', telegram: false }
const card = { patient, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] }
const row: Schemas['PatientListControllerPatientRow'] = { id: 21, fullName: 'Азиза Скрытая', telegram: false, tagIds: [] }

function backend(hidden: boolean) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, phoneHidden: hidden ? true : undefined })),
    http.get('*/api/patients/recent', () => HttpResponse.json([row])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/21', () => HttpResponse.json(card)),
  )
}

test('врачу со скрытым номером: в списке «номер скрыт», в карточке — без «＋ Добавить номер»', async () => {
  backend(true)
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByText('номер скрыт')).toBeInTheDocument()
  expect(screen.queryByText('без телефона')).not.toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Азиза Скрытая' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  expect(await within(panel).findAllByText('номер скрыт')).not.toHaveLength(0)
  expect(within(panel).queryByRole('button', { name: '＋ Добавить номер' })).not.toBeInTheDocument()
})

test('форма данных пациента у врача без номера: вместо поля — «номер скрыт», в запросе номер пустой — сервер оставит прежний', async () => {
  backend(true)
  const bodies: Schemas['PatientRequest'][] = []
  server.use(http.put('*/api/patients/21', async ({ request }) => {
    bodies.push(await request.json() as Schemas['PatientRequest'])
    return HttpResponse.json(patient)
  }))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Азиза Скрытая' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  await user.click(await within(panel).findByRole('button', { name: /Изменить данные пациента|Данные пациента|Исправить/i }))
  const form = await within(panel).findByRole('form', { name: 'Данные пациента' })
  expect(within(form).queryByRole('textbox', { name: 'Телефон' })).not.toBeInTheDocument()
  expect(within(form).getByText(/номер скрыт/)).toBeInTheDocument()
  expect(within(form).queryByText('Номера пока нет — впишите, когда узнаете')).not.toBeInTheDocument()
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await screen.findByRole('complementary', { name: 'Карточка пациента' })
  expect(bodies).toEqual([expect.objectContaining({ fullName: 'Азиза Скрытая', phone: '' })])
})

test('руководителю и остальным всё как раньше: без номера — «без телефона», а не «номер скрыт»', async () => {
  backend(false)
  renderApp()
  expect(await screen.findByText('без телефона')).toBeInTheDocument()
  expect(screen.queryByText('номер скрыт')).not.toBeInTheDocument()
})
