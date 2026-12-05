import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']
type Request = Schemas['VisitBundlesRequest']

// Рисование листа (html-to-image + canvas) в jsdom не работает — подменяем готовой «картинкой» PNG
const draw = vi.hoisted(() => vi.fn(async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })))
vi.mock('./sheetImage', () => ({ sheetPng: draw }))

/** Вымышленный пациент; памятка и черновик — как их отдаёт сервер. */
const MEMO = {
  memoId: 3, title: 'После пломбы', body: 'Не ешьте 2 часа.', text: '📋 Памятка после приёма\n\nПосле пломбы\n\nНе ешьте 2 часа.',
  telegram: false, ky: false,
} satisfies Schemas['CareMemosAppointmentMemo']

const DRAFT: Schemas['VisitReportsDraft'] = { text: 'Здравствуйте, Бакыт М.!\n\nСегодня поставили пломбу.', ai: false, aiAvailable: false,
  lang: 'RU', telegram: true }

const STEP = { id: 1, tooth: 26, title: 'Пломба', priceSom: 4000 } as Schemas['TreatmentStepView']

const done = (extra: Partial<Appointment> = {}) => appointment(10, 1, '00:05', 'Бакыт М.',
  { status: 'DONE', version: 1, paidSom: 3000, chargeSom: 3000, serviceName: 'Пломба', ...extra })

function backend(a: Appointment, { who = me, memo = MEMO as Schemas['CareMemosAppointmentMemo'], steps = [STEP], sent }: {
  who?: Me; memo?: Schemas['CareMemosAppointmentMemo']; steps?: Schemas['TreatmentStepView'][]; sent?: Schemas['VisitBundlesSent']
} = {}) {
  const calls: Request[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === a.doctorId ? [a] : [])),
    http.get('*/api/appointments/:id/care-memo', () => HttpResponse.json(memo)),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json(steps)),
    http.post('*/api/appointments/:id/visit-report/draft', () => HttpResponse.json(DRAFT)),
    http.post('*/api/appointments/:id/send-bundle', async ({ request }) => {
      const body = await request.json() as Request
      calls.push(body)
      return HttpResponse.json(sent ?? {
        results: (body.items ?? []).map((item) => ({ item, ok: true })),
        text: body.channel === 'WHATSAPP' ? 'Общий текст для WhatsApp https://tish.kg/doc#x' : undefined,
      })
    }),
  )
  return calls
}

async function block() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.findByRole('region', { name: 'Отправить пациенту' })
}

const box = (b: HTMLElement, name: string | RegExp) => within(b).getByRole('checkbox', { name })

beforeEach(() => {
  vi.stubGlobal('open', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test('галочки по умолчанию: квитанция (была оплата), памятка, план — да; акт — нет; сообщение — когда написано', async () => {
  backend(done())
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  expect(box(b, '🧾 Квитанция')).toBeChecked()
  expect(box(b, '📄 Акт выполненных работ')).not.toBeChecked()
  expect(box(b, '📋 Памятка «После пломбы»')).toBeChecked()
  // Сообщения ещё нет — галочка недоступна, рядом «Написать ▾»
  expect(box(b, '💬 Сообщение от врача')).toBeDisabled()
  // Пациент не в боте — WhatsApp, счётчик — сколько отмечено
  expect(within(b).getByRole('button', { name: 'Отправить в WhatsApp (3)' })).toBeEnabled()
  // Прежних отдельных «📤 Отправить» в карточке нет — только просмотр и печать
  expect(screen.queryByRole('button', { name: /^Отправить: / })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Отправить план пациенту' })).not.toBeInTheDocument()

  await userEvent.click(box(b, '📄 Акт выполненных работ'))
  await userEvent.click(box(b, '🧾 Квитанция'))
  expect(within(b).getByRole('button', { name: 'Отправить в WhatsApp (3)' })).toBeInTheDocument()
})

test('строк нет, если нечего или нельзя: без памятки, без плана, без оплаты; регистратуре — без сообщения врача', async () => {
  const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, fullName: 'Жылдыз' }
  backend(done({ paidSom: undefined, chargeSom: undefined }), { who: reception, memo: { telegram: false, ky: false }, steps: [] })
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(within(b).getByRole('button', { name: '＋ Памятка после процедуры' })).toBeInTheDocument())
  expect(within(b).queryByRole('checkbox')).not.toBeInTheDocument()
  expect(within(b).getByRole('button', { name: 'Отправить в WhatsApp (0)' })).toBeDisabled()
})

test('Telegram: одним нажатием всё отмеченное, порядок — с сервера; итог по каждому пункту и «Отправить ещё»', async () => {
  const a = done({ patient: { id: 10, fullName: 'Бакыт М.', phone: '996555123456', telegram: true } })
  const calls = backend(a, {
    memo: { ...MEMO, telegram: true },
    sent: { results: [{ item: 'REPORT', ok: true }, { item: 'MEMO', ok: true }, { item: 'RECEIPT', ok: true },
      { item: 'PLAN', ok: false, code: 'not-delivered', error: 'Не доставлено: пациент мог удалить чат с ботом' }], auto: false },
  })
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  await userEvent.click(within(b).getByRole('button', { name: /^Написать/ }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Написать самому/ }))
  expect(await within(b).findByRole('textbox', { name: 'Текст сообщения' })).toHaveValue(DRAFT.text)
  expect(box(b, '💬 Сообщение от врача')).toBeChecked()

  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в Telegram (4)' }))
  expect(await within(b).findByRole('status')).toHaveTextContent('Отправлено в Telegram: сообщение врача, памятка, квитанция')
  expect(calls).toEqual([{ channel: 'TELEGRAM', items: ['RECEIPT', 'MEMO', 'REPORT', 'PLAN'], memoId: 3,
    report: { text: DRAFT.text, ai: false, doctorPhone: false } }])
  expect(within(b).getByRole('alert')).toHaveTextContent('Не ушло — план лечения: Не доставлено')
  // Бот не доставил — не дошедшее можно отправить в WhatsApp
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить не дошедшее в WhatsApp' }))
  await waitForSlow(() => expect(calls[1]).toMatchObject({ channel: 'WHATSAPP', items: ['PLAN'] }))

  await userEvent.click(within(screen.getByRole('region', { name: 'Отправить пациенту' })).getByRole('button', { name: 'Отправить ещё' }))
  expect(await screen.findByRole('button', { name: /Отправить в Telegram/ })).toBeInTheDocument()
})

test('WhatsApp: один текст с сервера — открываем чат пациента с ним', async () => {
  const calls = backend(done())
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  expect(b).toHaveTextContent('квитанция, план лечения — ссылками')
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp (3)' }))
  expect(await within(b).findByRole('status')).toHaveTextContent('Открыли WhatsApp одним сообщением: квитанция, памятка, план лечения')
  expect(calls[0]).toMatchObject({ channel: 'WHATSAPP', items: ['RECEIPT', 'MEMO', 'PLAN'], memoId: 3 })
  expect(calls[0]?.report).toBeUndefined()
  const url = decodeURIComponent(String(vi.mocked(window.open).mock.calls[0]?.[0]))
  expect(url).toContain('Общий текст для WhatsApp https://tish.kg/doc#x')
  expect(url).toContain('996555123456')
})

test('WhatsApp клиники подключён и «Отправить пациенту» включено: Tish отправляет сам, квитанция — картинкой листа', async () => {
  const numbered: string[] = []
  server.use(http.post('*/api/appointments/:id/receipt/number', ({ request }) => {
    const kind = new URL(request.url).searchParams.get('kind') as 'RECEIPT' | 'ACT'
    numbered.push(kind)
    return HttpResponse.json({ payments: [], text: 'Квитанция', telegram: false, appointmentId: 10, paidSom: 3000, debtSom: 0, kind, number: 7,
      startAt: '2026-12-05T04:00:00Z', numberedAt: '2026-12-05T05:00:00Z' } satisfies
      Schemas['ReceiptsReceiptView'])
  }))
  const calls = backend(done(), { sent: { results: [{ item: 'RECEIPT', ok: true }, { item: 'MEMO', ok: true }, { item: 'PLAN', ok: true }], auto: true } })
  server.use(http.get('*/api/clinic/whatsapp', () => HttpResponse.json({
    available: true, connected: true, confirmation: true, reminder: true, soon: true, templates: [], recent: [], aiAnswers: false, aiReady: false, embedded: false, coexistence: false, voiceText: false, voiceAvailable: false, auto: ['DOCUMENTS'],
  } satisfies Schemas['WhatsAppAdminClinicView'])))
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(b).toHaveTextContent('Tish отправит сам в WhatsApp с номера клиники: квитанция — картинкой, план лечения — ссылкой'))
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp (3)' }))
  expect(await within(b).findByRole('status')).toHaveTextContent('Отправлено в WhatsApp с номера клиники: квитанция, памятка, план лечения')
  expect(window.open).not.toHaveBeenCalled()
  // Номер выдан, лист нарисован и ушёл в запросе base64 — сервер сам решит: картинкой в окне 24 ч или ссылкой
  expect(numbered).toEqual(['RECEIPT'])
  expect(draw).toHaveBeenCalledOnce()
  expect(calls[0]?.images).toEqual([{ item: 'RECEIPT', png: 'iVBORw==' }])
})

test('памятку можно посмотреть и распечатать без отправки', async () => {
  backend(done())
  renderApp()
  const b = await block()
  await userEvent.click(await within(b).findByRole('button', { name: 'Просмотр: памятка «После пломбы»' }))
  expect(within(b).getByRole('document', { name: 'Предпросмотр: памятка «После пломбы»' }).textContent).toBe(MEMO.text)
  expect(within(b).queryByRole('button', { name: /Отправить пациенту в/ })).not.toBeInTheDocument()
})
