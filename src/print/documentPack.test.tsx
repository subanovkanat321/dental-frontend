import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { DocumentPack } from './DocumentPack'

// Пациент вымышленный; PDF — заглушка «%PDF-»
const options: Schemas['DocumentPacksOptions'] = {
  appointmentId: 31,
  parts: [
    { part: 'CONTRACT', available: true, note: 'не подписан — бланк для подписи' },
    { part: 'PLAN', available: true, note: 'этапов: 3' },
    { part: 'ACT', available: false, note: 'нет доступа к деньгам приёма' },
    { part: 'RECEIPT', available: false, note: 'нет доступа к деньгам приёма' },
    { part: 'AFTERCARE', available: true },
  ],
}

function backend() {
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/patients/7/documents', ({ request }) => {
      calls.push({ path: `options ${new URL(request.url).searchParams.get('appointmentId') ?? ''}` })
      return HttpResponse.json(options)
    }),
    http.post('*/api/patients/7/documents/pdf', async ({ request }) => {
      calls.push({ path: 'pdf', body: await request.json() })
      return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'Content-Type': 'application/pdf' } })
    }),
    http.post('*/api/patients/7/documents/save', async ({ request }) => {
      calls.push({ path: 'save', body: await request.json() })
      return HttpResponse.json({ id: 90, kind: 'OTHER', caption: 'Пакет документов', sizeBytes: 5, createdAt: '2026-12-17T05:00:00Z',
        canDelete: true, contentType: 'application/pdf' } satisfies Schemas['PatientFilesView'])
    }),
    http.get('*/api/patients/7/files/send-target', () => HttpResponse.json({ telegram: false } satisfies Schemas['FileLinksTarget'])),
  )
  return calls
}

function renderPack() {
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><DocumentPack patientId={7} appointmentId={31} phone="996555000761" onClose={() => {}} /></QueryClientProvider>)
}

test('«📄 Документы»: доступное отмечено, недоступное серым с причиной; «Собрать PDF» — отмеченное одним запросом', async () => {
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const calls = backend()
  renderPack()
  const dialog = await screen.findByRole('dialog', { name: 'Документы пациенту' })
  const contract = await within(dialog).findByRole('checkbox', { name: /Договор и согласие/ })
  expect(contract).toBeChecked()
  expect(within(dialog).getByRole('checkbox', { name: /Акт выполненных работ/ })).toBeDisabled()
  expect(dialog).toHaveTextContent('нет доступа к деньгам приёма')
  expect(calls).toContainEqual({ path: 'options 31' })
  // План снят — его нет в запросе
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /План лечения/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Собрать PDF' }))
  expect(await within(dialog).findByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
  expect(calls).toContainEqual({ path: 'pdf', body: { appointmentId: 31, parts: ['CONTRACT', 'AFTERCARE'] } })
})

test('«📤 Отправить пациенту»: PDF сохраняется в медкарту и открывается окно отправки PDF (WhatsApp ссылкой или QR)', async () => {
  const calls = backend()
  renderPack()
  const dialog = await screen.findByRole('dialog', { name: 'Документы пациенту' })
  await within(dialog).findByRole('checkbox', { name: /Договор и согласие/ })
  await userEvent.click(within(dialog).getByRole('button', { name: '📤 Отправить пациенту' }))
  const send = await screen.findByRole('dialog', { name: 'Отправить PDF пациенту' })
  await waitForSlow(() => expect(within(send).getByRole('button', { name: '💬 WhatsApp' })).toBeInTheDocument())
  expect(calls).toContainEqual({ path: 'save', body: { appointmentId: 31, parts: ['CONTRACT', 'PLAN', 'AFTERCARE'] } })
})
