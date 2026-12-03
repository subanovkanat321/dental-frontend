import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { BraveDocs } from './BraveCertificate'

/** Сертификат «Смелый пациент»: ребёнок вымышленный. */
const visit = { id: 77, status: 'DONE' } as Schemas['AppointmentView']

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><BraveDocs appointment={visit} /></QueryClientProvider>)
}

test('ребёнку — «Распечатать» лист A5 с именем (можно поправить) и «Отправить родителю»', async () => {
  let sent = 0
  server.use(
    http.get('*/api/appointments/77/brave', () => HttpResponse.json(
      { firstName: 'Айсулуу', clinicName: 'Тиш-Бала Тест', date: '2026-12-03', offer: true, canSend: true } satisfies Schemas['BraveCertificatesCertificate'])),
    http.post('*/api/appointments/77/brave/send', () => {
      sent++
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  show()
  expect(await screen.findByText(/Сертификат «Смелый пациент» — для Айсулуу/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Отправить родителю' }))
  expect(await screen.findByRole('button', { name: '✓ Отправлено родителю' })).toBeDisabled()
  expect(sent).toBe(1)
  await user.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  const sheet = screen.getByRole('article', { name: 'Сертификат «Смелый пациент»' })
  expect(sheet).toHaveTextContent('Смелый пациент')
  expect(sheet).toHaveTextContent('Айсулуу')
  expect(sheet).toHaveTextContent('03.12.2026')
  expect(sheet).toHaveTextContent('Тиш-Бала Тест')
  const name = screen.getByRole('textbox', { name: 'Имя на сертификате' })
  await user.clear(name)
  await user.type(name, 'Айсулуу-жан')
  expect(sheet).toHaveTextContent('Айсулуу-жан')
})

test('не предлагает сервер (взрослый, взрослая клиника) — блока нет', async () => {
  const { container } = show()
  await new Promise((r) => setTimeout(r, 50))
  expect(container).toBeEmptyDOMElement()
})
