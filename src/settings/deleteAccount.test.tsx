import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { AFTER_DELETE, DeleteAccountSection } from './DeleteAccountSection'

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><DeleteAccountSection /></QueryClientProvider>)
}

function preview(p: Partial<Schemas['AccountDeletionPreview']>) {
  server.use(http.get('*/api/me/account-deletion', () => HttpResponse.json({
    allowed: true, lastAdmin: false, admin: false, doctor: false, platform: false, ...p,
  } satisfies Schemas['AccountDeletionPreview'])))
}

afterEach(() => vi.unstubAllGlobals())

test('«Удалить аккаунт»: что удалится и что останется, кнопка — только после слова УДАЛИТЬ; после — страница «Аккаунт удалён»', async () => {
  preview({ doctor: true })
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  let body: unknown = null
  server.use(http.post('*/api/me/account-deletion', async ({ request }) => {
    body = await request.json()
    return new HttpResponse(null, { status: 204 })
  }))
  renderSection()
  await userEvent.click(await screen.findByRole('button', { name: 'Удалить аккаунт' }))
  expect(screen.getByText(/ваше имя и специальность останутся в медицинских записях/)).toBeInTheDocument()
  const submit = screen.getByRole('button', { name: 'Удалить мой аккаунт' })
  expect(submit).toBeDisabled()
  await userEvent.type(screen.getByLabelText(/введите УДАЛИТЬ/), 'удалить')
  expect(submit).toBeEnabled()
  await userEvent.click(submit)
  await waitForSlow(() => expect(assign).toHaveBeenCalledWith(AFTER_DELETE))
  expect(body).toEqual({ confirm: 'удалить' })
  // Обычному сотруднику «Удалить клинику» не показываем
  expect(screen.queryByRole('heading', { name: 'Удалить клинику' })).not.toBeInTheDocument()
})

test('единственный руководитель: удалить себя нельзя — сначала другой руководитель; клинику — запросом с выгрузкой', async () => {
  preview({ allowed: false, lastAdmin: true, admin: true })
  let reason = ''
  server.use(http.post('*/api/support/clinic-deletion', async ({ request }) => {
    reason = ((await request.json()) as { reason: string }).reason
    return HttpResponse.json({ requestedAt: '2026-12-02T06:00:00Z', ticketId: 7 } satisfies Schemas['SupportTicketsClinicDeletion'])
  }))
  renderSection()
  await userEvent.click(await screen.findByRole('button', { name: 'Удалить аккаунт' }))
  expect(screen.getByRole('alert')).toHaveTextContent('единственный руководитель')
  expect(screen.queryByRole('button', { name: 'Удалить мой аккаунт' })).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Попросить удалить клинику' }))
  expect(screen.getByText(/Сначала выгрузите данные/)).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText(/Почему уходите/), 'Закрываемся')
  await userEvent.click(screen.getByRole('button', { name: 'Отправить запрос' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Запрос отправлен')
  expect(reason).toBe('Закрываемся')
})

test('команда Tish: блока нет — их вход удаляет владелец платформы', async () => {
  preview({ platform: true, allowed: false })
  const { container } = renderSection()
  await new Promise((r) => setTimeout(r, 50))
  expect(container).toBeEmptyDOMElement()
})
