import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { ConfirmHost } from '../layout/Confirm'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { EraseAsked, ErasePatient } from './ErasePatient'

const patient: Schemas['PatientView'] = { id: 5, fullName: 'Бакыт Маматов', phone: '996555000731', telegram: false }
const preview = (extra: Partial<Schemas['PatientErasurePreview']> = {}): Schemas['PatientErasurePreview'] =>
  ({ visits: 2, upcoming: 1, files: 3, debtSom: 3000, advanceSom: 0, ...extra })

const renderWithClient = (node: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)

test('удалить насовсем: видно, что сотрётся и какой долг спишется; кнопка — только после слова УДАЛИТЬ', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patients/5/erasure', () => HttpResponse.json(preview())),
    http.post('*/api/patients/5/erasure', async ({ request }) => { sent.push(await request.json()); return new HttpResponse(null, { status: 204 }) }),
  )
  const erased = vi.fn()
  const user = userEvent.setup()
  renderWithClient(<ErasePatient patient={patient} onClose={() => {}} onErased={erased} />)
  expect(await screen.findByText(/Долг 3.000 сом спишется/)).toBeInTheDocument()
  expect(screen.getByText(/2 приёма останутся в кассе и отчётах без имени/)).toBeInTheDocument()
  const button = screen.getByRole('button', { name: 'Удалить насовсем' })
  expect(button).toBeDisabled()
  await user.type(screen.getByLabelText('Чтобы подтвердить, введите УДАЛИТЬ'), 'удалить')
  await user.click(button)
  await waitForSlow(() => expect(erased).toHaveBeenCalled())
  expect(sent).toEqual([{ confirm: 'удалить' }])
})

test('остался аванс — удалить нельзя, сначала вернуть деньги', async () => {
  server.use(http.get('*/api/patients/5/erasure', () => HttpResponse.json(preview({ advanceSom: 1000 }))))
  renderWithClient(<ErasePatient patient={patient} onClose={() => {}} onErased={() => {}} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Сначала верните его')
  expect(screen.queryByRole('button', { name: 'Удалить насовсем' })).not.toBeInTheDocument()
})

test('пациент просит удалить данные: руководитель решает, регистратура только видит', async () => {
  const asked = { ...patient, eraseAskedAt: '2026-12-25T06:00:00Z' }
  let kept = 0
  server.use(http.delete('*/api/patients/5/erasure', () => { kept++; return new HttpResponse(null, { status: 204 }) }))
  const user = userEvent.setup()
  const view = renderWithClient(<><EraseAsked patient={asked} admin onErase={() => {}} /><ConfirmHost /></>)
  await user.click(screen.getByRole('button', { name: 'Оставить карточку' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Оставить' }))
  await waitForSlow(() => expect(kept).toBe(1))
  view.unmount()
  renderWithClient(<EraseAsked patient={asked} admin={false} onErase={() => {}} />)
  expect(screen.getByRole('note')).toHaveTextContent('решает руководитель')
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
