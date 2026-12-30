import { QueryClientProvider } from '@tanstack/react-query'
import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { PatientFiles } from './PatientFiles'

/**
 * «Снимки и фото»: загрузка. Телефон — «📷 Снять» и «🖼 Из галереи / файлов» (layout/PhotoPick); компьютер — «Выбрать файлы» и перетаскивание.
 * Пациент вымышленный, «фото» — байты-заглушки: сжатие (`resizePhoto`) подменено.
 */
vi.mock('./thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

function touchScreen(touch: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: touch && query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {}, onchange: null,
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
}
afterEach(() => vi.unstubAllGlobals())

function backend() {
  const sent: { kind: FormDataEntryValue | null; name: string; thumb?: boolean }[] = []
  server.use(
    http.get('*/api/patients/2/files', () => HttpResponse.json([] satisfies Schemas['PatientFilesView'][])),
    http.post('*/api/patients/2/files', async ({ request }) => {
      const form = await request.formData()
      sent.push({ kind: form.get('kind'), name: (form.get('file') as File).name, thumb: form.has('thumb') })
      return HttpResponse.json({ id: 99, kind: 'XRAY', canDelete: true, sizeBytes: 3 } satisfies Schemas['PatientFilesView'], { status: 201 })
    }),
    http.get('*/api/clinic/post-ai', () => HttpResponse.json({ available: false, on: false })),
    http.get('*/api/patients/2/publication-consent', () => HttpResponse.json({} satisfies Schemas['PublicationConsentsView'])),
  )
  return sent
}

function renderFiles() {
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <PatientFiles patientId={2} readOnly={false} />
    </QueryClientProvider>,
  )
  return screen.getByRole('region', { name: 'Снимки и фото' })
}

const photo = (name = 'snimok.jpg', type = 'image/jpeg') => new File([new Uint8Array([1, 2, 3])], name, { type })

test('телефон: две кнопки по-русски — «📷 Снять» сразу камерой, «🖼 Из галереи / файлов» — несколько фото и PDF; без «перетащите»', async () => {
  touchScreen(true)
  const sent = backend()
  const block = renderFiles()

  const camera = within(block).getByLabelText('Сфотографировать снимок')
  expect(camera).toHaveAttribute('accept', 'image/*')
  expect(camera).toHaveAttribute('capture', 'environment')
  expect(camera).not.toHaveAttribute('multiple')
  const gallery = within(block).getByLabelText('Файлы снимков')
  // Сервер берёт картинки и PDF (V353 бэкенда) — PDF в «Из галереи / файлов», не в камере
  expect(gallery.getAttribute('accept')).toContain('image/jpeg')
  expect(gallery.getAttribute('accept')).toContain('application/pdf')
  expect(gallery).not.toHaveAttribute('capture')
  expect(gallery).toHaveAttribute('multiple')
  expect(within(block).getByText('📷 Снять')).toBeInTheDocument()
  expect(within(block).getByText('🖼 Из галереи / файлов')).toBeInTheDocument()
  // Бывшие три кнопки «Камера / Галерея / Файл» — двумя; на телефоне перетаскивать нечего
  expect(within(block).queryByText('🖼 Галерея')).toBeNull()
  expect(within(block).queryByText(/перетащите/)).toBeNull()

  await userEvent.upload(camera, photo('kamera.jpg'))
  await waitFor(() => expect(sent).toHaveLength(1))
  await userEvent.upload(gallery, [photo('a.jpg'), photo('b.png', 'image/png')])
  await waitFor(() => expect(sent).toHaveLength(3))
  expect(sent.every((s) => s.kind === 'XRAY')).toBe(true)
  expect(await within(block).findByRole('status')).toHaveTextContent('Загружено: 2')
})

test('компьютер: без «Камеры» — одна кнопка «Выбрать файлы» и перетаскивание на блок', async () => {
  touchScreen(false)
  const sent = backend()
  const block = renderFiles()

  expect(within(block).queryByLabelText('Сфотографировать снимок')).not.toBeInTheDocument()
  expect(within(block).getByText('📎 Выбрать файлы')).toBeInTheDocument()
  expect(within(block).getByText('или перетащите снимки и PDF сюда')).toBeInTheDocument()

  await userEvent.upload(within(block).getByLabelText('Файлы снимков'), photo('s-kompyutera.jpg'))
  await waitFor(() => expect(sent).toHaveLength(1))

  // Перетащили два снимка и Word: Word сервер не примет — уходят только картинки (PDF — принимает, отдельный тест)
  const files = [photo('pano.jpg'), photo('kt.png', 'image/png'), new File(['PK'], 'zakl.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })]
  const dataTransfer = { types: ['Files'], files, dropEffect: 'none' }
  const over = createEvent.dragOver(block)
  Object.defineProperty(over, 'dataTransfer', { value: dataTransfer })
  fireEvent(block, over)
  expect(over.defaultPrevented).toBe(true)
  expect(block).toHaveClass('drop-over')
  fireEvent.drop(block, { dataTransfer })
  expect(block).not.toHaveClass('drop-over')
  await waitFor(() => expect(sent).toHaveLength(3))
  expect(sent.slice(1).map((s) => s.kind)).toEqual(['XRAY', 'XRAY'])
  expect(await within(block).findByRole('status')).toHaveTextContent('Загружено: 2')

  // Один Word — ничего не уходит, подсказка
  fireEvent.drop(block, { dataTransfer: { types: ['Files'], files: [files[2]] } })
  expect(await within(block).findByRole('status')).toHaveTextContent('Нужна картинка')
  expect(sent).toHaveLength(3)
})

test('PDF: как есть, без миниатюры; «Фото зубов» для PDF — «Документ»; в списке — значок «PDF»', async () => {
  touchScreen(false)
  const sent = backend()
  server.use(http.get('*/api/patients/2/files', () => HttpResponse.json([
    { id: 7, kind: 'OTHER', caption: 'Заключение КТ', canDelete: true, sizeBytes: 3, contentType: 'application/pdf' },
  ] satisfies Schemas['PatientFilesView'][])))
  const block = renderFiles()
  expect(await within(block).findByRole('button', { name: 'Открыть PDF в новой вкладке: Заключение КТ' })).toHaveTextContent('PDF')
  // PDF тоже отправляют пациенту: в бот файлом, по ссылке — «Открыть PDF»
  expect(within(block).getByRole('button', { name: /Отправить пациенту/ })).toBeInTheDocument()

  await userEvent.click(within(block).getByRole('button', { name: '📷 Фото зубов' }))
  await userEvent.upload(within(block).getByLabelText('Файлы снимков'), photo('kt.pdf', 'application/pdf'))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ kind: 'OTHER', thumb: false })
})

test('«Удалить» — не под «📤 Отправить пациенту», а в «⋯» у подписи снимка, с подтверждением (UX-проход 2026-12-11)', async () => {
  touchScreen(false)
  const deleted: string[] = []
  backend()
  server.use(
    http.get('*/api/patients/2/files', () => HttpResponse.json([
      { id: 5, kind: 'XRAY', caption: 'Панорама', canDelete: true, sizeBytes: 3 },
      { id: 6, kind: 'PHOTO', caption: 'Улыбка', canDelete: false, sizeBytes: 3 },
    ] satisfies Schemas['PatientFilesView'][])),
    http.get('*/api/patients/2/files/:id', () => new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.delete('*/api/patients/2/files/:id', ({ params }) => { deleted.push(String(params.id)); return new HttpResponse(null, { status: 204 }) }),
  )
  const block = renderFiles()
  await within(block).findByText('Панорама')
  expect(within(block).getAllByRole('button', { name: '📤 Отправить пациенту' })).toHaveLength(2)
  expect(within(block).queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument()
  // Нет права удалить — нет и «⋯»
  expect(within(block).queryByRole('button', { name: 'Ещё: Улыбка' })).not.toBeInTheDocument()

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await userEvent.click(within(block).getByRole('button', { name: 'Ещё: Панорама' }))
  await userEvent.click(screen.getByRole('menuitem', { name: /Удалить снимок/ }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Удалить снимок?'))
  expect(deleted).toEqual([])

  confirm.mockReturnValue(true)
  await userEvent.click(within(block).getByRole('button', { name: 'Ещё: Панорама' }))
  await userEvent.click(screen.getByRole('menuitem', { name: /Удалить снимок/ }))
  await waitFor(() => expect(deleted).toEqual(['5']))
})

test('загрузили «Рентген» — сразу вопрос о журнале, вид одним нажатием; «Фото зубов» — без вопроса', async () => {
  touchScreen(false)
  backend()
  const posted: unknown[] = []
  const presets = [{ kind: 'INTRAORAL', title: 'Прицельный снимок', doseUsv: 8, estimated: true, device: '' }] satisfies Schemas['XrayLogPreset'][]
  let log: Schemas['XrayLogPatientLog'] = { exams: [], yearUsv: 0, yearShots: 0, yearEstimated: false, presets }
  server.use(
    http.get('*/api/patients/2/xrays', () => HttpResponse.json(log)),
    http.post('*/api/patients/2/xrays', async ({ request }) => {
      posted.push(await request.json())
      log = { ...log, exams: [{ id: 1, kind: 'INTRAORAL', doneOn: '2026-11-11', area: '', shots: 1, doseUsv: 8, totalUsv: 8, estimated: true, device: '', note: '',
        createdName: 'Врач', fileIds: [99], outside: false, canEdit: true }] }
      return HttpResponse.json(log, { status: 201 })
    }),
  )
  const block = renderFiles()
  await userEvent.click(within(block).getByRole('button', { name: '📷 Фото зубов' }))
  await userEvent.upload(within(block).getByLabelText('Файлы снимков'), photo())
  await within(block).findByText('Загружено: 1')
  expect(within(block).queryByRole('group', { name: 'Запись в журнал рентгена' })).toBeNull()

  await userEvent.click(within(block).getByRole('button', { name: '🩻 Рентген' }))
  await userEvent.upload(within(block).getByLabelText('Файлы снимков'), photo())
  const ask = await within(block).findByRole('group', { name: 'Запись в журнал рентгена' })
  await userEvent.click(within(ask).getByRole('button', { name: 'Прицельный' }))
  expect(await within(block).findByText(/В журнале: Прицельный · ≈ 8 мкЗв/)).toBeInTheDocument()
  expect(posted).toEqual([expect.objectContaining({ kind: 'INTRAORAL', shots: 1, fileIds: [99] })])
})
