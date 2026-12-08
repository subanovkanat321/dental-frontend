import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { AddStaffPanel } from './AddStaff'
import { DoctorPatientsEditor } from './DoctorProfileEditor'
import type { Doctor } from './PhoneParts'

/** Значения по умолчанию у врача (2026-12-08): стандартный «О враче», номер клиники, подсказка у кресла. Данные вымышленные. */
const CLINIC_PHONE = '996312555000'
const SOLO: Schemas['BookingViewsMe'] = {
  ...me, doctorId: 1, clinic: { ...me.clinic!, phones: [CLINIC_PHONE] },
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: true }],
}
const DOCTOR: Doctor = { id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: true }

function renderEditor(meValue: Schemas['BookingViewsMe'], doctor: Doctor = DOCTOR) {
  server.use(
    http.get('*/api/doctors/:id/site-profile', () => HttpResponse.json({ specialty: 'Стоматолог', languages: ['ru', 'ky'], childrenFrom: 6 } satisfies Schemas['DoctorProfile'])),
    http.get('*/api/doctors/:id/patient-phone', () => HttpResponse.json({} satisfies Schemas['DoctorServicePatientPhone'])),
  )
  return render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorPatientsEditor doctor={doctor} me={meValue} />
  </QueryClientProvider>)
}

test('«Кратко о себе» пусто — в поле серым стандартный текст из профиля и пометка; начали писать — пометка уходит', async () => {
  const user = userEvent.setup()
  renderEditor(SOLO)
  const about = screen.getByRole('textbox', { name: /Кратко о себе/ })
  expect(about).toHaveValue('')
  expect(await screen.findByText(/Пока пусто — пациенты видят стандартный текст/)).toBeInTheDocument()
  await screen.findByPlaceholderText(/^Принимает взрослых и детей с 6 лет\. Внимательно осмотрит/)
  await user.type(about, 'Брекеты')
  expect(screen.queryByText(/Пока пусто/)).toBeNull()
})

test('врач в клинике один — в «Телефоне для пациентов» номер клиники с пометкой; врачей несколько — пусто', async () => {
  const { unmount } = renderEditor(SOLO)
  expect(await screen.findByRole('textbox', { name: 'Телефон для пациентов' })).toHaveValue('312 555 000')
  expect(screen.getByText(/Номер клиники — можно указать свой/)).toBeInTheDocument()
  unmount()

  const two = { ...SOLO, admin: false, doctors: [...SOLO.doctors!, { id: 2, fullName: 'Дастан Т.', active: true, telegramLinked: true }] }
  renderEditor(two)
  expect(await screen.findByRole('textbox', { name: 'Телефон для пациентов' })).toHaveValue('')
  expect(screen.queryByText(/Номер клиники/)).toBeNull()
})

test('руководитель-врач в клинике с несколькими врачами — тоже номер клиники', async () => {
  const two = { ...SOLO, admin: true, doctors: [...SOLO.doctors!, { id: 2, fullName: 'Дастан Т.', active: true, telegramLinked: true }] }
  renderEditor(two)
  expect(await screen.findByRole('textbox', { name: 'Телефон для пациентов' })).toHaveValue('312 555 000')
})

test('«Новый сотрудник»: у кресла подсказка «можно не указывать», про профиль по умолчанию — строка', async () => {
  server.use(http.get('*/api/chairs', () => HttpResponse.json([] satisfies Schemas['ChairOverview'][])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <AddStaffPanel me={me} onClose={() => {}} onAdded={() => {}} />
  </QueryClientProvider>)
  expect(screen.getByText(/Кресло нужно, если врачи работают по очереди в одном кабинете/)).toBeInTheDocument()
  expect(screen.getByText(/Если у каждого свой кабинет или врач один — можно не указывать/)).toBeInTheDocument()
  expect(screen.getByText(/Профиль для пациентов заполним сразу: «Стоматолог», приём на русском и кыргызском/)).toBeInTheDocument()
})
