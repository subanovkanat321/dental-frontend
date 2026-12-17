import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { switchClinic } from '../layout/myClinics'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Clinics = Schemas['DoctorSeatControllerClinicsView']

const TWO: Clinics = {
  clinics: [
    { clinicId: 1, clinicName: 'Улыбка', home: true, current: true },
    { clinicId: 7, clinicName: 'Дент Плюс', home: false, current: false },
  ],
  canJoin: true,
}

function at(day: string, time: string): string {
  return new Date(`${day}T${time}:00+06:00`).toISOString()
}

afterEach(() => { window.location.hash = '' })

test('«Мои клиники»: клиники, свои приёмы во всех клиниках с пересечением — без денег', async () => {
  const day = addDays(todayIn(), 1)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/clinics', () => HttpResponse.json(TWO)),
    http.get('*/api/me/clinics/agenda', () => HttpResponse.json({
      from: todayIn(), days: 7, clinics: [{ clinicId: 1, clinicName: 'Улыбка' }, { clinicId: 7, clinicName: 'Дент Плюс' }],
      items: [
        { appointmentId: 1, clinicId: 1, clinicName: 'Улыбка', start: at(day, '10:00'), end: at(day, '10:30'), patientName: 'Асель Вымышленная', status: 'SCHEDULED', overlap: true },
        { appointmentId: 2, clinicId: 7, clinicName: 'Дент Плюс', start: at(day, '10:15'), end: at(day, '11:00'), patientName: 'Бермет Вымышленная', status: 'SCHEDULED', overlap: true },
      ],
    } satisfies Schemas['MyClinicsAgendaView'])),
  )
  window.location.hash = '/me/clinics'
  renderApp()

  const list = (await screen.findByRole('heading', { name: 'Где я работаю' })).parentElement!
  expect(within(list).getByText('Вы здесь')).toBeInTheDocument()
  expect(within(list).getByRole('button', { name: 'Перейти' })).toBeInTheDocument()
  expect(await screen.findByText('Асель Вымышленная')).toBeInTheDocument()
  expect(screen.getByText('Бермет Вымышленная')).toBeInTheDocument()
  expect(screen.getAllByText('Пересекается с приёмом в другой клинике')).toHaveLength(2)
  expect(screen.getByRole('status')).toHaveTextContent('Есть приёмы в одно время в разных клиниках')
})

test('подключить клинику по ссылке: сначала кто приглашает, потом согласие врача', async () => {
  const bodies: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.post('*/api/me/clinics/preview', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ clinicName: 'Дент Плюс', doctorName: 'Айбек Тестов' } satisfies Schemas['DoctorSeatControllerPreviewView'])
    }),
    http.post('*/api/me/clinics/join', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ clinicId: 7, clinicName: 'Дент Плюс', home: false, current: false } satisfies Schemas['DoctorSeatControllerPlaceView'])
    }),
  )
  window.location.hash = '/me/clinics'
  renderApp()

  await userEvent.type(await screen.findByLabelText('Ссылка-приглашение'), 'https://t.me/tish_bot?start=join_AAAAAAAAAAAAAAAAAAAAAAAA')
  await userEvent.click(screen.getByRole('button', { name: 'Проверить' }))
  expect(await screen.findByText(/приглашает вас врачом \(Айбек Тестов\)/)).toBeInTheDocument()
  // Пока не нажал «Подключить» — ничего не подключено
  expect(bodies).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: '✅ Подключить' }))
  expect(await screen.findByText(/Клиника «Дент Плюс» подключена/)).toBeInTheDocument()
  expect(bodies).toEqual([{ link: 'https://t.me/tish_bot?start=join_AAAAAAAAAAAAAAAAAAAAAAAA' }, { link: 'https://t.me/tish_bot?start=join_AAAAAAAAAAAAAAAAAAAAAAAA' }])
})

test('переход в другую клинику — запрос и загрузка приложения заново (кэш прежней клиники не остаётся)', async () => {
  const chosen: unknown[] = []
  server.use(http.put('*/api/me/clinics/current', async ({ request }) => {
    chosen.push(await request.json())
    return new HttpResponse(null, { status: 204 })
  }))
  const reload = vi.fn()
  await switchClinic(7, reload)
  expect(chosen).toEqual([{ clinicId: 7 }])
  expect(reload).toHaveBeenCalledOnce()
})
