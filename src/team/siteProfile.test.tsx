import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { DoctorSiteProfile } from './DoctorSiteProfile'

test('«Профиль на сайте»: специализация, год начала, языки, образование уходят на сервер; ссылка на страницу врача', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/api/doctors/7/site-profile', () => HttpResponse.json({ languages: ['ru'] } satisfies Schemas['DoctorProfile'])),
    http.put('*/api/doctors/7/site-profile', async ({ request }) => {
      const body = await request.json() as Schemas['DoctorProfile']
      sent.push(body)
      return HttpResponse.json(body)
    }),
  )
  const user = userEvent.setup()
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorSiteProfile doctorId={7} self pageUrl="/c/abc123/d/7" />
  </QueryClientProvider>)
  await user.type(await screen.findByRole('textbox', { name: 'Специализация' }), 'Ортодонт')
  await user.type(screen.getByRole('textbox', { name: /с какого года/ }), '2012')
  expect(screen.getByText(/На сайте: опыт \d+ (год|года|лет)/)).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'Кыргызча' }))
  await user.type(screen.getByRole('textbox', { name: /Образование/ }), 'КГМА, 2011')
  await user.click(screen.getByRole('button', { name: 'Сохранить профиль' }))
  await waitFor(() => expect(sent).toEqual([{ specialty: 'Ортодонт', careerStartYear: 2012, languages: ['ru', 'ky'], education: 'КГМА, 2011', methods: [] }]))
  expect(screen.getByRole('link', { name: /Открыть страницу/ })).toHaveAttribute('href', '/c/abc123/d/7')
})

test('«Профиль на сайте»: «Принимает детей с …» и методики — из списка и своя, без повторов', async () => {
  const sent: Schemas['DoctorProfile'][] = []
  server.use(
    http.get('*/api/doctors/7/site-profile', () => HttpResponse.json({ languages: [], methods: ['MARPE'] } satisfies Schemas['DoctorProfile'])),
    http.put('*/api/doctors/7/site-profile', async ({ request }) => {
      const body = await request.json() as Schemas['DoctorProfile']
      sent.push(body)
      return HttpResponse.json(body)
    }),
  )
  const user = userEvent.setup()
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorSiteProfile doctorId={7} self={false} />
  </QueryClientProvider>)
  await user.click(await screen.findByRole('combobox', { name: 'Принимает детей' }))
  await user.click(screen.getByRole('option', { name: 'С 3 лет' }))
  await user.click(screen.getByRole('button', { name: '+ All-on-4' }))
  expect(screen.queryByRole('button', { name: '+ MARPE' })).toBeNull()
  await user.type(screen.getByRole('textbox', { name: 'Своя методика' }), 'marpe{Enter}')
  await user.type(screen.getByRole('textbox', { name: 'Своя методика' }), 'Виниры E.max{Enter}')
  await user.click(screen.getByRole('button', { name: 'Убрать «All-on-4»' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить профиль' }))
  await waitFor(() => expect(sent[0]).toMatchObject({ childrenFrom: 3, methods: ['MARPE', 'Виниры E.max'] }))
})
