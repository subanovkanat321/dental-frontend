import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { MAX_FRAMES, ToothReport } from './ToothReport'

// Пациент вымышленный; PDF — заглушка «%PDF-»
const options: Schemas['ToothReportsOptions'] = {
  lang: 'ky',
  plan: true,
  teeth: [{ number: 21, look: 'WATCH' }, { number: 36, look: 'TREATED' }, { number: 46, look: 'CARIES' }],
  frames: [
    { id: 11, kind: 'XRAY', caption: 'Прицельный 36', day: '2026-06-02', teeth: [36] },
    { id: 12, kind: 'PHOTO', caption: 'Улыбка', day: '2026-06-02', teeth: [] },
  ],
}

function backend(opts = options) {
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/patients/7/tooth-report', () => HttpResponse.json(opts)),
    http.get('*/api/patients/7/files/:id', () => new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.post('*/api/patients/7/tooth-report/pdf', async ({ request }) => {
      calls.push({ path: 'pdf', body: await request.json() })
      return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'Content-Type': 'application/pdf' } })
    }),
    http.post('*/api/patients/7/tooth-report/save', async ({ request }) => {
      calls.push({ path: 'save', body: await request.json() })
      return HttpResponse.json({ id: 90, kind: 'OTHER', caption: 'Отчёт о зубах', sizeBytes: 5, createdAt: '2026-12-17T05:00:00Z',
        canDelete: true, contentType: 'application/pdf' } satisfies Schemas['PatientFilesView'])
    }),
    http.get('*/api/patients/7/files/send-target', () => HttpResponse.json({ telegram: false } satisfies Schemas['FileLinksTarget'])),
  )
  return calls
}

function renderReport() {
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><ToothReport patientId={7} phone="996555000771" onClose={() => {}} /></QueryClientProvider>)
}

test('«📄 Отчёт о зубах»: зубы цветом, снимки галочками, язык пациента; «Собрать PDF» — снимки, язык и план одним запросом', async () => {
  const calls = backend()
  renderReport()
  const dialog = await screen.findByRole('dialog', { name: 'Отчёт о зубах' })
  const teeth = await within(dialog).findByRole('list', { name: /Зубы в отчёте · 3/ })
  expect(teeth).toHaveTextContent('46 Кариес')
  expect(teeth).toHaveTextContent('21 Под наблюдением')
  expect(dialog).toHaveTextContent('под зубом 36')
  // Язык по умолчанию — пациента
  expect(within(dialog).getByRole('button', { name: 'Кыргызча' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Прицельный 36/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Русский' }))
  await userEvent.click(within(dialog).getByRole('checkbox', { name: /Приложить план лечения/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Собрать PDF' }))
  expect(await within(dialog).findByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
  expect(calls).toContainEqual({ path: 'pdf', body: { fileIds: [11], plan: false, lang: 'ru' } })
})

test('«📤 Отправить пациенту»: отчёт сохраняется в медкарту и открывается окно отправки PDF', async () => {
  const calls = backend()
  renderReport()
  const dialog = await screen.findByRole('dialog', { name: 'Отчёт о зубах' })
  await userEvent.click(await within(dialog).findByRole('button', { name: '📤 Отправить пациенту' }))
  const send = await screen.findByRole('dialog', { name: 'Отправить PDF пациенту' })
  await waitForSlow(() => expect(within(send).getByRole('button', { name: '💬 WhatsApp' })).toBeInTheDocument())
  expect(calls).toContainEqual({ path: 'save', body: { fileIds: [], plan: true, lang: 'ky' } })
})

test('пустая карта и пустой план: подсказки; больше 12 снимков не отметить', async () => {
  const frames = Array.from({ length: MAX_FRAMES + 1 }, (_, i) => ({ id: 100 + i, kind: 'XRAY' as const, caption: `Снимок ${i + 1}`, day: '2026-06-02', teeth: [] }))
  backend({ lang: 'ru', plan: false, teeth: [], frames })
  renderReport()
  const dialog = await screen.findByRole('dialog', { name: 'Отчёт о зубах' })
  expect(await within(dialog).findByText(/все зубы здоровы/)).toBeInTheDocument()
  expect(dialog).toHaveTextContent('План лечения пуст')
  const boxes = within(dialog).getAllByRole('checkbox')
  for (const box of boxes.slice(0, MAX_FRAMES)) await userEvent.click(box)
  expect(boxes[MAX_FRAMES]).toBeDisabled()
  expect(dialog).toHaveTextContent(`Снимки · ${MAX_FRAMES} из ${MAX_FRAMES}`)
})
