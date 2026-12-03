import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/**
 * «Мой профиль» врача и карточка в «Персонале» — один редактор профиля для пациентов (просьба владельца 2026-12-02):
 * те же поля и адреса, правка в одном месте видна в другом. Врач, клиника и номера — вымышленные.
 */
const phone = { phoneOnly: false, telegram: true } satisfies Schemas['MyPhoneControllerMyPhone']

function backend(current: Schemas['BookingViewsMe']) {
  // «Сервер»: профиль врача и профиль на сайте живут здесь — что сохранили, то и отдаём
  const state = {
    doctor: { id: 1, fullName: 'Айгерим Тестова', about: 'Лечу без боли', active: true, telegramId: 111, role: 'ADMIN', phoneOnly: false } as Schemas['DoctorAdminView'],
    site: { specialty: 'стоматолог-терапевт', languages: ['ru'], methods: [] } as Schemas['DoctorProfile'],
    adminLoads: 0,
  }
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json({
      ...current, doctors: [{ id: 1, fullName: state.doctor.fullName, about: state.doctor.about, active: true, telegramLinked: true, specialty: state.site.specialty },
        { id: 2, fullName: 'Дастан Примеров', active: true, telegramLinked: true }],
    } satisfies Schemas['BookingViewsMe'])),
    http.get('*/api/doctors/admin', () => {
      state.adminLoads++
      return HttpResponse.json([state.doctor, { id: 2, fullName: 'Дастан Примеров', active: true, telegramId: 222, phoneOnly: false }] satisfies Schemas['DoctorAdminView'][])
    }),
    http.put('*/api/doctors/1/profile', async ({ request }) => {
      const body = await request.json() as { fullName: string; about: string }
      state.doctor = { ...state.doctor, ...body }
      return HttpResponse.json({ id: 1, fullName: body.fullName, about: body.about, active: true, telegramLinked: true } satisfies Schemas['DoctorView'])
    }),
    http.get('*/api/doctors/:id/site-profile', () => HttpResponse.json(state.site)),
    http.put('*/api/doctors/1/site-profile', async ({ request }) => {
      state.site = await request.json() as Schemas['DoctorProfile']
      return HttpResponse.json(state.site)
    }),
    http.get('*/api/doctors/:id/patient-phone', () => HttpResponse.json({ phone: '996700000123' } satisfies Schemas['DoctorServicePatientPhone'])),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.get('*/api/me/phone', () => HttpResponse.json(phone)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
  )
  return state
}

afterEach(() => {
  window.location.hash = ''
})

test('«Мой профиль» врача: шапка «Вы — …», «Для пациентов», «Профиль на сайте», услуги и часы — тот же редактор, что в «Персонале»', async () => {
  backend({ ...me, admin: false })
  window.location.hash = '/settings/profile'
  renderApp()
  const head = await screen.findByRole('region', { name: 'Кто вы' })
  await waitFor(() => expect(head).toHaveTextContent('Вы — врач · стоматолог-терапевт · Стоматология «Тест»'))
  const card = screen.getByRole('complementary', { name: 'Врач' })
  const patients = within(card).getByRole('region', { name: 'Для пациентов' })
  expect(within(patients).getByRole('textbox', { name: 'Имя' })).toHaveValue('Айгерим Тестова')
  expect(within(patients).getByRole('textbox', { name: /Кратко о себе/ })).toHaveValue('Лечу без боли')
  expect(within(patients).getByLabelText('Фото врача')).toBeInTheDocument()
  expect(await within(patients).findByRole('group', { name: 'Телефон для пациентов' })).toBeInTheDocument()
  // «Профиль на сайте» — отдельным разделом, та же форма
  const site = within(card).getByRole('region', { name: 'Профиль на сайте' })
  expect(await within(site).findByRole('textbox', { name: 'Специализация' })).toHaveValue('стоматолог-терапевт')
  expect(within(site).getByRole('combobox', { name: 'Принимает детей' })).toBeInTheDocument()
  const work = within(card).getByRole('region', { name: 'Работа' })
  expect(within(work).getByRole('region', { name: 'Услуги врача' })).toHaveTextContent('Какие услуги вы делаете')
  expect(within(work).getByRole('button', { name: /^Часы работы/ })).toBeInTheDocument()
  // Роль — текстом: меняет руководитель
  expect(within(card).getByRole('region', { name: 'Роли' })).toHaveTextContent('Роль меняет руководитель клиники.')
})

test('сохранили в «Моём профиле» — карточка в «Персонале» показывает новое: имя, «о себе» и специализацию', async () => {
  const state = backend(me)
  window.location.hash = '/settings/profile'
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('complementary', { name: 'Врач' })
  const patients = within(card).getByRole('region', { name: 'Для пациентов' })
  const about = within(patients).getByRole('textbox', { name: /Кратко о себе/ })
  await user.clear(about)
  await user.type(about, 'Эндодонтия под микроскопом')
  const loads = state.adminLoads
  await user.click(within(within(patients).getByRole('form', { name: 'Данные врача' })).getByRole('button', { name: 'Сохранить' }))
  expect(await within(patients).findByText('Профиль врача сохранён')).toBeInTheDocument()
  // Список врачей перечитан — его же показывает «Персонал»
  await waitFor(() => expect(state.adminLoads).toBeGreaterThan(loads))

  const site = within(card).getByRole('region', { name: 'Профиль на сайте' })
  const specialty = await within(site).findByRole('textbox', { name: 'Специализация' })
  await user.clear(specialty)
  await user.type(specialty, 'эндодонтист')
  await user.click(within(site).getByRole('button', { name: 'Сохранить профиль' }))
  expect(await within(site).findByText('Профиль на сайте сохранён')).toBeInTheDocument()
  // Шапка берёт специализацию из того же кэша
  await waitFor(() => expect(screen.getByRole('region', { name: 'Кто вы' })).toHaveTextContent('эндодонтист'))

  window.location.hash = '/settings/doctors'
  const table = await screen.findByRole('table', { name: 'Персонал' })
  await user.click(within(table).getByRole('button', { name: 'Айгерим Тестова' }))
  const panel = await screen.findByRole('complementary', { name: 'Врач' })
  const panelPatients = within(panel).getByRole('region', { name: 'Для пациентов' })
  expect(within(panelPatients).getByRole('textbox', { name: /Кратко о себе/ })).toHaveValue('Эндодонтия под микроскопом')
  expect(await within(panelPatients).findByRole('textbox', { name: 'Специализация' })).toHaveValue('эндодонтист')
  // Шапки «Вы — …» в «Персонале» нет: она только в «Моём профиле»
  expect(screen.queryByRole('region', { name: 'Кто вы' })).not.toBeInTheDocument()
})

test('ассистент и регистратура: в «Моём профиле» нет ни шапки врача, ни «Профиля на сайте»', async () => {
  for (const who of [{ ...me, doctorId: undefined, admin: false, reception: false, assistantOf: [1] },
    { ...me, doctorId: undefined, admin: false, reception: true }] satisfies Schemas['BookingViewsMe'][]) {
    backend(who)
    window.location.hash = '/settings/profile'
    const { unmount } = renderApp()
    await waitForSlow(() => expect(screen.getByRole('region', { name: 'Телефон' })).toBeInTheDocument())
    expect(screen.queryByRole('region', { name: 'Кто вы' })).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Врач' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Профиль на сайте' })).not.toBeInTheDocument()
    unmount()
  }
})
