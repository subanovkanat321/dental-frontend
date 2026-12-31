import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import type { Schemas } from '../api/client'
import { sheetRoute } from '../test/planSheet'
import { server } from '../test/server'
import { PlanSendSheet } from './PlanSend'

// «📤 Отправить план пациенту» — одно окно: куда, как, одна кнопка. Пациенты и планы — вымышленные.
// Рисование листа (html-to-image + canvas) в jsdom не работает — подменяем готовой «картинкой»
const draw = vi.hoisted(() => vi.fn(async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })))
vi.mock('./sheetImage', () => ({ sheetPng: draw }))

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']

const STEPS: Step[] = [
  { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1 },
  { id: 2, tooth: 36, title: 'Коронка', priceSom: 15000, stage: 2 },
]
const BOTH: Patient = { id: 7, fullName: 'Вымышленный Эмир', phone: '996700000111', telegram: true }

const nav = navigator as unknown as { share?: unknown; canShare?: unknown }

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:sheet')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('open', vi.fn())
})

afterEach(() => {
  delete nav.share
  delete nav.canShare
  vi.unstubAllGlobals()
  draw.mockClear()
})

function backend() {
  const calls: { url: string; body?: unknown }[] = []
  const pdfBytes = () => new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'Content-Type': 'application/pdf' } })
  server.use(
    http.get('*/api/patients/7/teeth', () => HttpResponse.json([])),
    sheetRoute(() => STEPS),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/7/plan/message', () => HttpResponse.json({ text: 'План лечения: этап 1 — каналы', telegram: true })),
    http.post('*/api/patients/7/plan/offers', async ({ request }) => {
      calls.push({ url: 'offers', body: await request.json() })
      return HttpResponse.json({ text: 'Ваш план: https://tish.example/plan#x', url: 'https://tish.example/plan#x' } satisfies Schemas['PlanOffersSent'])
    }),
    http.post('*/api/patients/7/plan/send-image', async ({ request }) => {
      calls.push({ url: 'send-image', body: ((await request.formData()).get('image') as File).type })
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/patients/7/plan/pdf', async ({ request }) => {
      calls.push({ url: 'pdf', body: await request.json() })
      return pdfBytes()
    }),
    http.post('*/api/patients/7/plan/pdf/send', async ({ request }) => {
      calls.push({ url: 'pdf/send', body: await request.json() })
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return calls
}

function open(patient: Patient = BOTH, steps: Step[] = STEPS) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <PlanSendSheet patient={patient} steps={steps} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { dialog: screen.getByRole('dialog', { name: 'Отправить план пациенту' }), onClose }
}

const where = (d: HTMLElement, name: RegExp) => within(d).getByRole('button', { name })
const how = (d: HTMLElement, name: string) => within(d).getByRole('radio', { name })

test('по умолчанию: в боте — Telegram и «ссылкой»; вид листа — только для картинки и PDF; кнопка говорит, что будет', async () => {
  backend()
  const { dialog } = open()
  expect(where(dialog, /^✈️ Telegram$/)).toHaveAttribute('aria-pressed', 'true')
  expect(how(dialog, 'Ссылкой с кнопками «Согласен» / «Есть вопрос»')).toBeChecked()
  expect(within(dialog).getByRole('button', { name: 'Отправить в Telegram ссылкой' })).toBeInTheDocument()
  expect(within(dialog).queryByRole('group', { name: 'Вид плана' })).not.toBeInTheDocument()

  await userEvent.click(how(dialog, 'PDF-файлом'))
  expect(within(dialog).getByRole('group', { name: 'Вид плана' })).toBeInTheDocument()
  expect(within(dialog).getByRole('checkbox', { name: 'С ценами' })).toBeChecked()
  expect(within(dialog).getByRole('button', { name: 'Отправить в Telegram PDF' })).toBeInTheDocument()
  await userEvent.click(where(dialog, /^💬 WhatsApp$/))
  expect(await within(dialog).findByRole('button', { name: 'Отправить в WhatsApp PDF' })).toBeInTheDocument()
  await userEvent.click(how(dialog, 'Картинкой (лист)'))
  expect(await within(dialog).findByRole('button', { name: 'Отправить в WhatsApp картинкой' })).toBeInTheDocument()
  // Ряд «Ещё»: печать, PDF, текст
  expect(within(dialog).getByRole('button', { name: '🖨 Распечатать' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Скопировать текст' })).toBeInTheDocument()
})

test('не в боте — выбран WhatsApp, Telegram недоступен', async () => {
  backend()
  const { dialog } = open({ ...BOTH, telegram: false })
  expect(where(dialog, /^✈️ Telegram$/)).toBeDisabled()
  expect(where(dialog, /^💬 WhatsApp$/)).toHaveAttribute('aria-pressed', 'true')
  expect(within(dialog).getByRole('button', { name: 'Отправить в WhatsApp ссылкой' })).toBeInTheDocument()
})

test('ни бота, ни телефона — подсказка, главной кнопки нет; все этапы сделаны — «ссылкой» недоступно, выбрана картинка', async () => {
  backend()
  const { dialog } = open({ id: 7, fullName: 'Вымышленный Эмир', telegram: false }, STEPS.map((s) => ({ ...s, doneAt: '2026-12-01T05:00:00Z' })))
  expect(within(dialog).getByText(/не в боте и без телефона/)).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: /^Отправить в/ })).not.toBeInTheDocument()
  expect(how(dialog, 'Ссылкой с кнопками «Согласен» / «Есть вопрос»')).toBeDisabled()
  expect(how(dialog, 'Картинкой (лист)')).toBeChecked()
  expect(within(dialog).getByRole('button', { name: '⬇ Скачать PDF' })).toBeInTheDocument()
})

test('«ссылкой» в Telegram — POST …/plan/offers; итог одной строкой', async () => {
  const calls = backend()
  const { dialog } = open()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить в Telegram ссылкой' }))
  expect(await within(dialog).findByRole('status')).toHaveTextContent('План отправлен в Telegram — с кнопками «Согласен» и «Есть вопрос»')
  expect(calls).toEqual([{ url: 'offers', body: expect.objectContaining({ channel: 'TELEGRAM' }) }])
})

test('«картинкой» в Telegram — лист рисуется заранее и уходит multipart PNG на …/plan/send-image', async () => {
  const calls = backend()
  const { dialog } = open()
  await userEvent.click(how(dialog, 'Картинкой (лист)'))
  expect(await within(dialog).findByRole('img', { name: 'Лист картинкой: план лечения' })).toBeInTheDocument()
  expect(draw).toHaveBeenCalledTimes(1)
  // Нарисован тот самый лист: с этапами плана и именем пациента (имя — только на листе)
  expect((draw.mock.calls[0] as unknown as [HTMLElement])[0]).toHaveTextContent('Лечение каналов')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить в Telegram картинкой' }))
  expect(await within(dialog).findByRole('status')).toHaveTextContent('пациенту пришло фото листа')
  expect(calls).toEqual([{ url: 'send-image', body: 'image/png' }])
})

test('«PDF» в Telegram — сервер отправляет сам (…/plan/pdf/send) с видом, ценами, языком, «подробно по зубам» и примечанием', async () => {
  const calls = backend()
  const { dialog } = open()
  await userEvent.click(how(dialog, 'PDF-файлом'))
  await userEvent.click(within(dialog).getByRole('button', { name: 'По зубам' }))
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'С ценами' }))
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'Примечание на листе' }), 'Контроль через месяц')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Подробно по зубам — ещё лист' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Кыргызча' }))
  const body = { view: 'TEETH', prices: false, note: 'Контроль через месяц', details: true, lang: 'ky' }
  await waitFor(() => expect(calls.at(-1)).toEqual({ url: 'pdf', body }), { timeout: 3000 })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить в Telegram PDF' }))
  expect(await within(dialog).findByRole('status')).toHaveTextContent('пациенту пришёл PDF')
  expect(calls.at(-1)).toEqual({ url: 'pdf/send', body })
})

test('iPhone: картинка не вышла — сразу PDF; он загружен заранее, «Поделиться» с первого нажатия', async () => {
  draw.mockRejectedValueOnce(new Error('canvas'))
  const calls = backend()
  const share = vi.fn(async () => {})
  nav.canShare = vi.fn(() => true)
  nav.share = share
  const { dialog } = open({ ...BOTH, telegram: false })
  await userEvent.click(how(dialog, 'Картинкой (лист)'))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Картинка не получилась на этом устройстве — отправим PDF')
  const go = await within(dialog).findByRole('button', { name: 'Отправить в WhatsApp PDF' })
  await waitFor(() => expect(go).toBeEnabled())
  expect(calls.some((c) => c.url === 'pdf')).toBe(true)
  await userEvent.click(go)
  expect(share).toHaveBeenCalledTimes(1)
  const [data] = share.mock.calls[0] as unknown as [{ files: File[] }]
  expect(data.files[0]!.name).toBe('plan-lecheniya.pdf')
  expect(data.files[0]!.type).toBe('application/pdf')
  expect(await within(dialog).findByRole('status')).toHaveTextContent('Готово — PDF отправлен')
})

test('бот не доставил — «Отправить в WhatsApp» той же ссылкой', async () => {
  const calls = backend()
  server.use(http.post('*/api/patients/7/plan/offers', async ({ request }) => {
    const body = await request.json() as Schemas['PlanOffersSendRequest']
    calls.push({ url: 'offers', body })
    return body.channel === 'TELEGRAM'
      ? HttpResponse.json({ status: 409, code: 'not-delivered', detail: 'Не доставлено: пациент мог удалить чат с ботом' }, { status: 409 })
      : HttpResponse.json({ text: 'Ваш план: https://tish.example/plan#x' } satisfies Schemas['PlanOffersSent'])
  }))
  const { dialog } = open()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить в Telegram ссылкой' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Не доставлено')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить в WhatsApp' }))
  expect(await within(dialog).findByRole('status')).toHaveTextContent('Открыли WhatsApp')
  expect(window.open).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent('https://tish.example/plan#x')), '_blank', 'noopener')
})
