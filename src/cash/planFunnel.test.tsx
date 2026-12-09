import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { PlanFunnelTile } from './PlanFunnelTile'

type Funnel = Schemas['PlanStatesFunnel']

/** «Воронка планов лечения» в «Аналитике»: этапы с суммами, по врачам, этап — список на обзвон. Пациенты вымышленные. */
const st = (count: number, som: number, now: number) => ({ count, som, now })
const funnel: Funnel = {
  from: '2026-11-10', to: '2026-12-09',
  clinic: { proposed: st(10, 1_000_000, 3), agreed: st(5, 600_000, 2), inProgress: st(3, 400_000, 2), completed: st(1, 50_000, 1), refused: st(2, 300_000, 2) },
  doctors: [
    { doctorId: 1, doctor: 'Айгерим', proposed: st(6, 700_000, 2), agreed: st(4, 500_000, 1), inProgress: st(3, 400_000, 2), completed: st(1, 50_000, 1), refused: st(0, 0, 0) },
    { doctorId: 2, doctor: 'Дастан', proposed: st(4, 300_000, 1), agreed: st(1, 100_000, 1), inProgress: st(0, 0, 0), completed: st(0, 0, 0), refused: st(2, 300_000, 2) },
  ],
}

const patient: Schemas['PlanStatesDropped'] = {
  patientId: 7, fullName: 'Айгуль Т.', phone: '+996700000001', contactPhone: '+996700000001', telegram: false, status: 'AGREED',
  done: 0, total: 3, leftSom: 200_000, left: ['зуб 36 — Имплант'], doctorId: 2, doctor: 'Дастан',
}

test('воронка: этапы с суммами, по врачам; этап — список с «Связаться» и «＋ Задача»', async () => {
  const lists: string[] = []
  server.use(
    http.get('*/api/plans/funnel', () => HttpResponse.json(funnel)),
    http.get('*/api/plans/funnel/patients', ({ request }) => {
      lists.push(new URL(request.url).search)
      return HttpResponse.json([patient])
    }),
  )
  const opened: number[] = []
  render(<QueryClientProvider client={new QueryClient()}>
    <PlanFunnelTile me={me} from="2026-11-10" to="2026-12-09" label="за 30 дней" doctorId={null} onOpenPatient={(id) => opened.push(id)} />
  </QueryClientProvider>)
  const tile = await screen.findByRole('region', { name: 'Воронка планов лечения' })
  expect(tile).toHaveTextContent(/10 планов на 1\s000\s000 сом/)
  expect(tile).toHaveTextContent('согласились 50%, завершили 10%')
  const stages = within(tile).getByRole('list', { name: 'Этапы воронки' })
  expect(within(stages).getByRole('button', { name: /^Согласовано: 5, 600\s000 сом; сейчас не начали — 2/ })).toBeInTheDocument()

  // По врачам: нажали врача — его воронка
  const table = within(tile).getByRole('table', { name: 'Воронка по врачам' })
  await userEvent.click(within(table).getByRole('button', { name: 'Дастан' }))
  expect(tile).toHaveTextContent(/4 плана на 300\s000 сом · Дастан/)

  await userEvent.click(within(stages).getByRole('button', { name: /^Согласовано/ }))
  const list = await within(tile).findByRole('list', { name: 'Пациенты: согласован' })
  expect(lists[0]).toContain('stage=AGREED')
  expect(lists[0]).toContain('doctorId=2')
  expect(list).toHaveTextContent('Айгуль Т.')
  expect(list).toHaveTextContent(/200\s000 сом/)
  expect(within(list).getByRole('button', { name: /Связаться/ })).toBeInTheDocument()
  await userEvent.click(within(list).getByRole('button', { name: '＋ Задача' }))
  expect(await screen.findByDisplayValue('Позвонить: продолжить лечение по плану')).toBeInTheDocument()
  await userEvent.click(within(list).getByRole('button', { name: 'Айгуль Т.' }))
  expect(opened).toEqual([7])
})

test('планов в период нет — плитки нет', async () => {
  render(<QueryClientProvider client={new QueryClient()}>
    <PlanFunnelTile me={me} from="2026-11-10" to="2026-12-09" label="за 30 дней" doctorId={null} />
  </QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Воронка планов лечения' })).not.toBeInTheDocument()
})
