import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { server } from '../test/server'
import { DocPreview } from './DocPreview'
import { PrintSheet } from './PrintSheet'
import { planImage } from './planImage'
import { SheetSend } from './SheetSend'

// Рисование листа (html-to-image + canvas) в jsdom не работает — подменяем готовой «картинкой»
const draw = vi.hoisted(() => vi.fn(async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })))
vi.mock('./sheetImage', () => ({ sheetPng: draw }))

const nav = navigator as unknown as { share?: unknown; canShare?: unknown }

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:sheet')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  delete nav.share
  delete nav.canShare
  delete (window as { Telegram?: unknown }).Telegram
  draw.mockClear()
})

/** Лист — вымышленный пациент. */
function renderSend(props: Partial<Parameters<typeof SheetSend>[0]> = {}) {
  const sheet = document.createElement('article')
  sheet.className = 'print-sheet'
  sheet.textContent = 'План лечения · Айбек Тестовый'
  document.body.appendChild(sheet)
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <SheetSend label="план лечения" image={planImage(7)} sheet={() => sheet} telegram={false} phone="996700000111" onClose={onClose} {...props} />
    </QueryClientProvider>,
  )
  return { sheet, onClose }
}

test('рисует лист и отправляет картинку в бот: multipart PNG на …/plan/send-image', async () => {
  let got: File | null = null
  server.use(http.post('*/api/patients/7/plan/send-image', async ({ request }) => {
    got = (await request.formData()).get('image') as File
    return new HttpResponse(null, { status: 204 })
  }))
  const { sheet } = renderSend({ telegram: true })
  expect(await screen.findByRole('img', { name: 'Лист картинкой: план лечения' })).toHaveAttribute('src', 'blob:sheet')
  expect(draw).toHaveBeenCalledWith(sheet)

  await userEvent.click(screen.getByRole('button', { name: 'В Telegram-бот' }))
  expect(await screen.findByText('Отправлено в Telegram — пациенту пришло фото листа')).toBeInTheDocument()
  expect(got).not.toBeNull()
  expect(got!.type).toBe('image/png')
  expect(got!.size).toBe(4)
})

test('бот не доставил (409) — текст ошибки, «Скачать картинку» остаётся', async () => {
  server.use(http.post('*/api/patients/7/plan/send-image', () => HttpResponse.json(
    { status: 409, code: 'not-delivered', detail: 'Не доставлено: пациент мог удалить чат с ботом. Отправьте в WhatsApp' }, { status: 409 })))
  renderSend({ telegram: true })
  await userEvent.click(await screen.findByRole('button', { name: 'В Telegram-бот' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Не доставлено')
  expect(screen.getByRole('button', { name: '⬇ Скачать картинку' })).toBeInTheDocument()
})

test('телефон умеет «Поделиться» файлом — системное окно с PNG (WhatsApp выбирают там)', async () => {
  const share = vi.fn(async () => {})
  nav.canShare = vi.fn(() => true)
  nav.share = share
  renderSend()
  await userEvent.click(await screen.findByRole('button', { name: 'Поделиться — WhatsApp и др.' }))
  expect(share).toHaveBeenCalledTimes(1)
  const [data] = share.mock.calls[0] as unknown as [{ files: File[] }]
  expect(data.files[0]!.name).toBe('plan-lecheniya.png')
  expect(data.files[0]!.type).toBe('image/png')
  expect(await screen.findByText('Готово — картинка отправлена')).toBeInTheDocument()
  // Пациент не в боте — кнопки бота нет
  expect(screen.queryByRole('button', { name: 'В Telegram-бот' })).not.toBeInTheDocument()
})

test('«Поделиться» закрыли — не ошибка', async () => {
  nav.canShare = vi.fn(() => true)
  nav.share = vi.fn(async () => { throw new DOMException('cancel', 'AbortError') })
  renderSend()
  await userEvent.click(await screen.findByRole('button', { name: 'Поделиться — WhatsApp и др.' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('компьютер без «Поделиться» — «Скачать картинку» и подсказка прикрепить в WhatsApp; PDF — «⬇ Скачать PDF»', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderSend()
  const download = await screen.findByRole('button', { name: '⬇ Скачать картинку' })
  expect(screen.queryByRole('button', { name: /Поделиться/ })).not.toBeInTheDocument()
  // У плана PDF собирает сервер — подсказка про «Сохранить как PDF» не нужна
  expect(screen.getByText(/скачайте её и прикрепите в чате пациента/)).not.toHaveTextContent('Сохранить как PDF')
  expect(await screen.findByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
  await userEvent.click(download)
  expect(click).toHaveBeenCalledTimes(1)
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('plan-lecheniya.png')
  expect(screen.getByRole('status')).toHaveTextContent('Картинка скачана')
  expect(screen.getByRole('button', { name: 'Открыть чат WhatsApp' })).toBeInTheDocument()
  click.mockRestore()
})

test('Telegram (Mini App) без «Поделиться»: скачать нельзя — бот и подсказка открыть Tish в браузере', async () => {
  ;(window as { Telegram?: unknown }).Telegram = { WebApp: { initData: 'query_id=1', HapticFeedback: { notificationOccurred() {} } } }
  renderSend({ telegram: true })
  expect(await screen.findByRole('button', { name: 'В Telegram-бот' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '⬇ Скачать картинку' })).not.toBeInTheDocument()
  expect(screen.getByText(/из Tish в браузере телефона или на компьютере/)).toBeInTheDocument()
})

test('не нарисовалось (лист без PDF) — понятная ошибка и запасные пути: текстом или печать / PDF', async () => {
  draw.mockRejectedValueOnce(new Error('canvas'))
  const onText = vi.fn()
  const onPrint = vi.fn()
  renderSend({ onText, onPrint, image: { fileName: 'kvitanciya.png' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось сделать картинку листа')
  await userEvent.click(screen.getByRole('button', { name: '📤 Отправить текстом' }))
  expect(onText).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать / сохранить PDF' }))
  expect(onPrint).toHaveBeenCalledTimes(1)
})

test('iPhone, 2026-12-10: окно «Отправить листом», открытое вместе с листом печати, — внутри него, поверх листа', async () => {
  // «📄 Листом A4» открывает лист сразу с окном: раньше окно ложилось в body перед листом и было под ним невидимым
  window.print = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PrintSheet title="План лечения" onClose={() => {}} sheetRef={undefined}
        tools={<SheetSend label="план лечения" image={planImage(7)} sheet={() => document.querySelector('.print-sheet')} telegram={false} onClose={() => {}} />}>
        {() => <p>План лечения · Айбек Тестовый</p>}
      </PrintSheet>
    </QueryClientProvider>,
  )
  const dialog = await screen.findByRole('dialog', { name: 'Отправить листом: план лечения' })
  const printRoot = document.querySelector('.print-root')!
  expect(printRoot.contains(dialog)).toBe(true)
  // Поверх листа: окно идёт в слое печати после листа (тот же z-index — выше то, что позже)
  const paper = printRoot.querySelector('.print-sheet')!
  expect(paper.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // Сначала окно с «Готовим…», рисуем после показа
  expect(screen.getByRole('status')).toHaveTextContent('Готовим картинку листа')
  expect(await screen.findByRole('img', { name: 'Лист картинкой: план лечения' })).toBeInTheDocument()
})

test('DocPreview: «📷 Отправить листом» с вкладки «Сообщение» переключает на лист и рисует именно его', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocPreview label="квитанция" text="🧾 Квитанция" telegram={false} phone="996700000111"
        paper={{ render: () => <p>Оплачено: 3 000 сом</p>, image: { fileName: 'kvitanciya.png' } }}
        onTelegram={() => {}} onWhatsapp={() => {}} onPrint={() => {}} />
    </QueryClientProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Отправить листом: квитанция' }))
  expect(screen.getByRole('button', { name: '📄 Лист' })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByRole('img', { name: 'Лист картинкой: квитанция' })).toBeInTheDocument()
  await waitFor(() => expect(draw).toHaveBeenCalledTimes(1))
  const drawn = (draw.mock.calls[0] as unknown as [HTMLElement])[0]
  expect(drawn).toHaveClass('print-sheet')
  expect(drawn).toHaveTextContent('Оплачено: 3 000 сом')
  // У квитанции бота-картинки нет — только скачать
  expect(screen.queryByRole('button', { name: 'В Telegram-бот' })).not.toBeInTheDocument()
})

test('«WhatsApp пациенту»: картинка в буфер обмена и сразу чат по номеру пациента — выбирать контакт не нужно', async () => {
  const write = vi.fn(async () => {})
  vi.stubGlobal('ClipboardItem', class { constructor(readonly items: Record<string, Blob>) {} })
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  renderSend()
  const button = await screen.findByRole('button', { name: 'WhatsApp пациенту' })
  expect(button).toHaveClass('primary')
  await userEvent.click(button)
  expect(write).toHaveBeenCalledTimes(1)
  expect(open.mock.calls[0]![0]).toMatch(/phone=996700000111|wa\.me\/996700000111/)
  expect(await screen.findByRole('status')).toHaveTextContent('Картинка скопирована, чат пациента открыт')
  // «Открыть чат WhatsApp» отдельно не нужен — это и делает главная кнопка
  expect(screen.queryByRole('button', { name: 'Открыть чат WhatsApp' })).not.toBeInTheDocument()
  open.mockRestore()
  vi.unstubAllGlobals()
  if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
  else delete (navigator as { clipboard?: unknown }).clipboard
})

test('план: картинка не вышла — «отправьте PDF», кнопки PDF первыми, «Поделиться PDF» — файл application/pdf', async () => {
  draw.mockRejectedValueOnce(new Error('Долго рисуется'))
  let body: unknown = null
  server.use(http.post('*/api/patients/7/plan/pdf', async ({ request }) => {
    body = await request.json()
    return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'Content-Type': 'application/pdf' } })
  }))
  const share = vi.fn(async () => {})
  nav.canShare = vi.fn(() => true)
  nav.share = share
  renderSend({ onText: vi.fn(), onPrint: vi.fn(), image: planImage(7, { view: 'TEETH', prices: false, note: 'Контроль через месяц' }) })
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось сделать картинку — отправьте PDF')
  const sharePdf = await screen.findByRole('button', { name: '📄 Поделиться PDF' })
  expect(sharePdf).toHaveClass('primary')
  // PDF — раньше «Отправить текстом»
  const text = screen.getByRole('button', { name: '📤 Отправить текстом' })
  expect(sharePdf.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(text).not.toHaveClass('primary')
  // Переключатели листа — в теле запроса, не в адресе
  expect(body).toEqual({ view: 'TEETH', prices: false, note: 'Контроль через месяц' })

  await userEvent.click(sharePdf)
  expect(share).toHaveBeenCalledTimes(1)
  const [data] = share.mock.calls[0] as unknown as [{ files: File[] }]
  expect(data.files[0]!.type).toBe('application/pdf')
  expect(data.files[0]!.name).toBe('plan-lecheniya.pdf')
  expect(await screen.findByText('Готово — PDF отправлен')).toBeInTheDocument()
})

test('план: «📄 PDF в Telegram-бот» — сервер сам отправляет PDF (…/plan/pdf/send), пока картинка ещё рисуется', async () => {
  draw.mockImplementationOnce(() => new Promise<Blob>(() => {}))
  let sent = false
  server.use(http.post('*/api/patients/7/plan/pdf/send', () => {
    sent = true
    return new HttpResponse(null, { status: 204 })
  }))
  renderSend({ telegram: true })
  expect(screen.getByRole('status')).toHaveTextContent('Готовим картинку листа')
  await userEvent.click(await screen.findByRole('button', { name: '📄 PDF в Telegram-бот' }))
  expect(await screen.findByText('Отправлено в Telegram — пациенту пришёл PDF')).toBeInTheDocument()
  expect(sent).toBe(true)
})

test('пациент не в боте — кнопки «PDF в Telegram-бот» нет', async () => {
  renderSend({ telegram: false })
  expect(await screen.findByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '📄 PDF в Telegram-бот' })).not.toBeInTheDocument()
})
