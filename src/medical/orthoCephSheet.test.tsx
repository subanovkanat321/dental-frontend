import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { OrthoCephSection } from './OrthoCeph'

const show = (readOnly = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <OrthoCephSection patientId={7} readOnly={readOnly} />
  </QueryClientProvider>)

beforeEach(() => {
  // jsdom: нет размеров, адресов blob и захвата указателя
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 1000 } as DOMRect)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:trg', revokeObjectURL: () => {} }))
  server.use(http.get('*/api/patients/7/files/5', () => new HttpResponse('img', { headers: { 'Content-Type': 'image/jpeg' } })))
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function loaded(sheet: HTMLElement) {
  const img = await within(sheet).findByAltText('Боковой снимок')
  Object.defineProperty(img, 'naturalWidth', { value: 1000 })
  Object.defineProperty(img, 'naturalHeight', { value: 1200 })
  fireEvent.load(img)
  return within(sheet).getByTestId('ceph-canvas')
}
const tap = (el: HTMLElement, x: number, y: number) => {
  fireEvent(el, new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }))
  fireEvent(el, new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }))
}

test('точки по очереди: подсказка ведёт к следующей, угол появляется сам; сохранили — строка в списке', async () => {
  let items: Schemas['OrthoCephCeph'][] = []
  const sent: Schemas['OrthoCephCephRequest'][] = []
  server.use(
    http.get('*/api/patients/7/files', () => HttpResponse.json([
      { id: 5, kind: 'XRAY', caption: 'ТРГ сбоку', takenOn: '2026-11-01', sizeBytes: 9, canDelete: true, contentType: 'image/jpeg' },
      { id: 6, kind: 'PHOTO', caption: 'Улыбка', sizeBytes: 9, canDelete: true, contentType: 'image/jpeg' },
    ])),
    http.get('*/api/patients/7/ortho/ceph', () => HttpResponse.json({ items } satisfies Schemas['OrthoCephCephs'])),
    http.put('*/api/patients/7/ortho/ceph/5', async ({ request }) => {
      const b = (await request.json()) as Schemas['OrthoCephCephRequest']
      sent.push(b)
      items = [{ fileId: 5, takenOn: '2026-11-01', points: b.points! }]
      return HttpResponse.json({ items } satisfies Schemas['OrthoCephCephs'])
    }),
  )
  const user = userEvent.setup()
  show()
  await user.click(await screen.findByRole('button', { name: '＋ Расчёт ТРГ' }))
  const choose = screen.getByRole('dialog', { name: 'Снимок для расчёта' })
  expect(within(choose).queryByText('Улыбка')).not.toBeInTheDocument()
  await user.click(await within(choose).findByRole('button', { name: /ТРГ сбоку/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Расчёт ТРГ' })
  const canvas = await loaded(sheet)
  expect(within(sheet).getByRole('status')).toHaveTextContent('S — седло')
  tap(canvas, 300, 300)
  expect(within(sheet).getByRole('status')).toHaveTextContent('N — назион')
  tap(canvas, 700, 300)
  await user.click(within(sheet).getByRole('button', { name: 'A — субспинале' }))
  tap(canvas, 700, 700)
  const result = within(sheet).getByRole('region', { name: 'Углы' })
  expect(result).toHaveTextContent('SNAверхняя челюсть кпереди90°80–84°')
  // Поправить стоящую точку: выбрать её и нажать новое место
  await user.click(within(sheet).getByRole('button', { name: 'A — субспинале, стоит' }))
  tap(canvas, 644, 700)
  expect(result).toHaveTextContent('82°')
  await user.click(within(sheet).getByRole('button', { name: 'Сохранить расчёт' }))
  expect(await screen.findByText('SNA 82°')).toBeInTheDocument()
  expect(sent[0]!.points).toEqual({ S: [0.3, 0.3], N: [0.7, 0.3], A: [0.644, 0.7] })
})

test('ассистент смотрит: точки не ставятся, кнопок нет', async () => {
  server.use(http.get('*/api/patients/7/ortho/ceph', () => HttpResponse.json(
    { items: [{ fileId: 5, takenOn: '2026-11-01', points: { S: [0.3, 0.3] } }] } satisfies Schemas['OrthoCephCephs'])))
  show(true)
  await userEvent.click(await screen.findByRole('button', { name: /поставлены не все точки/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Расчёт ТРГ' })
  tap(await loaded(sheet), 700, 300)
  expect(within(sheet).queryByText('N')).not.toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'Сохранить расчёт' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '＋ Расчёт ТРГ' })).not.toBeInTheDocument()
})
