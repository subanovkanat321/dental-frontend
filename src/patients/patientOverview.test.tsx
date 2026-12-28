import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'

/**
 * Карточка пациента на компьютере — обзор в две колонки (2026-12-28, по экрану Dentra): слева ближайшая запись, снимки и
 * зубы, справа план с суммой и вкладки. На телефоне карточка прежняя — её проверяет patientCard.test.tsx.
 * Пациенты вымышленные.
 */

type Card = Schemas['PatientCard']
type Me = Schemas['BookingViewsMe']

const ID = 2
const at = (days: number, time: string) => new Date(`${addDays(todayIn(), days)}T${time}:00+06:00`).toISOString()
const visit = (id: number, days: number, status: Schemas['AppointmentView']['status'], over: Partial<Schemas['AppointmentView']> = {}): Schemas['AppointmentView'] => ({
  id, doctorId: 1, startAt: at(days, '10:00'), endAt: at(days, '10:45'), status, version: 0, source: 'DOCTOR', debtSom: 0, firstVisit: false,
  chairManual: false, lockedForDoctors: false, patient: { id: ID, fullName: 'Айгуль Вымышленная', telegram: true }, ...over,
})

const card: Card = {
  patient: { id: ID, fullName: 'Айгуль Вымышленная', phone: '996700333444', telegram: true, birthDate: '1990-04-12' },
  done: 4, noShow: 1, cancelled: 0,
  metrics: { visits: 4, counted: 5, missedPercent: 20, lastVisitAt: at(-10, '10:00'), oftenCancels: false },
  access: { medical: true, money: true }, paidSom: 14000,
  upcoming: [visit(71, 1, 'SCHEDULED')],
  past: [visit(50, -10, 'DONE')],
}

const teeth: Schemas['ToothView'][] = [
  { number: 16, state: 'CARIES' }, { number: 36, state: 'IMPLANT' }, { number: 46, state: 'IMPLANT' }, { number: 48, state: 'MISSING' },
]
const step = (id: number, tooth: number | undefined, title: string, priceSom?: number): Schemas['TreatmentStepView'] => ({
  id, tooth, title, priceSom, stage: 1, overdue: false,
})
const plan = [step(1, 16, 'Лечение кариеса', 4500), step(2, 46, 'Коронка', 12000), step(3, undefined, 'Чистка', 3000), step(4, 36, 'Коронка', 12000)]

/** Широкий экран: в jsdom matchMedia нет, и карточка была бы телефонной. */
function onWideScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /min-width/.test(query) && !/max-width/.test(query), media: query,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null,
  }))
}

function backend(who: Me = me, over: Partial<Card> = {}, extra: Parameters<typeof server.use> = []) {
  server.use(
    ...extra,
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: ID, fullName: card.patient!.fullName, phone: card.patient!.phone, telegram: true }])),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get(`*/api/appointments/by-patient/${ID}`, () => HttpResponse.json({ ...card, ...over })),
    http.get(`*/api/patients/${ID}/notes`, () => HttpResponse.json([])),
    http.get(`*/api/patients/${ID}/teeth`, () => HttpResponse.json(teeth)),
    http.get(`*/api/patients/${ID}/plan`, () => HttpResponse.json(plan)),
    http.get(`*/api/patients/${ID}/plan/status`, () => HttpResponse.json({ status: 'PROPOSED', done: 0, total: 4, totalSom: 31500, doneSom: 0, manualAgreed: false } satisfies Schemas['PlanStatesProgress'])),
    http.get(`*/api/patients/${ID}/files`, () => HttpResponse.json([])),
  )
}

const openCard = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Вымышленная' }))
  return screen.findByRole('complementary', { name: 'Карточка пациента' })
}

/** Значение в полосе шапки по подписи: «Лечащий врач» → «Терапевтова Айжан». */
const fact = (panel: HTMLElement, label: string) => within(panel).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement

beforeAll(warmSections, 60_000)
beforeEach(() => {
  window.location.hash = '/patients'
  onWideScreen()
})
afterEach(() => {
  window.location.hash = ''
  vi.unstubAllGlobals()
})

test('обзор: ближайшая запись слева, зубы словами и номерами, план с суммой; «Предстоящие» во вкладке второй раз не пишем', async () => {
  backend()
  renderApp()
  const panel = await openCard()
  const next = await within(panel).findByRole('region', { name: 'Предстоящие записи' })
  expect(within(next).getByRole('heading', { name: 'Следующий визит' })).toBeInTheDocument()
  expect(next).toHaveTextContent('Завтра, 10:00–10:45')
  const chart = await within(panel).findByRole('region', { name: 'Зубы и снимки' })
  expect(chart).toHaveTextContent('Кариес 16')
  expect(chart).toHaveTextContent('Имплант 36, 46')
  await waitFor(() => expect(chart).toHaveTextContent('По плану 16, 36, 46'))
  const planBlock = await within(panel).findByRole('region', { name: 'План лечения' })
  expect(planBlock).toHaveTextContent(/31\s500 сом/)
  expect(planBlock).toHaveTextContent('Выполнено 0 из 4')
  expect(within(planBlock).getByRole('list', { name: 'Дальше по плану' })).toHaveTextContent('и ещё 1')
  expect(within(panel).queryByRole('heading', { name: 'Предстоящие' })).toBeNull()
  expect(within(panel).getByRole('heading', { name: 'Прошлые визиты' })).toBeInTheDocument()
})

test('полоса сведений: телефон открывает «Связаться», возраст, визиты с неявками, оплачено', async () => {
  backend()
  renderApp()
  const panel = await openCard()
  await waitFor(() => expect(fact(panel, 'Телефон')).toHaveTextContent('в боте'))
  expect(within(fact(panel, 'Телефон')).getByRole('button', { name: 'Связаться: +996 700 333 444' })).toBeInTheDocument()
  expect(fact(panel, 'Дата рождения')).toHaveTextContent('12 апр 1990')
  expect(fact(panel, 'Дата рождения')).toHaveTextContent('36 лет')
  expect(fact(panel, 'Визиты')).toHaveTextContent('4 визита')
  expect(fact(panel, 'Визиты')).toHaveTextContent('отмены и неявки 20%')
  expect(fact(panel, 'Деньги')).toHaveTextContent(/Оплачено 14\s000 сом/)
  // Второй кнопки «Связаться» на компьютере нет: номер её и открывает
  expect(within(panel).getAllByRole('button', { name: /^Связаться/ })).toHaveLength(1)
})

test('нажали зуб в обзоре — медкарта открылась сразу на этом зубе; «К карточке» возвращает', async () => {
  backend()
  renderApp()
  const panel = await openCard()
  const chart = await within(panel).findByRole('region', { name: 'Зубы и снимки' })
  // С клавиатуры обходятся только отмеченные и запланированные зубы: 28 здоровых — лишние остановки
  expect(within(chart).getByRole('button', { name: /^Зуб 11:/ })).toHaveAttribute('tabindex', '-1')
  await waitFor(() => expect(within(chart).getByRole('button', { name: /^Зуб 16:.*по плану/ })).not.toHaveAttribute('tabindex'))
  await userEvent.click(within(chart).getByRole('button', { name: /^Зуб 16:/ }))
  expect(await screen.findByRole('heading', { name: 'Карта зубов' })).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: /Зуб 16/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'К карточке' }))
  expect(await screen.findByRole('complementary', { name: 'Карточка пациента' })).toBeInTheDocument()
})

test('план в обзоре открывает вкладку «План лечения»', async () => {
  backend()
  renderApp()
  const panel = await openCard()
  await userEvent.click(await within(panel).findByRole('button', { name: /^План лечения: .* — открыть$/ }))
  expect(await screen.findByRole('tab', { name: /^План лечения/, selected: true })).toBeInTheDocument()
})

test('снимки: последние три, рентген и фото; «Все снимки» — на вкладку «Снимки и фото»', async () => {
  const file = (id: number, kind: 'XRAY' | 'PHOTO', caption: string): Schemas['PatientFilesView'] => ({
    id, kind, caption, takenOn: `2026-11-0${id}`, sizeBytes: 1000, createdAt: at(-1, '10:00'), createdBy: 'Врач Вымышленный', contentType: 'image/jpeg',
  } as Schemas['PatientFilesView'])
  backend(me, {}, [
    http.get(`*/api/patients/${ID}/files`, () => HttpResponse.json([file(4, 'XRAY', 'Панорама'), file(3, 'XRAY', 'Прицельный 36'), file(2, 'PHOTO', 'Улыбка'), file(1, 'PHOTO', 'Старое фото')])),
    http.get(`*/api/patients/${ID}/files/:file`, () => new HttpResponse(new Blob(['x'], { type: 'image/jpeg' }))),
  ])
  renderApp()
  const panel = await openCard()
  const chart = await within(panel).findByRole('region', { name: 'Зубы и снимки' })
  expect(await within(chart).findByRole('button', { name: 'Крупно: Панорама · 4 нояб 2026' })).toBeInTheDocument()
  expect(within(chart).getAllByRole('button', { name: /^Крупно:/ })).toHaveLength(3)
  await userEvent.click(within(chart).getByRole('button', { name: 'Все снимки ›' }))
  expect(await screen.findByRole('tab', { name: 'Снимки и фото', selected: true })).toBeInTheDocument()
})

test('снимок крупно: Esc закрывает только его, карточка остаётся', async () => {
  backend(me, {}, [
    http.get(`*/api/patients/${ID}/files`, () => HttpResponse.json([{ id: 4, kind: 'XRAY', caption: 'Панорама', sizeBytes: 1000, createdAt: at(-1, '10:00'), createdBy: 'Врач Вымышленный', contentType: 'image/jpeg' } as Schemas['PatientFilesView']])),
    http.get(`*/api/patients/${ID}/files/:file`, () => new HttpResponse(new Blob(['x'], { type: 'image/jpeg' }))),
  ])
  renderApp()
  const panel = await openCard()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Крупно: Панорама' }))
  expect(document.querySelector('.cs-lightbox')).not.toBeNull()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(document.querySelector('.cs-lightbox')).toBeNull())
  expect(screen.getByRole('complementary', { name: 'Карточка пациента' })).toBeInTheDocument()
})

test('регистратура: запись и сведения видны, зубов, снимков и плана нет — и запросов о них тоже', async () => {
  const asked: string[] = []
  const track = (path: string) => http.get(path, ({ request }) => {
    asked.push(new URL(request.url).pathname)
    return HttpResponse.json({ status: 403 }, { status: 403 })
  })
  backend({ ...me, admin: false, reception: true, doctorId: undefined }, {}, [
    track(`*/api/patients/${ID}/teeth`), track(`*/api/patients/${ID}/plan`), track(`*/api/patients/${ID}/plan/status`), track(`*/api/patients/${ID}/files`),
  ])
  renderApp()
  const panel = await openCard()
  expect(await within(panel).findByRole('region', { name: 'Предстоящие записи' })).toBeInTheDocument()
  expect(within(panel).queryByRole('region', { name: 'Зубы и снимки' })).toBeNull()
  expect(within(panel).queryByRole('region', { name: 'План лечения' })).toBeNull()
  expect(asked).toEqual([])
})

test('ассистенту сервер сумм не отдаёт — в плане крупно «выполнено N из M», цен у этапов нет', async () => {
  backend(me, {}, [
    http.get(`*/api/patients/${ID}/plan/status`, () => HttpResponse.json({ status: 'IN_PROGRESS', done: 1, total: 4, manualAgreed: false } satisfies Schemas['PlanStatesProgress'])),
    http.get(`*/api/patients/${ID}/plan`, () => HttpResponse.json([step(2, 46, 'Коронка')])),
  ])
  renderApp()
  const panel = await openCard()
  const planBlock = await within(panel).findByRole('region', { name: 'План лечения' })
  expect(planBlock).toHaveTextContent('выполнено 1 из 4')
  await waitFor(() => expect(planBlock).toHaveTextContent('Коронка'))
  expect(planBlock).not.toHaveTextContent('сом')
})

test('записи нет и плана нет: «Не записан», пустых блоков не рисуем', async () => {
  backend(me, { upcoming: [], past: [] }, [
    http.get(`*/api/patients/${ID}/plan/status`, () => HttpResponse.json({ done: 0, total: 0, manualAgreed: false } satisfies Schemas['PlanStatesProgress'])),
    http.get(`*/api/patients/${ID}/plan`, () => HttpResponse.json([])),
    http.get(`*/api/patients/${ID}/teeth`, () => HttpResponse.json([])),
  ])
  renderApp()
  const panel = await openCard()
  expect(await within(panel).findByRole('region', { name: 'Предстоящие записи' })).toHaveTextContent('Не записан')
  expect(await within(panel).findByRole('region', { name: 'Зубы и снимки' })).toHaveTextContent('На карте пока ничего не отмечено')
  expect(within(panel).queryByRole('region', { name: 'План лечения' })).toBeNull()
  expect(within(panel).queryByRole('heading', { name: /^Снимки/ })).toBeNull()
})
