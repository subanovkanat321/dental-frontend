import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { choose } from '../test/select'
import { PhotoProtocolSection } from './PhotoProtocol'
import { shootsOf, type FileView } from './photoProtocol'
import { uploadPatientPhoto } from './uploadPhoto'

vi.mock('./uploadPhoto', () => ({ uploadPatientPhoto: vi.fn() }))

const photo = (id: number, angle: string, takenOn = '2026-11-11'): FileView =>
  ({ id, kind: 'PHOTO', caption: `Фотопротокол: ${angle}`, takenOn, sizeBytes: 9, canDelete: true, contentType: 'image/jpeg' })

const show = (files: FileView[], readOnly = false) => {
  server.use(
    http.get('*/api/patients/7/files', () => HttpResponse.json(files)),
    http.get('*/api/patients/7/files/:id', () => new HttpResponse('img', { headers: { 'Content-Type': 'image/jpeg' } })))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PhotoProtocolSection patientId={7} readOnly={readOnly} />
    </QueryClientProvider>)
}
beforeEach(() => vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:p', revokeObjectURL: () => {} })))
afterEach(() => { vi.unstubAllGlobals(); vi.mocked(uploadPatientPhoto).mockReset() })

test('съёмки: по дням, пересняли в тот же день — последнее; чужие фото и рентген не берём', () => {
  const shoots = shootsOf([photo(1, 'Анфас', '2026-05-01'), photo(2, 'Профиль'), photo(3, 'Профиль'),
    { ...photo(4, 'Анфас'), caption: 'Анфас' }, { ...photo(5, 'Анфас'), kind: 'XRAY' }])
  expect(shoots.map((s) => [s.day, Object.values(s.photos).map((f) => f.id)])).toEqual([['2026-11-11', [3]], ['2026-05-01', [1]]])
})

test('добавили фото в ракурс — оно ушло с подписью ракурса и датой съёмки, счётчик вырос', async () => {
  const files: FileView[] = []
  show(files)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: '＋ Фотопротокол' }))
  const sheet = within(screen.getByRole('dialog', { name: 'Фотопротокол' }))
  expect(sheet.getByRole('status')).toHaveTextContent('Снято 0 из 8')
  vi.mocked(uploadPatientPhoto).mockImplementation(() => { files.push(photo(9, 'Верхняя дуга')); return Promise.resolve(files[0]!) })
  await user.upload(sheet.getByLabelText('Верхняя дуга'), new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
  expect(await sheet.findByText('Снято 1 из 8')).toBeInTheDocument()
  expect(vi.mocked(uploadPatientPhoto).mock.calls[0]![2]).toEqual({ kind: 'PHOTO', caption: 'Фотопротокол: Верхняя дуга', takenOn: '2026-11-11' })
  expect(sheet.getByLabelText('Переснять: Верхняя дуга')).toBeInTheDocument()
  // Одна съёмка — сравнивать не с чем
  expect(sheet.queryByText('Сравнить')).not.toBeInTheDocument()
})

test('сравнение: сразу первая и последняя съёмка, только общие ракурсы', async () => {
  show([photo(1, 'Анфас', '2026-01-10'), photo(2, 'Профиль', '2026-01-10'), photo(3, 'Анфас', '2026-06-10'), photo(4, 'Анфас', '2026-11-01'), photo(5, 'Нижняя дуга', '2026-11-01')])
  const user = userEvent.setup()
  await screen.findByText(/Съёмок 3, первая 10.01.2026/)
  await user.click(screen.getByRole('button', { name: /снято 2 из 8/ }))
  await user.click(screen.getByRole('button', { name: 'Сравнить' }))
  expect(screen.getByRole('region', { name: 'Анфас' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Профиль' })).not.toBeInTheDocument()
  await choose(screen.getByLabelText('Стало'), '10.01.2026')
  expect(screen.getByText('Выберите две разные съёмки.')).toBeInTheDocument()
})

test('ассистент без съёмок раздела не видит', async () => {
  show([], true)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
