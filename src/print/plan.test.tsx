import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, medTab, openMedicalTab } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Me = Schemas['BookingViewsMe']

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

test('план лечения на печать: пациент, врач, этапы с ценой и статусом, итог, подписи, примечание', async () => {
  backend(me, true)
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('Айгуль Т.')
  expect(sheet).toHaveTextContent('Айгерим Садыкова')
  const rows = within(within(sheet).getByRole('table', { name: 'Этапы плана' })).getAllByRole('row')
  expect(rows[0]).toHaveTextContent('Цена')
  expect(rows[1]).toHaveTextContent(/36Лечение каналов8\s000 сомв плане/)
  expect(rows[2]).toHaveTextContent(/сделано 20\.10\.2026/)
  expect(sheet).toHaveTextContent(/Итого: 10\s500 сом · осталось: 8\s000 сом/)
  expect(sheet).toHaveTextContent('Врач ____')
  expect(sheet).toHaveTextContent('Пациент ____')
  expect(sheet).toHaveTextContent('План может меняться по результатам лечения.')
  await userEvent.type(within(sheet).getByLabelText('Примечание на листе'), 'Следующий визит через неделю')
  expect(sheet).toHaveTextContent('Примечание: Следующий визит через неделю')
  await waitForSlow(() => expect(window.print).toHaveBeenCalled())
})

test('план лечения для пациента: сводка одной строкой и карточка на зуб — сейчас → после, шаги словами, цена', async () => {
  backend(me, true)
  server.use(http.get('*/api/patients/2/teeth', () => HttpResponse.json([{ number: 36, state: 'CARIES' }] satisfies Schemas['ToothView'][])))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('1 зуб · 1 процедура · итого 8 000 сом')
  const cards = within(sheet).getByRole('region', { name: 'Что сделаем с каждым зубом' })
  expect(cards).toHaveTextContent('Зуб 36 — первый моляр')
  await waitForSlow(() => expect(cards).toHaveTextContent('Сейчас кариес — бактерии разрушают зуб'))
  expect(cards).not.toHaveTextContent('Сейчас: кариес')
  expect(cards).toHaveTextContent('Уберём кариес и очистим зуб')
  expect(cards).toHaveTextContent('Очистим каналы и запломбируем')
  // Сделанная профчистка — в смете, но не в карточках: карточки про то, что впереди
  expect(cards).not.toHaveTextContent('Профчистка')
  // Объяснения пациенту — по-кыргызски (черновик перевода), смета и подписи — по-русски
  await userEvent.click(within(sheet).getByRole('button', { name: 'Кыргызча' }))
  const ky = within(sheet).getByRole('region', { name: 'Ар бир тиш менен эмне кылабыз' })
  expect(ky).toHaveTextContent('36-тиш')
  expect(ky).toHaveTextContent('Кариести алып, тишти тазалайбыз')
  expect(sheet).toHaveTextContent('1 тиш · 1 процедура · жалпы 8 000 сом')
  expect(sheet).toHaveTextContent('Пациент ____')
  await userEvent.click(within(sheet).getByRole('button', { name: 'По-русски' }))
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Объяснения по зубам' }))
  expect(within(sheet).queryByRole('region', { name: 'Что сделаем с каждым зубом' })).toBeNull()
  expect(sheet).not.toHaveTextContent('1 зуб · 1 процедура')
})

test('«🖨 План лечения»: этапы с итогом за этап, выполнено и осталось, долг за лечение, подписи с датой', async () => {
  backend(me, false)
  server.use(
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', birthDate: '1990-03-14' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([
      { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1 },
      { id: 2, title: 'Профчистка', priceSom: 2500, stage: 1, doneAt: '2026-10-20T05:00:00Z' },
      { id: 3, tooth: 36, title: 'Коронка', priceSom: 15000, stage: 2 },
    ] satisfies Schemas['TreatmentStepView'][])),
    http.get('*/api/appointments/debts', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('patientId') === '2'
      ? [{ appointmentId: 7, patientId: 2, chargeSom: 2500, paidSom: 1000, debtSom: 1500, unpaidAtDesk: false, doctorId: 0 }] satisfies Schemas['PaymentQueryDebt'][] : [])),
  )
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('Дата рождения14.03.1990')
  const table = within(sheet).getByRole('table', { name: 'Этапы плана' })
  expect(within(table).getByRole('rowheader', { name: 'Этап 1' })).toBeInTheDocument()
  expect(within(table).getByRole('rowheader', { name: 'Этап 2' })).toBeInTheDocument()
  expect(table).toHaveTextContent(/Итого за этап 110\s500 сом/)
  expect(table).toHaveTextContent(/336Коронка15\s000 сомв плане/)
  expect(sheet).toHaveTextContent(/Итого: 25\s500 сом · осталось: 23\s000 сом/)
  expect(sheet).toHaveTextContent(/Уже выполнено на 2\s500 сом/)
  expect(await within(sheet).findByText(/Осталось оплатить за проведённое лечение: 1\s500 сом/)).toBeInTheDocument()
  expect(sheet).toHaveTextContent('ознакомлен(а), согласен(на)')
  // Дата под подписями — сегодняшняя, вписывать руками не нужно
  expect(sheet).toHaveTextContent(/Дата «\d{1,2}» [а-яё]+ \d{4} г\./)
  expect(sheet).not.toHaveTextContent('«____»')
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
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(within(sheet).getAllByRole('row')[0]).not.toHaveTextContent('Цена')
  expect(sheet).not.toHaveTextContent('сом')
  expect(sheet).toHaveTextContent('Врач ________')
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
  expect(within(paper).getByRole('table', { name: 'Этапы плана' })).toHaveTextContent('Лечение каналов')
  expect(paper).not.toHaveTextContent('сом')
  expect(screen.getByRole('button', { name: 'Отправить листом: план лечения' })).toBeInTheDocument()
})

test('лист плана со скидкой этапа (V257): зачёркнутая цена, «Сумма по плану … скидка», «Итого со скидкой»', async () => {
  backend(me, true)
  server.use(http.get('*/api/patients/2/plan', () => HttpResponse.json([
    { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 8000, stage: 1, discountPercent: 10, discountSom: 800, netSom: 7200 },
    { id: 3, tooth: 16, title: 'Пломба', priceSom: 4000, stage: 1 },
  ] satisfies Schemas['TreatmentStepView'][])))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  const rows = within(within(sheet).getByRole('table', { name: 'Этапы плана' })).getAllByRole('row')
  expect(rows[1]).toHaveTextContent(/36Лечение каналов8\s000 сом7\s200 сом \(−10 %\)в плане/)
  expect(sheet).toHaveTextContent(/Сумма по плану: 12\s000 сом · скидка −800 сом/)
  expect(sheet).toHaveTextContent(/Итого со скидкой: 11\s200 сом/)
})

test('одинаковые зубы — одной карточкой: «Зубы 11, 15, 16, 26, 36», цена × 5; другой набор услуг или этап — отдельно', async () => {
  backend(me, true)
  const caries = [36, 11, 26, 15, 16].map((tooth, i) => ({ id: 10 + i, tooth, title: 'Лечение кариеса', priceSom: 4000, stage: 1 }))
  server.use(
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([11, 15, 16, 24, 26, 36, 46].map((number) => ({ number, state: 'CARIES' })) satisfies Schemas['ToothView'][])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([
      ...caries,
      { id: 20, tooth: 24, title: 'Лечение кариеса', priceSom: 4000, stage: 1 },
      { id: 21, tooth: 24, title: 'Лечение каналов', priceSom: 9000, stage: 1, canals: 2 },
      { id: 22, tooth: 46, title: 'Лечение кариеса', priceSom: 4000, stage: 2 },
    ] satisfies Schemas['TreatmentStepView'][])),
  )
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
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
  // Итог плана не изменился
  expect(sheet).toHaveTextContent(/7 зубов · 2 этапа · 8 процедур · итого 37\s000 сом/)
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
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  const cards = within(sheet).getByRole('region', { name: 'Что сделаем с каждым зубом' })
  await waitForSlow(() => expect(cards).toHaveTextContent('Сейчас кариес'))
  const [now] = within(cards).getAllByRole('figure', { hidden: true })
  expect(now!.querySelector('[data-part="caries"]')).not.toBeNull()
})

const SIGN_DATE = /Дата «\d{1,2}» [а-яё]+ \d{4} г\./

test('лист печатает не врач: «Врач» — ответственный за этапы плана, под подписями — фамилии и сегодняшняя дата (владелец, 2026-12-23)', async () => {
  // Руководитель без кабинета врача: в клинике работает (doctor), но своего профиля врача нет
  backend({ ...me, doctorId: undefined, fullName: 'Жылдыз' }, true)
  server.use(http.get('*/api/patients/2/plan', () => HttpResponse.json([
    { id: 1, tooth: 36, title: 'Лечение кариеса', priceSom: 4000, stage: 1, doctorId: 2, doctorName: 'Дастан Т.' },
    { id: 2, tooth: 46, title: 'Лечение кариеса', priceSom: 4000, stage: 1, doctorId: 2, doctorName: 'Дастан Т.' },
  ] satisfies Schemas['TreatmentStepView'][])))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('ВрачДастан Т.')
  expect(sheet).toHaveTextContent('Врач ____________________ Дастан Т.')
  expect(sheet).toHaveTextContent('Пациент ____________________ Айгуль Т.')
  expect(sheet).toHaveTextContent(SIGN_DATE)
  expect(sheet).not.toHaveTextContent('«____»')
})

test('в плане два врача: в шапке оба, первым — у кого этапов больше; расшифровка подписи — того, кто печатает', async () => {
  backend(me, true)
  server.use(http.get('*/api/patients/2/plan', () => HttpResponse.json([
    { id: 1, tooth: 36, title: 'Лечение кариеса', priceSom: 4000, stage: 1, doctorId: 2, doctorName: 'Дастан Т.' },
    { id: 2, tooth: 46, title: 'Лечение кариеса', priceSom: 4000, stage: 1, doctorId: 2, doctorName: 'Дастан Т.' },
    { id: 3, tooth: 16, title: 'Коронка', priceSom: 15000, stage: 2, doctorId: 1, doctorName: 'Айгерим Садыкова' },
  ] satisfies Schemas['TreatmentStepView'][])))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('ВрачиДастан Т., Айгерим Садыкова')
  expect(sheet).toHaveTextContent('Врач ____________________ Айгерим Садыкова')
})

test('план ребёнка подписывает представитель: «Представитель пациента» и его имя', async () => {
  backend(me, true)
  server.use(http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
    patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', guardian: { fullName: 'Гульнара Т.', relation: 'MOTHER' } },
    done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
  })))
  await openMedical()
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: План лечения' })
  expect(sheet).toHaveTextContent('Представитель пациента ____________________ Гульнара Т.')
  expect(sheet).not.toHaveTextContent('Пациент ____')
})
