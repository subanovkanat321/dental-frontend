import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { PatientFiles } from './PatientFiles'

/**
 * «📤 Отправить все пациенту» (V406 бэкенда): одна кнопка над снимками, в окне — снимки галочками, «Только рентген», в бот
 * альбомом или одной ссылкой (WhatsApp, QR), «Отозвать общую ссылку». Пациент и снимки вымышленные.
 */
const TOKEN = 'b'.repeat(43)
const URL = `https://tish.test/x#${TOKEN}`
const FILES: Schemas['PatientFilesView'][] = [
  { id: 7, kind: 'XRAY', caption: '36 до лечения', takenOn: '2026-11-20', sizeBytes: 3, canDelete: true },
  { id: 8, kind: 'XRAY', caption: 'Панорама', takenOn: '2026-11-20', sizeBytes: 3, canDelete: true },
  { id: 9, kind: 'PHOTO', caption: 'Улыбка', takenOn: '2026-11-19', sizeBytes: 3, canDelete: true },
]

function backend({ telegram = true, bundleUntil, files = FILES, delivered = true }: {
  telegram?: boolean; bundleUntil?: string; files?: Schemas['PatientFilesView'][]; delivered?: boolean
} = {}) {
  const calls: { what: string; ids?: number[] }[] = []
  server.use(
    http.get('*/api/patients/2/files', () => HttpResponse.json(files)),
    http.get('*/api/patients/2/files/send-target', () => HttpResponse.json({ telegram, bundleUntil } satisfies Schemas['FileLinksTarget'])),
    http.get('*/api/patients/2/files/:id', () => new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.post('*/api/patients/2/files/send-all', async ({ request }) => {
      const body = await request.json() as Schemas['FileLinkControllerMany']
      calls.push({ what: 'send', ids: body.fileIds })
      return delivered ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json({ status: 409, code: 'not-delivered', detail: 'Файлы не доставлены' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
    }),
    http.post('*/api/patients/2/files/bundle-link', async ({ request }) => {
      const body = await request.json() as Schemas['FileLinkControllerMany']
      calls.push({ what: 'link', ids: body.fileIds })
      return HttpResponse.json({
        url: URL, text: `🩻 Снимки от врача\n\nСнимки от 20.11.2026 — открыть и скачать:\n${URL}`, expiresAt: '2026-12-27T06:00:00Z',
      } satisfies Schemas['FileLinksLink'])
    }),
    http.delete('*/api/patients/2/files/bundle-link', () => {
      calls.push({ what: 'revoke' })
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/clinic/post-ai', () => HttpResponse.json({ available: false, on: false })),
    http.get('*/api/patients/2/publication-consent', () => HttpResponse.json({} satisfies Schemas['PublicationConsentsView'])),
  )
  return calls
}

function renderFiles(phone?: string) {
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <PatientFiles patientId={2} readOnly={false} phone={phone} />
    </QueryClientProvider>,
  )
}

async function openSheet() {
  await userEvent.click(await screen.findByRole('button', { name: '📤 Отправить все пациенту (3)' }))
  return screen.findByRole('dialog', { name: 'Отправить все пациенту' })
}

test('одного снимка мало — кнопки «Отправить все» нет', async () => {
  backend({ files: FILES.slice(0, 1) })
  renderFiles()
  expect(await screen.findByRole('button', { name: '📤 Отправить пациенту' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Отправить все/ })).not.toBeInTheDocument()
})

test('все отмечены; лишний снять касанием — в Telegram уходят остальные одним запросом', async () => {
  const calls = backend()
  renderFiles()
  const sheet = await openSheet()
  expect(within(sheet).getByText('Что · выбрано 3 из 3')).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Улыбка, 19.11.2026' }))
  expect(within(sheet).getByRole('button', { name: 'Улыбка, 19.11.2026' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(await within(sheet).findByRole('button', { name: 'Отправить в Telegram (2)' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Отправлено в Telegram: 2')
  expect(calls).toEqual([{ what: 'send', ids: [7, 8] }])
})

test('«Только рентген» оставляет снимки, фото снимает; ничего не отмечено — кнопка не нажимается', async () => {
  backend()
  renderFiles()
  const sheet = await openSheet()
  await userEvent.click(within(sheet).getByRole('button', { name: '🩻 Только рентген' }))
  expect(within(sheet).getByText('Что · выбрано 2 из 3')).toBeInTheDocument()
  for (const name of ['36 до лечения, 20.11.2026', 'Панорама, 20.11.2026']) {
    await userEvent.click(within(sheet).getByRole('button', { name }))
  }
  expect(await within(sheet).findByRole('button', { name: 'Отметьте снимки' })).toBeDisabled()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Отметить все' }))
  expect(within(sheet).getByText('Что · выбрано 3 из 3')).toBeInTheDocument()
})

test('бот не доставил — подсказка отправить ссылкой', async () => {
  backend({ delivered: false })
  renderFiles()
  const sheet = await openSheet()
  await userEvent.click(await within(sheet).findByRole('button', { name: 'Отправить в Telegram (3)' }))
  expect(await within(sheet).findByRole('alert')).toHaveTextContent('Отправьте ссылкой или покажите QR')
})

test('без бота: одна ссылка на все в WhatsApp, потом QR', async () => {
  const calls = backend({ telegram: false })
  renderFiles('996700000111')
  const sheet = await openSheet()
  await userEvent.click(await within(sheet).findByRole('button', { name: 'Отправить в WhatsApp ссылкой (3)' }))
  const open = await within(sheet).findByRole('link', { name: '💬 Открыть WhatsApp' })
  expect(decodeURIComponent(open.getAttribute('href') ?? '')).toContain(URL)
  await userEvent.click(within(sheet).getByRole('button', { name: '🔳 Показать QR' }))
  expect(await within(sheet).findByRole('img', { name: 'QR-код снимков: наведите камеру телефона' })).toHaveAttribute('data-link', URL)
  expect(calls).toEqual([{ what: 'link', ids: [7, 8, 9] }])
})

test('есть общая ссылка — «Отозвать общую ссылку» после подтверждения', async () => {
  const calls = backend({ bundleUntil: '2026-12-27T06:00:00Z' })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderFiles()
  const sheet = await openSheet()
  expect(await within(sheet).findByText(/Общая ссылка действует до 27\.12\.2026/)).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Отозвать общую ссылку' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Отозвать общую ссылку'))
  expect(await screen.findByText('Общая ссылка отозвана — больше не откроется')).toBeInTheDocument()
  expect(calls).toEqual([{ what: 'revoke' }])
})
