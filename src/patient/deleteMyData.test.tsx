import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import { ConfirmHost } from '../layout/Confirm'
import { server } from '../test/server'
import { DeleteMyData } from './DeleteMyData'

const renderWithClient = (node: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)

test('«Удалить мои данные»: галочка и вопрос; «нет» — ничего не отправили, «да» — удалён и просьба ушла клинике', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/erasure', () => HttpResponse.json({ visits: 1, clinics: 1 })),
    http.post('*/api/patient/erasure', async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ erased: 0, asked: 1 }) }),
  )
  const user = userEvent.setup()
  renderWithClient(<><DeleteMyData lang="ru" className="link" /><ConfirmHost /></>)
  await user.click(screen.getByRole('button', { name: 'Удалить мои данные' }))
  expect(await screen.findByText(/Будущие записи отменятся: 1/)).toBeInTheDocument()
  const submit = screen.getByRole('button', { name: 'Удалить мои данные' })
  expect(submit).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: 'Понимаю, вернуть это нельзя' }))
  await user.click(submit)
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отмена' }))
  expect(sent).toEqual([])
  await user.click(submit)
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить навсегда' }))
  expect(await screen.findByRole('heading', { name: 'Готово, вы удалены из Tish' })).toBeInTheDocument()
  expect(screen.getByText(/клиника получила просьбу/)).toBeInTheDocument()
  expect(sent).toEqual([{ confirm: 'УДАЛИТЬ' }])
})

test('по-кыргызски — «Маалыматтарымды өчүрүү»', () => {
  renderWithClient(<DeleteMyData lang="ky" className="link" />)
  expect(screen.getByRole('button', { name: 'Маалыматтарымды өчүрүү' })).toBeInTheDocument()
})
