import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, openPay, openSend, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { clinicMode } from '../test/whatsapp'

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

/** Подсказка «Приведите друга» по умолчанию — акции у клиники нет. */
const NO_REFERRAL: Schemas['VisitBundlesReferral'] = { on: false, added: false, bot: false }

function backend(a: Appointment, { who = me, memo = MEMO as Schemas['CareMemosAppointmentMemo'], steps = [STEP], sent, referral = NO_REFERRAL, previews = [] }: {
  who?: Me; memo?: Schemas['CareMemosAppointmentMemo']; steps?: Schemas['TreatmentStepView'][]; sent?: Schemas['VisitBundlesSent']
  referral?: Schemas['VisitBundlesReferral']; previews?: Request[]
} = {}) {
  const calls: Request[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === a.doctorId ? [a] : [])),
    http.get('*/api/appointments/:id/care-memo', () => HttpResponse.json(memo)),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json(steps)),
    http.post('*/api/appointments/:id/visit-report/draft', () => HttpResponse.json(DRAFT)),
    http.post('*/api/appointments/:id/send-bundle/preview', async ({ request }) => {
      const body = await request.json() as Request
      const items = body.items ?? []
      if (!body.whatDone && !items.includes('MEMO')) return HttpResponse.json({ parts: 0, stars: false, referral } satisfies Schemas['VisitBundlesPreview'])
      previews.push(body)
      return HttpResponse.json({
        text: `🦷 Улыбка Тест · после приёма 5 декабря\nЗдравствуйте, Бакыт!${body.whatDone && body.whatDone !== 'DOCTOR' ? '\n\n📄 Акт: ‹ссылка появится при отправке›' : ''}${body.receipt ? '\n\n🧾 Квитанция: ‹ссылка появится при отправке›' : ''}`,
        parts: 1, lang: 'RU', stars: body.channel === 'TELEGRAM', separate: body.channel === 'TELEGRAM' && items.includes('PLAN') ? ['PLAN'] : [],
        results: sentItems(body).map((item) => ({ item, ok: true })), referral,
      } satisfies Schemas['VisitBundlesPreview'])
    }),
    http.post('*/api/appointments/:id/send-bundle', async ({ request }) => {
      const body = await request.json() as Request
      calls.push(body)
      return HttpResponse.json(sent ?? {
        results: sentItems(body).map((item) => ({ item, ok: true })),
        text: body.channel === 'WHATSAPP' ? 'Общий текст для WhatsApp https://tish.kg/doc#x' : undefined,
      })
    }),
  )
  return calls
}

/** Что уйдёт по телу запроса — как считает сервер (VisitBundles.items). */
function sentItems(body: Request): NonNullable<Request['items']> {
  const what = body.whatDone
  return [...(what === 'DOCTOR' || what === 'BOTH' ? ['REPORT' as const] : []), ...(what === 'ACT' || what === 'BOTH' ? ['ACT' as const] : []),
    ...(body.items ?? []).filter((i) => i === 'MEMO'), ...(body.receipt ? ['RECEIPT' as const] : []), ...(body.items ?? []).filter((i) => i === 'PLAN')]
}

const whatGroup = (b: HTMLElement) => within(b).getByRole('group', { name: 'Что сделали: что отправить' })
const pick = (b: HTMLElement, name: 'Сообщение врача' | 'Акт' | 'Оба') => userEvent.click(within(whatGroup(b)).getByRole('button', { name }))

async function block() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return openSend()
}

const box = (b: HTMLElement, name: string | RegExp) => within(b).getByRole('checkbox', { name })

beforeEach(() => {
  vi.stubGlobal('open', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test('по умолчанию: «Что сделали» — сообщение врача (акт почти не шлют), квитанция (была оплата), памятка, план', async () => {
  const calls = backend(done())
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  // По умолчанию — «Сообщение врача» (владелец 2026-12-07), даже если его ещё нет: строку не отметить, в ней «✍️ Написать»
  expect(within(whatGroup(b)).getByRole('button', { name: 'Сообщение врача' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(whatGroup(b)).getByRole('button', { name: 'Акт' })).toHaveAttribute('aria-pressed', 'false')
  expect(box(b, 'Что сделали')).toBeDisabled()
  expect(box(b, 'Что сделали')).toHaveAccessibleDescription('сообщение не написано')
  expect(within(b).getByRole('button', { name: /✍️ Написать/ })).toBeInTheDocument()
  expect(within(b).queryByRole('button', { name: 'Просмотр: акт выполненных работ' })).not.toBeInTheDocument()
  expect(within(b).queryByRole('checkbox', { name: '💬 Сообщение от врача' })).not.toBeInTheDocument()
  expect(within(b).queryByRole('group', { name: 'Документ' })).not.toBeInTheDocument()
  expect(box(b, '🧾 Квитанция')).toBeChecked()
  expect(box(b, '🧾 Квитанция')).toHaveAccessibleDescription(/^на 3\s000 сом$/)
  expect(box(b, '📋 Памятка «После пломбы»')).toBeChecked()
  expect(box(b, '📋 Памятка «После пломбы»')).toHaveAccessibleDescription(/После пломбы/)
  expect(await within(b).findByRole('button', { name: 'Просмотр: квитанция' })).toBeInTheDocument()
  // Памятка, квитанция, план
  expect(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 3' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: /^Отправить: / })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Отправить план пациенту' })).not.toBeInTheDocument()

  // Акт — только выбором
  await pick(b, 'Акт')
  expect(box(b, 'Что сделали')).toBeChecked()
  expect(box(b, 'Что сделали')).toHaveAccessibleDescription(/^акт · работы на 3\s000 сом$/)
  expect(await within(b).findByRole('button', { name: 'Просмотр: акт выполненных работ' })).toBeInTheDocument()
  expect(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 4' })).toBeEnabled()
  // Ничего не отмечено — кнопка выключена и говорит, что сделать
  for (const name of ['Что сделали', '🧾 Квитанция', '📋 Памятка «После пломбы»', /План лечения/]) await userEvent.click(box(b, name))
  expect(within(b).getByRole('button', { name: 'Отметьте, что отправить' })).toBeDisabled()
  // Только квитанция — новым телом: receipt, без whatDone
  await userEvent.click(box(b, '🧾 Квитанция'))
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 1' }))
  await waitForSlow(() => expect(calls[0]).toMatchObject({ channel: 'WHATSAPP', items: [], receipt: true }))
  expect(calls[0]?.whatDone).toBeUndefined()
})

test('«Оба» и квитанция: уходит сообщение врача, акт и квитанция; «Что сделали» можно выключить', async () => {
  const calls = backend(done())
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  await pick(b, 'Сообщение врача')
  await userEvent.click(within(b).getByRole('button', { name: /✍️ Написать/ }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Написать самому/ }))
  expect(await within(b).findByRole('textbox', { name: 'Текст сообщения' })).toHaveValue(DRAFT.text)
  expect(within(whatGroup(b)).getByRole('button', { name: 'Сообщение врача' })).toHaveAttribute('aria-pressed', 'true')
  expect(box(b, 'Что сделали')).toHaveAccessibleDescription('Сегодня поставили пломбу.')
  await pick(b, 'Оба')
  expect(box(b, 'Что сделали')).toHaveAccessibleDescription('Сегодня поставили пломбу. + акт')
  expect(within(b).getByRole('button', { name: 'Просмотр: акт выполненных работ' })).toBeInTheDocument()
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 5' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  expect(calls[0]).toMatchObject({ channel: 'WHATSAPP', items: ['MEMO', 'PLAN'], whatDone: 'BOTH', receipt: true,
    report: { text: DRAFT.text, ai: false } })
  expect(await within(b).findByRole('status')).toHaveTextContent('сообщение врача, акт, памятка, квитанция, план лечения')

  await userEvent.click(within(b).getByRole('button', { name: 'Отправить ещё' }))
  await waitForSlow(() => expect(box(b, 'Что сделали')).toBeChecked())
  await pick(b, 'Акт')
  await userEvent.click(box(b, 'Что сделали'))
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 3' }))
  await waitForSlow(() => expect(calls).toHaveLength(2))
  expect(calls[1]).toMatchObject({ items: ['MEMO', 'PLAN'], receipt: true })
  expect(calls[1]?.whatDone).toBeUndefined()
})

test('«🔍 Как увидит пациент» — ровно то, что уйдёт: текст с сервера по тому же телу запроса; «Приведите друга» — подсказкой', async () => {
  const previews: Request[] = []
  const calls = backend(done(), { previews, referral: { on: true, added: false, daysAgo: 12, bot: false } })
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  await pick(b, 'Акт')
  // Приглашение уже уходило 12 дней назад — не добавим, сотрудник видит почему
  expect(await within(b).findByRole('note', { name: 'Приведите друга' }))
    .toHaveTextContent('🎁 Приглашение друга — было 12 дн. назад, не добавим')
  await userEvent.click(within(b).getByRole('button', { name: '🔍 Как увидит пациент' }))
  const view = await within(b).findByRole('region', { name: 'Как увидит пациент' })
  expect(within(view).getByRole('document', { name: 'Сообщение пациенту' }).textContent).toBe('🦷 Улыбка Тест · после приёма 5 декабря\n'
    + 'Здравствуйте, Бакыт!\n\n📄 Акт: ‹ссылка появится при отправке›\n\n🧾 Квитанция: ‹ссылка появится при отправке›')
  expect(previews[0]).toMatchObject({ whatDone: 'ACT', receipt: true })
  // Сняли квитанцию — прежний просмотр уже не про то, что уйдёт: скрыт
  await userEvent.click(box(b, '🧾 Квитанция'))
  expect(within(b).queryByRole('region', { name: 'Как увидит пациент' })).not.toBeInTheDocument()
  await userEvent.click(within(b).getByRole('button', { name: '🔍 Как увидит пациент' }))
  expect(within(await within(b).findByRole('region', { name: 'Как увидит пациент' })).getByRole('document').textContent).not.toContain('🧾')
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 3' }))
  await waitForSlow(() => expect(calls).toHaveLength(1))
  // Тело просмотра = тело отправки (кроме картинок листа)
  expect(previews[1]).toEqual({ ...calls[0], images: undefined })
})

test('«Приведите друга»: будет в конце — так и пишем; в Telegram — предложит бот после оценки', async () => {
  backend(done(), { referral: { on: true, added: true, bot: false } })
  renderApp()
  const b = await block()
  expect(await within(b).findByRole('note', { name: 'Приведите друга' })).toHaveTextContent('🎁 В конце — «Приведите друга»')
})

test('«Приведите друга» в Telegram — бот после оценки ⭐4–5', async () => {
  backend(done({ patient: { id: 10, fullName: 'Бакыт М.', phone: '996555123456', telegram: true } }),
    { memo: { ...MEMO, telegram: true }, referral: { on: true, added: false, bot: true } })
  renderApp()
  const b = await block()
  expect(await within(b).findByRole('note', { name: 'Приведите друга' })).toHaveTextContent('бот предложит после оценки ⭐4–5')
})

test('«Оплачено заранее» (0 сом сегодня) — квитанция тоже отмечена; бесплатно — нет', async () => {
  backend(done({ paidSom: 0, chargeSom: 0, freeReason: 'PREPAID' }))
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, '🧾 Квитанция')).toBeChecked())
  expect(box(b, '🧾 Квитанция')).toHaveAccessibleDescription('оплачено заранее')
})

test('приняли оплату в открытой карточке — квитанция отмечается сама', async () => {
  let current = done({ paidSom: undefined, chargeSom: undefined })
  backend(current)
  server.use(
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.post('*/api/appointments/:id/payment', async ({ request }) => {
      const body = await request.json() as { amountSom: number }
      current = { ...current, paidSom: body.amountSom, paymentMethod: 'CASH' }
      return HttpResponse.json(current)
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const form = await openPay(panel)
  await userEvent.type(within(form).getByLabelText('Сумма, сом'), '4000')
  await userEvent.click(within(form).getByRole('button', { name: /^Сохранить оплату/ }))
  const b = await openSend()
  await waitForSlow(() => expect(box(b, '🧾 Квитанция')).toBeChecked())
  expect(box(b, '🧾 Квитанция')).toHaveAccessibleDescription(/^на 4\s000 сом$/)
})

test('строк нет, если нечего или нельзя: без памятки, без плана, без оплаты; регистратуре — без сообщения врача', async () => {
  const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, fullName: 'Жылдыз' }
  backend(done({ paidSom: undefined, chargeSom: undefined }), { who: reception, memo: { telegram: false, ky: false }, steps: [] })
  renderApp()
  const b = await block()
  // Памятки у услуги нет — строка всё равно есть, с кнопкой «Выбрать»; отметить нечего
  await waitForSlow(() => expect(within(b).getByRole('button', { name: 'Выбрать' })).toBeInTheDocument())
  expect(box(b, '📋 Памятка после процедуры')).toBeDisabled()
  expect(within(b).getAllByRole('checkbox')).toHaveLength(1)
  expect(within(b).getByRole('button', { name: 'Отметьте, что отправить' })).toBeDisabled()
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
  await pick(b, 'Сообщение врача')
  await userEvent.click(within(b).getByRole('button', { name: /✍️ Написать/ }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Написать самому/ }))
  expect(await within(b).findByRole('textbox', { name: 'Текст сообщения' })).toHaveValue(DRAFT.text)
  expect(box(b, 'Что сделали')).toBeChecked()
  // Черновик есть — в подписи первая строка после приветствия, текст сворачивается и раскрывается «Изменить»
  expect(box(b, 'Что сделали')).toHaveAccessibleDescription('Сегодня поставили пломбу.')
  await userEvent.click(within(b).getByRole('button', { name: 'Свернуть' }))
  expect(within(b).queryByRole('textbox', { name: 'Текст сообщения' })).not.toBeInTheDocument()
  await userEvent.click(within(b).getByRole('button', { name: /Изменить/ }))
  expect(within(b).getByRole('textbox', { name: 'Текст сообщения' })).toHaveValue(DRAFT.text)
  expect(b).toHaveTextContent('бот пришлёт в Telegram')

  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в Telegram · 4' }))
  expect(await within(b).findByRole('status')).toHaveTextContent('Отправлено в Telegram: сообщение врача, памятка, квитанция')
  expect(calls).toEqual([{ channel: 'TELEGRAM', items: ['MEMO', 'PLAN'], memoId: 3, whatDone: 'DOCTOR', receipt: true,
    report: { text: DRAFT.text, ai: false, doctorPhone: false } }])
  expect(within(b).getByRole('alert')).toHaveTextContent('Не ушло — план лечения: Не доставлено')
  // Бот не доставил — не дошедшее можно отправить в WhatsApp
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить не дошедшее в WhatsApp' }))
  await waitForSlow(() => expect(calls[1]).toMatchObject({ channel: 'WHATSAPP', items: ['PLAN'], receipt: false }))

  await userEvent.click(within(screen.getByRole('region', { name: 'Отправить пациенту' })).getByRole('button', { name: 'Отправить ещё' }))
  expect(await screen.findByRole('button', { name: /Отправить в Telegram/ })).toBeInTheDocument()
})

test('WhatsApp: один текст с сервера — открываем чат пациента с ним', async () => {
  const calls = backend(done())
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  await pick(b, 'Акт')
  expect(b).toHaveTextContent('акт, квитанция, план лечения — ссылками')
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 4' }))
  expect(await within(b).findByRole('status')).toHaveTextContent('Открыли WhatsApp одним сообщением: акт, памятка, квитанция, план лечения')
  expect(calls[0]).toMatchObject({ channel: 'WHATSAPP', items: ['MEMO', 'PLAN'], memoId: 3, whatDone: 'ACT', receipt: true })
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
    available: true, connected: true, confirmation: true, reminder: true, soon: true, templates: [], recent: [], aiAnswers: false, aiReady: false, embedded: false, coexistence: false, voiceText: false, voiceAvailable: false, tokenInvalid: false, auto: ['DOCUMENTS'], ...clinicMode(true),
  } satisfies Schemas['WhatsAppAdminClinicView'])))
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  // Только квитанция картинкой: «Что сделали» выключили
  await userEvent.click(box(b, 'Что сделали'))
  expect(b).toHaveTextContent('Tish отправит сам в WhatsApp с номера клиники: квитанция — картинкой, план лечения — ссылкой')
  await userEvent.click(within(b).getByRole('button', { name: 'Отправить в WhatsApp · 3' }))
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

test('квитанция и акт: «Просмотр» в строке документа открывает выбранный, печать — в просмотре', async () => {
  const asked: string[] = []
  backend(done())
  server.use(http.get('*/api/appointments/:id/receipt', ({ request }) => {
    const kind = (new URL(request.url).searchParams.get('kind') ?? 'RECEIPT') as 'RECEIPT' | 'ACT'
    asked.push(kind)
    return HttpResponse.json({ payments: [], text: kind === 'ACT' ? 'Акт текст' : 'Квитанция текст', telegram: false, appointmentId: 10,
      paidSom: 3000, debtSom: 0, kind, startAt: '2026-12-05T04:00:00Z' } satisfies Schemas['ReceiptsReceiptView'])
  }), http.post('*/api/appointments/:id/receipt/number', ({ request }) => {
    const kind = (new URL(request.url).searchParams.get('kind') ?? 'RECEIPT') as 'RECEIPT' | 'ACT'
    return HttpResponse.json({ payments: [], text: kind === 'ACT' ? 'Акт текст' : 'Квитанция текст', telegram: false, appointmentId: 10,
      paidSom: 3000, debtSom: 0, kind, number: 5, startAt: '2026-12-05T04:00:00Z' } satisfies Schemas['ReceiptsReceiptView'])
  }))
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(whatGroup(b)).toBeInTheDocument())
  await pick(b, 'Акт')
  expect(await within(b).findByRole('button', { name: 'Просмотр: квитанция' })).toBeInTheDocument()
  await userEvent.click(await within(b).findByRole('button', { name: 'Просмотр: акт выполненных работ' }))
  const act = await within(b).findByRole('region', { name: 'Просмотр: акт выполненных работ' })
  expect(within(act).getByRole('button', { name: 'Печать: акт выполненных работ' })).toBeInTheDocument()
  // «Сообщение врача» — акта в строке нет, квитанция — своей строкой
  await pick(b, 'Сообщение врача')
  expect(within(b).queryByRole('button', { name: 'Просмотр: акт выполненных работ' })).not.toBeInTheDocument()
  expect(within(b).getByRole('button', { name: 'Просмотр: квитанция' })).toBeInTheDocument()
  expect(asked).toEqual(expect.arrayContaining(['RECEIPT', 'ACT']))
})

test('строка плана «Как отправить…» открывает то же окно, что в медкарте; «Куда» — выбор, если пациент и в боте, и с телефоном', async () => {
  const a = done({ patient: { id: 10, fullName: 'Бакыт М.', phone: '996555123456', telegram: true } })
  const calls = backend(a, { memo: { ...MEMO, telegram: true } })
  server.use(
    http.get('*/api/patients/10/plan/message', () => HttpResponse.json({ text: 'План лечения', telegram: true })),
    http.get('*/api/patients/10/plan/offers', () => HttpResponse.json([])),
  )
  renderApp()
  const b = await block()
  await waitForSlow(() => expect(box(b, /План лечения/)).toBeChecked())
  // «Куда»: Telegram по умолчанию, можно WhatsApp — кнопка говорит, куда уйдёт
  expect(within(b).getByRole('button', { name: '✈️ Telegram' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(b).getByRole('button', { name: '💬 WhatsApp' }))
  expect(within(b).getByRole('button', { name: /^Отправить в WhatsApp · \d$/ })).toBeInTheDocument()
  expect(within(b).queryByRole('button', { name: 'или в WhatsApp' })).not.toBeInTheDocument()

  await userEvent.click(within(b).getByRole('button', { name: 'Как отправить план…' }))
  const sheet = await screen.findByRole('dialog', { name: 'Отправить план пациенту' })
  expect(within(sheet).getByRole('radio', { name: 'Ссылкой с кнопками «Согласен» / «Есть вопрос»' })).toBeChecked()
  expect(within(sheet).getByRole('radio', { name: 'Картинкой (лист)' })).toBeInTheDocument()
  expect(within(sheet).getByRole('radio', { name: 'PDF-файлом' })).toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Отправить в Telegram ссылкой' })).toBeInTheDocument()
  expect(calls).toEqual([])
})

test('после приёма «Отправить пациенту» — одна строка со статусом; нажатие раскрывает и сворачивает блок (2026-12-11)', async () => {
  backend(done())
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const head = await screen.findByRole('button', { name: /^Отправить пациенту/ })
  expect(head).toHaveAttribute('aria-expanded', 'false')
  expect(head).toHaveTextContent('ещё не отправляли')
  const region = screen.getByRole('region', { name: 'Отправить пациенту' })
  expect(within(region).queryByRole('group', { name: 'Что сделали: что отправить' })).toBeNull()
  await userEvent.click(head)
  expect(within(region).getByRole('group', { name: 'Что сделали: что отправить' })).toBeInTheDocument()
  const collapse = within(region).getByRole('button', { name: /^Отправить пациенту/ })
  expect(collapse).toHaveAttribute('aria-expanded', 'true')
  await userEvent.click(collapse)
  expect(within(screen.getByRole('region', { name: 'Отправить пациенту' })).queryByRole('group', { name: 'Что сделали: что отправить' })).toBeNull()
})
