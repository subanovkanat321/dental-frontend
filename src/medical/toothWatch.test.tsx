import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { MedicalRecord } from './MedicalRecord'
import { watchDue, watchReason, watchTitle } from './toothWatchModel'
import { server } from '../test/server'

// Зуб «под наблюдением» (2026-12-17): задача «пересмотреть зуб» с номером — значок на карте, строка над картой. Пациент вымышленный
type Task = Schemas['TaskView']

function backend() {
  let tasks: Task[] = []
  const created: Schemas['NewTask'][] = []
  server.use(
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth/history', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json({})),
    http.get('*/api/anamnesis/questions', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan/message', () => HttpResponse.json({ text: '' })),
    http.get('*/api/patients/2/plan/offers', () => HttpResponse.json([])),
    http.get('*/api/tasks', ({ request }) => {
      expect(new URL(request.url).searchParams.get('patientId')).toBe('2')
      return HttpResponse.json(tasks.filter((t) => t.status === 'OPEN'))
    }),
    http.post('*/api/tasks', async ({ request }) => {
      const body = (await request.json()) as Schemas['NewTask']
      created.push(body)
      const task: Task = {
        id: tasks.length + 1, title: body.title, dueAt: body.dueAt, status: 'OPEN', assigneeId: 1, assigneeName: 'Врач', createdById: 1,
        createdByName: 'Врач', patientId: 2, tooth: body.tooth, createdAt: '2026-12-17T03:00:00Z', overdue: false, mine: true, canEdit: true,
      }
      tasks = [...tasks, task]
      return HttpResponse.json(task, { status: 201 })
    }),
    http.post('*/api/tasks/:id/done', ({ params }) => {
      tasks = tasks.map((t) => (t.id === Number(params.id) ? { ...t, status: 'DONE' } : t))
      return HttpResponse.json(tasks.find((t) => t.id === Number(params.id)))
    }),
  )
  return created
}

test('срок и название: через месяцы от сегодня в 9:00 по Бишкеку, конец месяца не переезжает', () => {
  expect(watchDue(6, '2026-12-17')).toBe('2027-06-17T03:00:00.000Z')
  expect(watchDue(1, '2027-01-31')).toBe('2027-02-28T03:00:00.000Z')
  expect(watchDue(12, '2026-12-17')).toBe('2027-12-17T03:00:00.000Z')
  expect(watchTitle(36, 'Начальный кариес')).toBe('Пересмотреть зуб 36: начальный кариес')
  expect(watchTitle(36, '  ')).toBe('Пересмотреть зуб 36')
  expect(watchReason({ title: 'Пересмотреть зуб 36: трещина эмали' } as Task)).toBe('трещина эмали')
})

test('поставить зуб под наблюдение → значок на карте и строка над ней → «Посмотрел» снимает', async () => {
  const created = backend()
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}>
    <MedicalRecord patient={{ id: 2, fullName: 'Вымышленная Пациентка', telegram: false }} onBack={() => {}} />
  </QueryClientProvider>)

  await userEvent.click(await screen.findByRole('button', { name: 'Зуб 36: Здоров' }))
  const editor = screen.getByRole('form', { name: 'Зуб 36' })
  await userEvent.click(within(editor).getByRole('button', { name: /Поставить под наблюдение/ }))
  const form = within(editor).getByRole('group', { name: 'Поставить под наблюдение' })
  await userEvent.click(within(form).getByRole('button', { name: 'Начальный кариес' }))
  await userEvent.click(within(form).getByRole('button', { name: 'через 3 мес' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Поставить под наблюдение' }))

  expect(created).toHaveLength(1)
  expect(created[0]).toMatchObject({ title: 'Пересмотреть зуб 36: начальный кариес', patientId: 2, tooth: 36 })
  expect(created[0]!.dueAt).toMatch(/T03:00:00\.000Z$/)
  // На карте — подпись и значок, над картой — строка
  expect(await screen.findByRole('button', { name: 'Зуб 36: Здоров, под наблюдением' })).toBeInTheDocument()
  expect(screen.getByText('🔍 Под наблюдением:').closest('p')).toHaveTextContent('36')
  const box = within(screen.getByRole('form', { name: 'Зуб 36' })).getByRole('group', { name: 'Под наблюдением' })
  expect(box).toHaveTextContent('начальный кариес')

  await userEvent.click(within(box).getByRole('button', { name: 'Посмотрел — снять' }))
  expect(await screen.findByRole('button', { name: 'Зуб 36: Здоров' })).toBeInTheDocument()
  expect(screen.queryByText('🔍 Под наблюдением:')).toBeNull()
})
