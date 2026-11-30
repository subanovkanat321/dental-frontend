import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * Пациент без номера (V274 бэкенда, «как в тетради»): новый пациент — только имя, номер потом — «＋ Добавить номер»
 * в карточке; пока номера нет, WhatsApp не предлагаем. Пациенты вымышленные.
 */
beforeEach(() => { window.location.hash = '/patients' })
afterEach(() => { window.location.hash = '' })

const card = (p: Schemas['PatientView']) => ({ patient: p, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] })

test('новый пациент без номера: подсказка «можно без него», уходит пустой номер, в карточке — «＋ Добавить номер»', async () => {
  const bodies: Schemas['PatientRequest'][] = []
  const saved: Schemas['PatientView'] = { id: 11, fullName: 'Нурия Тетрадь', telegram: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.post('*/api/patients', async ({ request }) => {
      bodies.push(await request.json() as Schemas['PatientRequest'])
      return HttpResponse.json(saved, { status: 201 })
    }),
    http.get('*/api/appointments/by-patient/11', () => HttpResponse.json(card(saved))),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: '＋ Новый пациент' }))
  const form = screen.getByRole('form', { name: 'Новый пациент' })
  expect(within(form).getByText('Номера нет под рукой — можно без него: добавите потом')).toBeInTheDocument()
  await user.type(within(form).getByRole('textbox', { name: 'Имя пациента' }), 'Нурия Тетрадь')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  expect(bodies).toEqual([expect.objectContaining({ fullName: 'Нурия Тетрадь', phone: '', allowDuplicate: false })])
  // Номер — потом: ссылка открывает ту же форму данных пациента; «без бота — WhatsApp» не пишем
  expect(panel).toHaveTextContent('без бота')
  expect(panel).not.toHaveTextContent('без бота — WhatsApp')
  await user.click(await within(panel).findByRole('button', { name: '＋ Добавить номер' }))
  const edit = await within(panel).findByRole('form', { name: 'Данные пациента' })
  expect(within(edit).getByText('Номера пока нет — впишите, когда узнаете')).toBeInTheDocument()
})

test('тот же человек по имени — «Пациент с таким именем уже есть» без висящей запятой, «Это другой человек»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.post('*/api/patients', () => HttpResponse.json({ status: 409, code: 'duplicate-patient', detail: 'Пациент с таким именем уже есть',
      patient: { id: 5, fullName: 'Нурия Тетрадь', telegram: false } }, { status: 409 })),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: '＋ Новый пациент' }))
  const form = screen.getByRole('form', { name: 'Новый пациент' })
  await user.type(within(form).getByRole('textbox', { name: 'Имя пациента' }), 'Нурия Тетрадь')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent(/^Пациент с таким именем уже есть: Нурия ТетрадьОткрыть его/)
  expect(within(form).getByRole('button', { name: 'Это другой человек — создать' })).toBeInTheDocument()
})
