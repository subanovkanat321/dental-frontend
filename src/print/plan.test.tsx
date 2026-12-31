import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, medTab, openMedicalTab } from '../test/fixtures'
import { sheetRoute } from '../test/planSheet'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Me = Schemas['BookingViewsMe']
type Step = Schemas['TreatmentStepView']

/** Лист плана (GET …/plan/sheet) собирает сервер, суммы и подписи — его дело (PlanSheetMakerTests); здесь — что напечатано из него. */
const DASTAN = { id: 2, name: 'Дастан Т.', specialty: 'Терапевт', role: 'Ведёт этап 1' }
const AIGERIM = { id: 1, name: 'Айгерим Садыкова', specialty: 'Ортопед', experience: 'опыт 12 лет', role: 'Ведёт этап 2' }

/** Открыть «🖨 План лечения» и дождаться листа. */
async function openPaper() {
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const dialog = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  await within(dialog).findByRole('heading', { name: 'План лечения', level: 1 })
  return dialog
}

const PLAN = [
  { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1 },
  { id: 2, title: 'Профчистка', priceSom: 2500, doneAt: '2026-10-20T05:00:00Z', stage: 1 },
] satisfies Schemas['TreatmentStepView'][]

/** Вымышленный пациент с планом лечения; у ассистента сервер присылает план без цен. */
function backend(who: Me, telegram: boolean) {
  const sent: string[] = []
  const plan = who.assistantOf?.length ? PLAN.map((s) => ({ ...s, priceSom: undefined })) : PLAN
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(plan)),
    sheetRoute(() => plan, { doctors: [AIGERIM] }),
    http.get('*/api/patients/2/plan/message', () => HttpResponse.json(
      { text: '🦷 План лечения\n\n1. Зуб 36 — Лечение каналов', telegram } satisfies Schemas['PatientMessage'])),
    http.post('*/api/patients/2/plan/send', () => {
      sent.push('send')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return sent
}

async function openMedical() {
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  await openMedicalTab()
  await screen.findByRole('heading', { name: 'Медкарта · Айгуль Т.' })
  await medTab('План лечения')
}

beforeEach(() => {
  vi.spyOn(window, 'print').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  window.location.hash = ''
})

test('план лечения на печать: пациент, врач, цели, этапы с ценой, сделанное, итог, подписи, примечание', async () => {
  backend(me, true)
  server.use(sheetRoute(() => PLAN, { doctors: [AIGERIM], goals: ['Вылечить 1 зуб и сохранить его'], summary: '1 зуб · 1 этап · 1 процедура' }))
  await openMedical()
  const sheet = await openPaper()
  expect(sheet).toHaveTextContent('Айгуль Т.')
  expect(sheet).toHaveTextContent('1 зуб · 1 этап · 1 процедура')
  expect(within(sheet).getByRole('region', { name: 'Вас лечит' })).toHaveTextContent('Айгерим СадыковаОртопед · опыт 12 лет')
  expect(within(sheet).getByRole('region', { name: 'Над чем работаем' })).toHaveTextContent('Вылечить 1 зуб и сохранить его')
  const stages = within(sheet).getByRole('region', { name: 'Лечение по этапам' })
  expect(stages).toHaveTextContent(/Лечение каналов\s*368\s000 сом/)
  expect(stages).toHaveTextContent(/Профчистка\s*сделано 20\.10\.2026/)
  expect(within(sheet).getByRole('region', { name: 'Итого' })).toHaveTextContent(/Итого 10\s500 сомОсталось: 8\s000 сом/)
  // Врач в плане один — расшифровка его подписи готова, дата сегодняшняя: вписывать руками не нужно
  expect(sheet).toHaveTextContent('ВрачАйгерим Садыкова')
  expect(sheet).toHaveTextContent('ПациентАйгуль Т.')
  expect(sheet).toHaveTextContent('План может меняться по результатам лечения. Цены — на дату плана. С планом лечения и его стоимостью ознакомлен(а), согласен(на).')
  await userEvent.type(within(sheet).getByLabelText('Примечание на листе'), 'Следующий визит через неделю')
  expect(sheet).toHaveTextContent('Примечание: Следующий визит через неделю')
  await waitForSlow(() => expect(window.print).toHaveBeenCalled())
})

test('лист плана не загрузился — говорим об этом, а печать не открываем', async () => {
  backend(me, true)
  server.use(http.get('*/api/patients/2/plan/sheet', () => HttpResponse.json({ status: 409, detail: 'План пуст — добавьте процедуры' }, { status: 409 })))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(await within(sheet).findByRole('alert')).toHaveTextContent('Лист не загрузился: План пуст — добавьте процедуры')
  await new Promise((r) => setTimeout(r, 400))
  expect(window.print).not.toHaveBeenCalled()
})

test('язык листа — весь лист по-кыргызски; «Подробно по зубам» — ещё лист: сейчас → после, шаги словами, цена', async () => {
  backend(me, true)
  const asked: string[] = []
  server.use(
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([{ number: 36, state: 'CARIES' }] satisfies Schemas['ToothView'][])),
    sheetRoute(() => PLAN, { doctors: [AIGERIM] }, asked),
  )
  await openMedical()
  const sheet = await openPaper()
  expect(asked).toEqual(['STAGES true ru'])
  // По умолчанию — только лист плана: он старается уместиться на одну страницу
  expect(within(sheet).queryByRole('region', { name: 'Что сделаем с каждым зубом' })).toBeNull()
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Подробно по зубам — ещё лист' }))
  const cards = within(sheet).getByRole('region', { name: 'Что сделаем с каждым зубом' })
  expect(cards).toHaveTextContent('Зуб 36 — первый моляр')
  await waitForSlow(() => expect(cards).toHaveTextContent('Сейчас кариес — бактерии разрушают зуб'))
  expect(cards).not.toHaveTextContent('Сейчас: кариес')
  expect(cards).toHaveTextContent('Уберём кариес и очистим зуб')
  expect(cards).toHaveTextContent('Очистим каналы и запломбируем')
  // Сделанная профчистка — в плане, но не в карточках: карточки про то, что впереди
  expect(cards).not.toHaveTextContent('Профчистка')

  await userEvent.click(within(sheet).getByRole('button', { name: 'Кыргызча' }))
  expect(await within(sheet).findByRole('heading', { name: 'Дарылоо планы', level: 1 })).toBeInTheDocument()
  expect(asked.at(-1)).toBe('STAGES true ky')
  expect(within(sheet).getByRole('region', { name: 'Дарылоо этаптары' })).toHaveTextContent('Лечение каналов')
  const ky = within(sheet).getByRole('region', { name: 'Ар бир тиш менен эмне кылабыз' })
  expect(ky).toHaveTextContent('36-тиш')
  expect(ky).toHaveTextContent('Кариести алып, тишти тазалайбыз')
  expect(sheet).toHaveTextContent('БейтапАйгуль Т.')
})

test('«🖨 План лечения»: этапы с итогом за этап и полосками оплаты, осталось, долг, дата рождения, запись с QR-кодом', async () => {
  backend(me, false)
  const steps: Step[] = [
    { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1 },
    { id: 2, title: 'Профчистка', priceSom: 2500, stage: 1, doneAt: '2026-10-20T05:00:00Z' },
    { id: 3, tooth: 36, title: 'Коронка', priceSom: 15000, stage: 2 },
  ]
  server.use(
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', birthDate: '1990-03-14' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(steps)),
    sheetRoute(() => steps, (sheet) => ({
      money: { ...sheet.money!, debtSom: 1500 },
      next: { stage: 1, invite: 'Запишитесь на этап 1: Лечение зубов', facts: '1–2 визита', phone: '996700000111', bookUrl: 'https://tish.example/c/test#book' },
      faq: [{ question: 'Будет больно?', answer: 'Лечим под анестезией.' }],
      care: [{ title: 'После лечения каналов', can: ['мягкая еда'], cannot: ['твёрдое на этой стороне'] }],
    })),
  )
  await openMedical()
  const sheet = await openPaper()
  expect(sheet).toHaveTextContent('Дата рождения 14.03.1990')
  const stages = within(sheet).getByRole('region', { name: 'Лечение по этапам' })
  expect(stages).toHaveTextContent(/1Этап 18\s000 сом.*2Этап 215\s000 сом.*Коронка\s*3615\s000 сом/)
  const total = within(sheet).getByRole('region', { name: 'Итого' })
  expect(total).toHaveTextContent(/Оплата по этапам1 · 8\s0002 · 15\s000/)
  expect(total).toHaveTextContent(/Итого 25\s500 сомОсталось: 23\s000 сом/)
  expect(total).toHaveTextContent(/Осталось оплатить за проведённое лечение: 1\s500 сом/)
  expect(within(sheet).getByRole('region', { name: 'Частые вопросы' })).toHaveTextContent('Будет больно?Лечим под анестезией.')
  expect(within(sheet).getByRole('region', { name: 'После лечения каналов' })).toHaveTextContent('Нельзя: твёрдое на этой стороне')
  const next = within(sheet).getByRole('region', { name: 'Следующий шаг' })
  expect(next).toHaveTextContent('Запишитесь на этап 1: Лечение зубов')
  expect(next).toHaveTextContent('+996 700 000 111')
  expect(await within(next).findByRole('img', { name: 'Наведите камеру на код — откроется запись' })).toBeInTheDocument()
  expect(sheet).toHaveTextContent(/Дата: \d{1,2}\.\d{2}\.\d{4}|Дата: \d{1,2} [а-яё]+ \d{4}/)
})

// Врач и админ отправляют план с ценами и «Согласен» (planOffer.test.tsx); у ассистента — прежний текст без цен
test('ассистент — «📤 Отправить пациенту» в Telegram', async () => {
  const sent = backend({ ...me, admin: false, doctorId: undefined, fullName: 'Асель', assistantOf: [1] }, true)
  await openMedical()
  // Просмотр → Отправить: сначала текст, как он придёт
  await userEvent.click(await screen.findByRole('button', { name: 'Просмотр: план лечения' }))
  expect(await screen.findByRole('document', { name: 'Предпросмотр: план лечения' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Отправить пациенту в Telegram: план лечения' }))
  expect(await screen.findByText('Отправлено в Telegram')).toBeInTheDocument()
  expect(sent).toEqual(['send'])
})

test('ассистент печатает план без цен', async () => {
  backend({ ...me, admin: false, doctorId: undefined, fullName: 'Асель', assistantOf: [1] }, false)
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Просмотр: план лечения' }))
  const sheet = await openPaper()
  expect(within(sheet).getByRole('region', { name: 'Лечение по этапам' })).toHaveTextContent('Лечение каналов')
  expect(sheet).not.toHaveTextContent('сом')
  // Цен нет — нечего и включать; согласие — без слов о стоимости
  expect(within(sheet).queryByRole('checkbox', { name: 'С ценами' })).not.toBeInTheDocument()
  expect(sheet).toHaveTextContent('С планом лечения ознакомлен(а), согласен(на).')
})

test('история визитов: «📋 Памятка и квитанция» у состоявшегося приёма', async () => {
  backend(me, false)
  const visit = { id: 9, doctorId: 1, startAt: '2026-10-20T04:00:00Z', endAt: '2026-10-20T04:30:00Z', status: 'DONE', version: 1,
    paidSom: 1500, serviceName: 'Профчистка', patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false }, source: 'DOCTOR', debtSom: 0, firstVisit: false, chairManual: false, lockedForDoctors: false } satisfies Schemas['AppointmentView']
  server.use(
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [visit],
    })),
    http.get('*/api/appointments/9/care-memo', () => HttpResponse.json(
      { memoId: 4, title: 'После чистки', body: '• 2 часа не ешьте.', text: 'Памятка', telegram: false, ky: false } satisfies Schemas['CareMemosAppointmentMemo'])),
  )
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  const card = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  await userEvent.click(within(card).getByRole('button', { name: 'Памятка и квитанция' }))
  expect(await within(card).findByText('После чистки')).toBeInTheDocument()
  expect(await within(card).findByRole('button', { name: '🧾 Квитанция' })).toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: 'Просмотр: памятка «После чистки»' }))
  expect(within(card).getByRole('button', { name: 'Отправить пациенту в WhatsApp: памятка «После чистки»' })).toBeEnabled()
})

// «📷 Отправить листом» (сам рисунок и отправка — sheetSend.test.tsx): кнопка на листе плана и на вкладке «📄 Лист»
test('Telegram (Mini App): печати нет — одна кнопка «📤 Отправить план пациенту», в окне без «Распечатать» и «Скачать»', async () => {
  ;(window as { Telegram?: unknown }).Telegram = { WebApp: { initData: 'query_id=1' } }
  try {
    backend(me, true)
    await openMedical()
    await userEvent.click(await screen.findByRole('button', { name: '📤 Отправить план пациенту' }))
    expect(screen.queryByRole('button', { name: 'Печать: план лечения' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Лист: план лечения' })).not.toBeInTheDocument()
    const sheet = await screen.findByRole('dialog', { name: 'Отправить план пациенту' })
    expect(within(sheet).getByRole('radio', { name: 'Картинкой (лист)' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: '🖨 Распечатать' })).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: '⬇ Скачать PDF' })).not.toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 400))
    expect(window.print).not.toHaveBeenCalled()
  } finally {
    delete (window as { Telegram?: unknown }).Telegram
  }
})

test('ассистент: «📄 Лист» в просмотре — лист плана без цен и «📷 Отправить листом»', async () => {
  backend({ ...me, admin: false, doctorId: undefined, fullName: 'Асель', assistantOf: [1] }, true)
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Просмотр: план лечения' }))
  await userEvent.click(await screen.findByRole('button', { name: '📄 Лист' }))
  const paper = await screen.findByRole('document', { name: 'Лист: план лечения' })
  expect(await within(paper).findByRole('region', { name: 'Лечение по этапам' })).toHaveTextContent('Лечение каналов')
  expect(paper).not.toHaveTextContent('сом')
  expect(screen.getByRole('button', { name: 'Отправить листом: план лечения' })).toBeInTheDocument()
})

test('лист плана со скидкой этапа (V257): цена со скидкой, прежняя зачёркнута; в итоге — «без скидки» и сколько скидка', async () => {
  backend(me, true)
  const steps: Step[] = [
    { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1, discountPercent: 10, discountSom: 800, netSom: 7200 },
    { id: 3, tooth: 16, title: 'Пломба', priceSom: 4000, stage: 1 },
  ]
  server.use(http.get('*/api/patients/2/plan', () => HttpResponse.json(steps)), sheetRoute(() => steps))
  await openMedical()
  const sheet = await openPaper()
  const row = within(sheet).getByText('Лечение каналов').closest('li')!
  expect(row).toHaveTextContent(/7\s200 сом8\s000 сом/)
  expect(row.querySelector('s')).toHaveTextContent(/8\s000 сом/)
  expect(within(sheet).getByRole('region', { name: 'Итого' })).toHaveTextContent(/Итого 11\s200 сомБез скидки 12\s000 сом, скидка −800 сом/)
})

test('одинаковые зубы — одной карточкой: «Зубы 11, 15, 16, 26, 36», цена × 5; другой набор услуг или этап — отдельно', async () => {
  backend(me, true)
  const caries = [36, 11, 26, 15, 16].map((tooth, i) => ({ id: 10 + i, tooth, title: 'Лечение кариеса', priceSom: 4000, stage: 1 }))
  const steps: Step[] = [
    ...caries,
    { id: 20, tooth: 24, title: 'Лечение кариеса', priceSom: 4000, stage: 1 },
    { id: 21, tooth: 24, title: 'Лечение каналов', priceSom: 9000, stage: 1, canals: 2 },
    { id: 22, tooth: 46, title: 'Лечение кариеса', priceSom: 4000, stage: 2 },
  ]
  server.use(
    sheetRoute(() => steps),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([11, 15, 16, 24, 26, 36, 46].map((number) => ({ number, state: 'CARIES' })) satisfies Schemas['ToothView'][])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(steps)),
  )
  await openMedical()
  const sheet = await openPaper()
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Подробно по зубам — ещё лист' }))
  const cards = within(sheet).getByRole('region', { name: 'Что сделаем с каждым зубом' })
  await waitForSlow(() => expect(cards).toHaveTextContent('Зубы 11, 15, 16, 26, 36 — 5 зубов, одинаковое лечение'))
  const all = within(cards).getAllByRole('article')
  expect(all).toHaveLength(3)
  const [group, t24, t46] = all as [HTMLElement, HTMLElement, HTMLElement]
  expect(group).toHaveTextContent(/Лечение кариеса · этап 14\s000 сом × 5 = 20\s000 сом/)
  expect(within(group).getAllByRole('listitem').filter((li) => li.textContent === 'Уберём кариес и очистим зуб')).toHaveLength(1)
  // Выделенный номер — подписью (в PDF наведения нет): какой зуб на рисунке
  expect(group).toHaveTextContent('На рисунке — зуб 11')
  expect(group).not.toHaveTextContent('центральный резец')
  expect(t24).toHaveTextContent('Зуб 24 — первый премоляр')
  expect(t24).toHaveTextContent(/По зубу: 13\s000 сом/)
  expect(t46).toHaveTextContent('Зуб 46')
  // На самом листе — одной строкой со всеми номерами
  expect(within(sheet).getByRole('region', { name: 'Лечение по этапам' })).toHaveTextContent(/Лечение кариеса 36 11 26 15 16 24\s*24\s000 сом4\s000 × 6/)
  await userEvent.click(within(sheet).getByRole('button', { name: 'Кыргызча' }))
  const ky = within(sheet).getByRole('region', { name: 'Ар бир тиш менен эмне кылабыз' })
  expect(ky).toHaveTextContent('11, 15, 16, 26, 36-тиштер — 5 тиш, бирдей дарылоо')
})

test('зуб на карте не отмечен, а в плане «Лечение кариеса» — на рисунке «сейчас» кариес, как в тексте (владелец, 2026-12-18)', async () => {
  backend(me, true)
  server.use(
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([] satisfies Schemas['ToothView'][])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([
      { id: 10, tooth: 36, title: 'Лечение кариеса', priceSom: 4000, stage: 1 },
    ] satisfies Schemas['TreatmentStepView'][])),
  )
  await openMedical()
  const sheet = await openPaper()
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Подробно по зубам — ещё лист' }))
  const cards = within(sheet).getByRole('region', { name: 'Что сделаем с каждым зубом' })
  await waitForSlow(() => expect(cards).toHaveTextContent('Сейчас кариес'))
  const [now] = within(cards).getAllByRole('figure', { hidden: true })
  expect(now!.querySelector('[data-part="caries"]')).not.toBeNull()
})

test('лист печатает не врач: подпись — врача плана, под подписями — фамилии (владелец, 2026-12-23)', async () => {
  // Руководитель без кабинета врача: в клинике работает (doctor), но своего профиля врача нет
  backend({ ...me, doctorId: undefined, fullName: 'Жылдыз' }, true)
  server.use(sheetRoute(() => PLAN, { doctors: [DASTAN] }))
  await openMedical()
  const sheet = await openPaper()
  expect(within(sheet).getByRole('region', { name: 'Вас лечит' })).toHaveTextContent('Дастан Т.')
  expect(sheet).toHaveTextContent('ВрачДастан Т.')
  expect(sheet).toHaveTextContent('ПациентАйгуль Т.')
  expect(sheet).not.toHaveTextContent('Жылдыз')
})

test('в плане два врача: в шапке оба и кто что ведёт; расшифровка подписи — того, кто печатает', async () => {
  backend(me, true)
  server.use(sheetRoute(() => PLAN, { doctors: [DASTAN, AIGERIM] }))
  await openMedical()
  const sheet = await openPaper()
  expect(within(sheet).getByRole('region', { name: 'Вас лечат' })).toHaveTextContent(/Дастан Т\.Терапевт · Ведёт этап 1.*Айгерим СадыковаОртопед · опыт 12 лет · Ведёт этап 2/)
  expect(sheet).toHaveTextContent('ВрачАйгерим Садыкова')
})

test('план ребёнка подписывает представитель', async () => {
  backend(me, true)
  server.use(http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
    patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', guardian: { fullName: 'Гульнара Т.', relation: 'MOTHER' } },
    done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
  })))
  await openMedical()
  expect(await openPaper()).toHaveTextContent('ПациентГульнара Т.')
})
