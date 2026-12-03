import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { DoctorArt } from '../lib/DoctorArt'
import { doctorArt } from '../lib/doctorArt'
import { server } from '../test/server'
import { DoctorArtPicker } from './DoctorArtPicker'

// Вымышленный врач: по окончанию «-ова» рисунок получился бы женским, а он мужчина
const doctor: Schemas['DoctorAdminView'] = { id: 7, fullName: 'Тестова Нурбек', active: true, phoneOnly: false }

test('doctorArt: выбранный пол сильнее фамилии; без выбора — по фамилии', () => {
  expect(doctorArt(doctor).gender).toBe('f')
  expect(doctorArt({ ...doctor, artGender: 'm' }).gender).toBe('m')
  expect(doctorArt({ ...doctor, artGender: 'f' }).gender).toBe('f')
  expect(doctorArt({ id: 8, fullName: 'Асанов Бакыт', artGender: null }).gender).toBe('m')
  expect(doctorArt({ id: 8, fullName: 'Асанов Бакыт', artGender: 'f' }).gender).toBe('f')
  const { container } = render(<DoctorArt doc={{ ...doctor, artGender: 'm' }} />)
  expect(container.querySelector('svg')).toHaveAttribute('data-gender', 'm')
})

test('«Рисунок, пока нет фото»: в каждой кнопке — рисунок, выбор сразу уходит на сервер, пусто (без поля) — по фамилии', async () => {
  const sent: Schemas['DoctorControllerArtGenderRequest'][] = []
  server.use(http.put('*/api/doctors/7/art-gender', async ({ request }) => {
    const body = await request.json() as Schemas['DoctorControllerArtGenderRequest']
    sent.push(body)
    return HttpResponse.json({ id: 7, fullName: doctor.fullName, active: true, telegramLinked: false, artGender: body.artGender ?? undefined } satisfies Schemas['DoctorView'])
  }))
  const saved = vi.fn()
  const user = userEvent.setup()
  const { container } = render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorArtPicker doctor={doctor} onSaved={saved} />
  </QueryClientProvider>)
  expect(screen.getByRole('radio', { name: 'По фамилии' })).toBeChecked()
  expect(screen.getByText(/по фамилии получается женщина/)).toBeInTheDocument()
  // Живое превью: в кнопках «Женщина», «Мужчина», «По фамилии» — свои рисунки
  expect([...container.querySelectorAll('svg.art-option')].map((s) => s.getAttribute('data-gender'))).toEqual(['f', 'm', 'f'])

  await user.click(screen.getByRole('radio', { name: 'Мужчина' }))
  await waitFor(() => expect(sent).toEqual([{ artGender: 'm' }]))
  await waitFor(() => expect(saved).toHaveBeenCalled())
  expect(screen.getByRole('radio', { name: 'Мужчина' })).toBeChecked()
  expect(screen.getByText(/Сохранено/)).toBeInTheDocument()

  await user.click(screen.getByRole('radio', { name: 'По фамилии' }))
  await waitFor(() => expect(sent).toEqual([{ artGender: 'm' }, {}]))
})

test('«Рисунок, пока нет фото»: сервер отказал — выбор возвращается, текст ошибки виден', async () => {
  server.use(http.put('*/api/doctors/7/art-gender', () => HttpResponse.json(
    { title: 'Forbidden', status: 403, detail: 'Профиль на сайте ведут сам врач и руководитель' }, { status: 403, headers: { 'Content-Type': 'application/problem+json' } })))
  const user = userEvent.setup()
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorArtPicker doctor={{ ...doctor, artGender: 'f' }} onSaved={() => {}} />
  </QueryClientProvider>)
  await user.click(screen.getByRole('radio', { name: 'Мужчина' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Профиль на сайте ведут сам врач и руководитель')
  expect(screen.getByRole('radio', { name: 'Женщина' })).toBeChecked()
})
