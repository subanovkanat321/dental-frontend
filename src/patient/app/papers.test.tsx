import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { openAt, patientMe, patientServer } from '../../test/patient'
import { server } from '../../test/server'

/** «Оплаты и документы»: итоги, квитанции, назначения, снимки, договоры и выписка — по вкладкам, а не одной лентой. */
type Papers = Schemas['PatientDocumentsView']
const CLINIC = { clinicId: 1, clinicName: 'Стоматология «Тест»' }

/** Скачивание в тестах: адрес файла и нажатие на ссылку — ненастоящие. */
function fakeDownloads() {
  const { createObjectURL, revokeObjectURL } = URL
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return { click, restore: () => { click.mockRestore(); Object.assign(URL, { createObjectURL, revokeObjectURL }) } }
}

afterEach(() => openAt('/'))

test('оплаты: сколько оплачено и осталось, квитанция текстом; назначения врача и договор — на своих вкладках', async () => {
  openAt('/me#/papers')
  let receiptAsked = 0
  let scanAsked = 0
  patientServer({ me: patientMe({ patientLogin: true }), papers: {
    payments: [
      { appointmentId: 41, startAt: '2026-11-08T06:00:00Z', ...CLINIC, serviceName: 'Лечение кариеса', doctorName: 'Айгерим Садыкова', chargeSom: 12000, paidSom: 4000, debtSom: 8000,
        payments: [{ paidAt: '2026-11-08T06:30:00Z', amountSom: 4000, method: 'CARD' }], receiptNumber: 123 },
      { appointmentId: 40, startAt: '2026-10-01T06:00:00Z', clinicId: 2, clinicName: 'Улыбка Б', serviceName: 'Осмотр', chargeSom: 1500, paidSom: 1500, debtSom: 0, payments: [] },
    ],
    contracts: [
      { id: 7, ...CLINIC, title: 'Договор и согласие', signedOn: '2026-11-08', scanType: 'application/pdf' },
      { id: 8, clinicId: 2, clinicName: 'Улыбка Б', title: 'Договор Б', signedOn: '2026-10-01' },
    ],
    prescriptions: [{ appointmentId: 41, startAt: '2026-11-08T06:00:00Z', ...CLINIC, doctorName: 'Айгерим Садыкова',
      items: [{ drug: 'Тестомицин', dose: '500 мг', how: 'после еды', days: 5 }, { drug: 'Полоскание вымышленное' }] }],
  } })
  server.use(
    http.get('*/api/patient/documents/receipts/41', () => {
      receiptAsked++
      return HttpResponse.json({ text: 'Квитанция № 000123\nОплачено: 4 000 сом\nОсталось оплатить: 8 000 сом' } satisfies Schemas['PatientDocumentsReceipt'])
    }),
    http.get('*/api/patient/documents/contracts/7/scan', () => {
      scanAsked++
      return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
    }),
  )
  const files = fakeDownloads()
  renderApp()
  const tabs = await screen.findByRole('group', { name: 'Оплаты и документы' })
  // Итог по всем клиникам — первым: оплачено 5 500, осталось 8 000
  expect(screen.getByText('5 500 сом')).toBeInTheDocument()
  expect(screen.getByText('8 000 сом')).toBeInTheDocument()
  expect(screen.getByText('Оплачено 4 000 сом')).toBeInTheDocument()
  expect(screen.getByText('осталось 8 000 сом')).toBeInTheDocument()
  expect(screen.getByText('оплачено полностью')).toBeInTheDocument()
  expect(receiptAsked).toBe(0)
  await userEvent.click(screen.getByRole('button', { name: 'Квитанция № 000123' }))
  expect(await screen.findByLabelText('Квитанция')).toHaveTextContent('Осталось оплатить: 8 000 сом')
  expect(receiptAsked).toBe(1)

  // Назначения врача (V369) — как написал врач, только чтение
  await userEvent.click(within(tabs).getByRole('button', { name: /Назначения/ }))
  const rx = screen.getByRole('list', { name: 'Назначения врача' })
  expect(rx).toHaveTextContent('Тестомицин 500 мг')
  expect(rx).toHaveTextContent('после еды · 5 дн.')
  expect(rx).toHaveTextContent('Полоскание вымышленное')
  expect(screen.queryByText('оплачено полностью')).not.toBeInTheDocument()
  // Вкладка — в адресе: обновили страницу — та же вкладка
  await waitFor(() => expect(window.location.hash).toBe('#/papers/rx'))

  await userEvent.click(within(tabs).getByRole('button', { name: /Договоры/ }))
  expect(screen.getByText(/бумажный экземпляр хранится в клинике/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Скачать' }))
  await waitFor(() => expect(files.click).toHaveBeenCalled())
  expect(scanAsked).toBe(1)
  files.restore()
})

test('снимок, который показал врач, — с подписью и кнопкой «Открыть»', async () => {
  openAt('/me#/papers')
  let asked = 0
  patientServer({ papers: { images: [{ id: 9, ...CLINIC, kind: 'XRAY', caption: '36 до лечения', takenOn: '2026-11-08', pdf: false }] }, me: patientMe({ patientLogin: true }) })
  server.use(http.get('*/api/patient/documents/images/9', ({ request }) => {
    if (new URL(request.url).searchParams.get('thumb')) return new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/jpeg' } })
    asked++
    return new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } })
  }))
  const files = fakeDownloads()
  renderApp()
  // Оплат нет — сразу первая непустая вкладка
  expect(await screen.findByRole('heading', { name: '36 до лечения' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Снимки/ })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Открыть' }))
  await waitFor(() => expect(asked).toBe(1))
  expect(files.click).toHaveBeenCalled()
  files.restore()
})

test('своё фото «до и после» на сайте врача: «Снять с сайта» — сразу, без подтверждения', async () => {
  openAt('/me#/papers/images')
  const id = '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10'
  let works: Papers['works'] = [{ id, ...CLINIC, doctorName: 'Айгерим Садыкова', thumbUrl: `/web/works/${id}?thumb=true`, publishedAt: '2026-11-01T06:00:00Z' }]
  let withdrawn = ''
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(
    http.get('*/api/patient/documents', () => HttpResponse.json({ payments: [], contracts: [], prescriptions: [], works } satisfies Papers)),
    http.post('*/api/patient/documents/works/:id/withdraw', ({ params }) => {
      withdrawn = String(params.id)
      works = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp()
  expect(await screen.findByText('Ваше фото «до и после» на сайте врача')).toBeInTheDocument()
  expect(screen.getByText(/Айгерим Садыкова на tish.kg без вашего имени/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Снять с сайта' }))
  expect(await screen.findByText('Фото снято с сайта.')).toBeInTheDocument()
  expect(withdrawn).toBe(id)
  expect(screen.queryByText('Ваше фото «до и после» на сайте врача')).not.toBeInTheDocument()
})

test('документов ещё нет — так и сказано; выписка скачивается на языке приложения', async () => {
  openAt('/me#/papers')
  patientServer({ me: patientMe({ patientLogin: true, lang: 'ky' }) })
  let lang = ''
  server.use(http.get('*/api/patient/documents/extract', ({ request }) => {
    lang = new URL(request.url).searchParams.get('lang') ?? ''
    return new HttpResponse(new Uint8Array([37, 80, 68, 70]), { headers: { 'Content-Type': 'application/pdf' } })
  }))
  const files = fakeDownloads()
  renderApp()
  const extract = await screen.findByRole('region', { name: 'Менин көчүрмөм' })
  expect(screen.queryByRole('group', { name: 'Төлөмдөр жана документтер' })).not.toBeInTheDocument()
  await userEvent.click(within(extract).getByRole('button', { name: 'Көчүрмөнү жүктөө (PDF)' }))
  await waitFor(() => expect(files.click).toHaveBeenCalled())
  expect(lang).toBe('ky')
  files.restore()
})
