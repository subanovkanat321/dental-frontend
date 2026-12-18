import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openChapter, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { expiry } from './documents'

vi.mock('../medical/thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

/** «Документы клиники» в «Клиника → О клинике»: вымышленные документы. */
const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const doc = (id: number, title: string, extra: Partial<Schemas['ClinicDocumentsDocument']> = {}): Schemas['ClinicDocumentsDocument'] =>
  ({ id, category: 'LICENSE', title, pdf: false, fileUrl: `/api/clinic/documents/${id}/file`, ...extra })

beforeEach(() => {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'OFF', hasQr: false, noShows: 2 } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/clinic/profile', () => HttpResponse.json({ amenities: [], faq: [] } satisfies Schemas['ClinicProfile'])),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/api/clinic/awards', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json({ name: 'Тест', settingUp: false, services: [], doctors: [] } satisfies Schemas['ClinicPageControllerPage'])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('список по разделам, метка срока; руководитель добавляет PDF с названием и сроком', async () => {
  const sent: FormData[] = []
  const list = [doc(1, 'Лицензия Минздрава КР'), doc(2, 'Договор на вывоз отходов', { category: 'WASTE', counterparty: 'ОсОО Эко', pdf: true, validUntil: '2000-01-02' })]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/documents', () => HttpResponse.json(list)),
    http.post('*/api/clinic/documents', async ({ request }) => {
      sent.push(await request.formData())
      return HttpResponse.json([...list, doc(3, 'Акт СЭС', { category: 'SANITARY' })])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Документы клиники')
  const block = await screen.findByRole('region', { name: 'Документы клиники' })
  expect(await within(block).findByText('Вывоз медицинских отходов')).toBeInTheDocument()
  expect(within(block).getByText('Срок истёк')).toBeInTheDocument()
  expect(within(block).getByRole('button', { name: 'Открыть: Договор на вывоз отходов' })).toHaveTextContent('ОсОО Эко')

  const file = new File(['%PDF-1.4'], 'act.pdf', { type: 'application/pdf' })
  await user.upload(within(block).getByLabelText('Файл документа: PDF или фото'), file)
  expect(await within(block).findByRole('alert')).toHaveTextContent('Сначала напишите название')
  expect(sent).toHaveLength(0)

  await user.type(within(block).getByRole('textbox', { name: 'Название' }), 'Акт СЭС')
  await user.upload(within(block).getByLabelText('Файл документа: PDF или фото'), file)
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]!.get('title')).toBe('Акт СЭС')
  expect(sent[0]!.get('category')).toBe('LICENSE')
  expect((sent[0]!.get('file') as File).type).toBe('application/pdf')
  expect(await within(block).findByText('Санитарные документы')).toBeInTheDocument()
})

test('не руководитель: документы видны, добавить и удалить нельзя', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })),
    http.get('*/api/clinic/documents', () => HttpResponse.json([doc(1, 'Лицензия Минздрава КР')])),
  )
  renderApp()
  await openChapter('Документы клиники')
  const block = await screen.findByRole('region', { name: 'Документы клиники' })
  expect(await within(block).findByRole('button', { name: 'Открыть: Лицензия Минздрава КР' })).toBeInTheDocument()
  expect(within(block).queryByLabelText('Файл документа: PDF или фото')).not.toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /Удалить/ })).not.toBeInTheDocument()
})

test('срок: бессрочно — без метки; за 30 дней — «истекает»; прошёл — «истёк»', () => {
  const now = new Date(2026, 11, 18)
  expect(expiry(null, now)).toBeNull()
  expect(expiry('2027-06-01', now)).toBeNull()
  expect(expiry('2027-01-10', now)).toEqual({ text: 'Истекает через 23 дн.', late: true })
  expect(expiry('2026-12-18', now)?.text).toBe('Срок истекает сегодня')
  expect(expiry('2026-12-17', now)?.text).toBe('Срок истёк')
})
