import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import type { OrthoEditHandlers } from '../atlas/engine/engine'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { OrthoPlanSection } from './OrthoPlan'

const fake = vi.hoisted(() => ({ edit: null as unknown, calls: [] as string[] }))
vi.mock('../atlas/engine/engine', () => ({
  createAtlasEngine: () => ({
    setAnatomy: vi.fn(), setOrtho: vi.fn(), setOrthoFixed: vi.fn(), setView: vi.fn(), dispose: vi.fn(),
    setOrthoPoses: vi.fn(), setCameraPose: (...a: unknown[]) => { fake.calls.push(`pose:${JSON.stringify(a[0])}`) },
    setOrthoEdit: (h: unknown) => { fake.edit = h },
    selectOrthoTooth: vi.fn(), rotateOrthoTooth: (deg: number) => { fake.calls.push(`rot:${deg}`) },
  }),
}))

test('зубы двигают руками в 3D: после отпускания положения уходят в план одним сохранением; кнопки вида и поворота работают', async () => {
  const plan: Schemas['OrthoPlansPlan'] = { startedOn: '2026-12-01', plannedMonths: 18, template: 'CROWDED', poses: { '12': { dn: 0.1, dt: 0, dy: 0, rot: 5 } }, stages: [] }
  const puts: Schemas['OrthoPlansPlanRequest'][] = []
  server.use(
    http.get('*/api/patients/:id/ortho/plan', () => HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])),
    http.put('*/api/patients/:id/ortho/plan', async ({ request }) => {
      const body = (await request.json()) as Schemas['OrthoPlansPlanRequest']
      puts.push(body)
      return HttpResponse.json({ plan: { ...plan, poses: body.poses ?? {} } } satisfies Schemas['OrthoPlansView'])
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><OrthoPlanSection patientId={7} readOnly={false} /></QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Сверху' }))
  expect(fake.calls.some((c) => c.startsWith('pose:[0,11'))).toBe(true)
  // Выбрали зуб 13 и сдвинули — как будто врач отпустил мышь
  ;(fake.edit as OrthoEditHandlers).onSelect(13)
  expect(await screen.findByText('Зуб 13')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Повернуть по часовой' }))
  expect(fake.calls).toContain('rot:5')
  ;(fake.edit as OrthoEditHandlers).onChange({ 12: { dn: 0.1, dt: 0, dy: 0, rot: 5 }, 13: { dn: 0, dt: 0.25, dy: -0.1, rot: 0 } })
  await waitForSlow(() => expect(puts).toHaveLength(1))
  expect(puts[0]!.poses!['13']).toEqual({ dn: 0, dt: 0.25, dy: -0.1, rot: 0 })
})
