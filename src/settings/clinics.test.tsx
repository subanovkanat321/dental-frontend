import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { switchClinic } from '../layout/myClinics'
import { linkHash, readDeepLink } from '../lib/deepLink'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Clinics = Schemas['DoctorSeatControllerClinicsView']

const TWO: Clinics = {
  clinics: [
    { clinicId: 1, clinicName: 'Улыбка', home: true, current: true, role: 'ADMIN', doctor: true },
    { clinicId: 7, clinicName: 'Дент Плюс', home: false, current: false, doctor: true },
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
  expect(within(list).getByText('руководитель, врач')).toBeInTheDocument()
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
      return HttpResponse.json({ clinicName: 'Дент Плюс', doctorName: 'Айбек Тестов', as: 'врачом' } satisfies Schemas['DoctorSeatControllerPreviewView'])
    }),
    http.post('*/api/me/clinics/join', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ clinicId: 7, clinicName: 'Дент Плюс', home: false, current: false, doctor: true } satisfies Schemas['DoctorSeatControllerPlaceView'])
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

test('после перехода открыт тот же раздел с начала, а не карточка прежней клиники; из «Моих клиник» — расписание', async () => {
  server.use(http.put('*/api/me/clinics/current', () => new HttpResponse(null, { status: 204 })))
  window.location.hash = '/patients/all/25'
  await switchClinic(7, vi.fn())
  expect(window.location.hash).toBe('#/patients')
  window.location.hash = '/me/clinics'
  await switchClinic(7, vi.fn())
  expect(window.location.hash).toBe('#/schedule')
})

test('над рабочими разделами видно, в какой клинике человек; нажал — выбрал другую', async () => {
  const chosen: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/clinics', () => HttpResponse.json(TWO)),
    // Ошибка — чтобы тест не перезагружал страницу
    http.put('*/api/me/clinics/current', async ({ request }) => {
      chosen.push(await request.json())
      return HttpResponse.json({ title: 'Нельзя', status: 409, detail: 'Клиника закрыта' }, { status: 409 })
    }),
  )
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Вы в клинике «Улыбка» — сменить' }))
  const menu = await screen.findByRole('dialog', { name: 'Сменить клинику' })
  await userEvent.click(within(menu).getByRole('button', { name: /Дент Плюс/ }))
  expect(chosen).toEqual([{ clinicId: 7 }])
  expect(await within(menu).findByRole('alert')).toHaveTextContent('Клиника закрыта')
})

const manage = (...clinics: [number, string, boolean][]): Schemas['ClinicBranchesView'] =>
  ({ canOpen: true, clinics: clinics.map(([clinicId, clinicName, branch]) => ({ clinicId, clinicName, branch })) })

test('руководителю — «Открыть филиал»: название, город, адрес; потом «Перейти в филиал»', async () => {
  const bodies: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/clinics/branches', () => HttpResponse.json(manage([1, 'Улыбка', false]))),
    http.post('*/api/me/clinics/branches', async ({ request }) => {
      const body = await request.json() as Schemas['ClinicBranchesNewBranch']
      bodies.push(body)
      if (body.name === 'Улыбка') return HttpResponse.json({ detail: 'Проверьте поля формы', errors: [{ field: 'name', message: 'Назовите филиал иначе' }] }, { status: 422 })
      return HttpResponse.json({ clinicId: 9, clinicName: 'Улыбка — Джал', branch: true } satisfies Schemas['ClinicBranchesBranch'], { status: 201 })
    }),
  )
  window.location.hash = '/me/clinics'
  renderApp()

  // Клиника одна — сводки и связи филиалов нет
  await userEvent.click(await screen.findByRole('button', { name: '＋ Открыть филиал' }))
  expect(screen.queryByRole('heading', { name: 'Все мои клиники' })).not.toBeInTheDocument()
  const form = screen.getByRole('form', { name: 'Открыть филиал' })
  await userEvent.type(within(form).getByLabelText('Название филиала'), 'Улыбка')
  await userEvent.click(within(form).getByRole('button', { name: 'Открыть филиал' }))
  expect(await within(form).findByText('Назовите филиал иначе')).toBeInTheDocument()
  await userEvent.type(within(form).getByLabelText('Название филиала'), ' — Джал')
  await userEvent.type(within(form).getByLabelText('Адрес'), 'Токомбаева 1')
  await userEvent.click(within(form).getByRole('button', { name: 'Открыть филиал' }))
  expect(await screen.findByText('Филиал «Улыбка — Джал» открыт.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Перейти в филиал' })).toBeInTheDocument()
  expect(bodies.at(-1)).toEqual({ name: 'Улыбка — Джал', address: 'Токомбаева 1', doctor: false })
})

test('руководит двумя клиниками: сводка с итогом и «Показывать пациентам как филиалы»', async () => {
  const links: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/me/clinics', () => HttpResponse.json(TWO)),
    http.get('*/api/me/clinics/agenda', () => HttpResponse.json({ from: todayIn(), days: 7, clinics: [], items: [] } satisfies Schemas['MyClinicsAgendaView'])),
    http.get('*/api/me/clinics/branches', () => HttpResponse.json(manage([1, 'Улыбка', false], [7, 'Дент Плюс', false]))),
    http.put('*/api/me/clinics/branches', async ({ request }) => {
      links.push(await request.json())
      return HttpResponse.json(manage([1, 'Улыбка', true], [7, 'Дент Плюс', true]))
    }),
    http.get('*/api/me/clinics/summary', () => HttpResponse.json({ day: todayIn(), clinics: [
      { clinicId: 1, clinicName: 'Улыбка', visits: 5, done: 2, todaySom: 12_000, monthSom: 300_000, debtSom: 4_000, debtors: 1 },
      { clinicId: 7, clinicName: 'Дент Плюс', visits: 3, done: 1, todaySom: 8_000, monthSom: 150_000, debtSom: 0, debtors: 0 },
    ] } satisfies Schemas['MyClinicsSummaryView'])),
  )
  window.location.hash = '/me/clinics'
  renderApp()

  const total = (await screen.findByRole('rowheader', { name: 'Всего' })).closest('tr')!
  expect(within(total).getAllByRole('cell').map((c) => c.textContent!.replace(/\s/g, ' '))).toEqual(['3 из 8', '20 000 сом', '450 000 сом', '4 000 сом'])
  const toggle = screen.getByRole('switch', { name: 'Показывать пациентам как филиалы' })
  expect(toggle).not.toBeChecked()
  await userEvent.click(toggle)
  await vi.waitUntil(() => links.length === 1)
  expect(links).toEqual([{ clinicIds: [1, 7] }])
  expect(await screen.findByRole('switch', { name: 'Показывать пациентам как филиалы', checked: true })).toBeInTheDocument()
})

test('регистратор со страницы приглашения: ссылка проверяется сама и не остаётся в браузере', async () => {
  const bodies: unknown[] = []
  sessionStorage.setItem('tish.invite', 'staff_abc123')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })),
    http.post('*/api/me/clinics/preview', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ clinicName: 'Дент Плюс', doctorName: 'Айбек Тестов', as: 'регистратором' } satisfies Schemas['DoctorSeatControllerPreviewView'])
    }),
    http.post('*/api/me/clinics/join', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ clinicId: 7, clinicName: 'Дент Плюс', home: false, current: false, role: 'RECEPTION', doctor: false } satisfies Schemas['DoctorSeatControllerPlaceView'])
    }),
  )
  window.location.hash = '/me/clinics'
  renderApp()
  expect(await screen.findByText(/приглашает вас регистратором \(Айбек Тестов\)/)).toBeInTheDocument()
  expect(sessionStorage.getItem('tish.invite')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '✅ Подключить' }))
  expect(await screen.findByText(/Клиника «Дент Плюс» подключена/)).toBeInTheDocument()
  expect(bodies).toEqual([{ link: 'staff_abc123' }, { link: 'staff_abc123' }])
})

test('кнопка Альтрона «Мои клиники» (?screen=clinics) открывает «Мои клиники»', () => {
  const link = readDeepLink('?screen=clinics')
  expect(link).toEqual({ page: 'me', tab: 'clinics' })
  expect(linkHash(link!)).toBe('me/clinics')
})
