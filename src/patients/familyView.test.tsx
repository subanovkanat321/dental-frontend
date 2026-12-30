import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { appointment, me, openPay, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Me = Schemas['BookingViewsMe']
type Overview = Schemas['FamilyOverviewsOverview']

const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, fullName: 'Жылдыз' }

/** Год рождения, чтобы сегодня было столько лет (день рождения — в январе: уже прошёл не всегда, берём 1 января). */
function born(years: number): string {
  return `${Number(todayIn().slice(0, 4)) - years}-01-01`
}

const tomorrow = addDays(todayIn(), 1)

/** Вымышленная семья из четырёх: папа, мама и двое детей. */
const overview: Overview = {
  id: 7, name: 'Семья Маматовых',
  members: [
    { id: 1, fullName: 'Маматов Бакыт', birthDate: born(41), checkupDue: false, planLeftSom: 0, debtSom: 0,
      next: { appointmentId: 51, startAt: `${tomorrow}T04:30:00Z`, doctor: 'Айгерим Садыкова' } },
    { id: 2, fullName: 'Маматова Гульнара', birthDate: born(38), checkupDue: false, planLeftSom: 0, debtSom: 5000,
      next: { appointmentId: 50, startAt: `${tomorrow}T04:00:00Z`, doctor: 'Айгерим Садыкова' }, lastVisit: '2026-11-01T04:00:00Z' },
    { id: 3, fullName: 'Маматов Эмир', birthDate: born(9), checkupDue: true, checkupOn: '2026-09-01', planLeftSom: 0, debtSom: 2000,
      lastVisit: '2026-03-01T04:00:00Z' },
    { id: 4, fullName: 'Маматова Айдана', birthDate: born(6), relation: 'CHILD', checkupDue: false, planLeftSom: 10000, debtSom: 0 },
  ],
  bookNext: { doctorId: 1, date: tomorrow, minutes: 11 * 60, afterAppointmentId: 50 },
  money: {
    advanceSom: 20000, debtSom: 7000,
    history: [
      { at: '2026-11-20T05:00:00Z', kind: 'DEPOSIT', amountSom: 20000, method: 'CASH', patientId: 1, patient: 'Маматов Б.', by: 'Жылдыз' },
      { at: '2026-03-01T05:00:00Z', kind: 'PAYMENT', amountSom: 1000, method: 'CASH', patientId: 3, patient: 'Маматов Э.', appointmentStartAt: '2026-03-01T04:00:00Z' },
    ],
  },
}

function card(id: number) {
  const m = overview.members!.find((x) => x.id === id) ?? { fullName: 'Асанова Чолпон', birthDate: born(30) }
  return { patient: { id, fullName: m.fullName!, phone: '99670011122' + id, telegram: false, birthDate: m.birthDate }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [] }
}

function backend(who: Me = reception, family: Overview | null = overview) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/patients/recent', () => HttpResponse.json([
      { id: 2, fullName: 'Маматова Гульнара', phone: '996700111222' }, { id: 9, fullName: 'Асанова Чолпон', phone: '996700111299' }])),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patient-tags', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/:id', ({ params }) => HttpResponse.json(card(Number(params.id)))),
    http.get('*/api/patients/:id/family/overview', ({ params }) => (family && family.members!.some((m) => m.id === Number(params.id))
      ? HttpResponse.json(family) : new HttpResponse(null, { status: 204 }))),
    http.get('*/api/families/summary', () => HttpResponse.json(family ? [{
      id: 7, name: 'Семья Маматовых', members: family.members!.map((m) => ({ id: m.id, fullName: m.fullName })), debtSom: 7000, advanceSom: 20000,
      next: { appointmentId: 50, startAt: `${tomorrow}T04:00:00Z`, patientId: 2, patient: 'Маматова Г.' },
    }] satisfies Schemas['FamilyOverviewsRow'][] : [])),
  )
}

beforeEach(() => {
  window.location.hash = '/patients'
})
afterEach(() => {
  window.location.hash = ''
})

test('шапка карточки: чип «Семья Маматовых · 4» и чипы родных — нажать ребёнка, открыта его карточка', async () => {
  backend()
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Маматова Гульнара' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  const line = await within(panel).findByLabelText('Семья пациента')
  expect(within(line).getByRole('button', { name: /Семья Маматовых · 4 — открыть семью/ })).toBeInTheDocument()
  // Себя в чипах нет; у ребёнка — возраст
  expect(within(line).queryByRole('button', { name: 'Карточка: Маматова Гульнара' })).not.toBeInTheDocument()
  expect(within(line).getByRole('button', { name: 'Карточка: Маматов Эмир' })).toHaveTextContent('Эмир, 9 лет')
  expect(within(line).getByRole('button', { name: 'Карточка: Маматов Бакыт' })).toHaveTextContent(/^БМБакыт$/)
  await userEvent.click(within(line).getByRole('button', { name: 'Карточка: Маматов Эмир' }))
  expect(await screen.findByRole('heading', { name: 'Маматов Эмир' })).toBeInTheDocument()
})

test('окно «Семья»: возраст, записи, «пора на осмотр», план и долг каждого; аванс и долг семьи; история', async () => {
  backend()
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Маматова Гульнара' }))
  await userEvent.click(await screen.findByRole('button', { name: /Семья Маматовых · 4 — открыть семью/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Семья Маматовых' })
  // Ролей ещё нет: взрослые отдельно, дети отдельно; внутри — старшие первыми, как прислал сервер
  const rows = [...within(within(dialog).getByRole('region', { name: 'Взрослые' })).getAllByRole('listitem'),
    ...within(within(dialog).getByRole('region', { name: 'Дети' })).getAllByRole('listitem')]
  expect(rows.map((r) => r.querySelector('.family-member-name')?.textContent)).toEqual(
    ['Маматов Бакыт', 'Маматова Гульнара', 'Маматов Эмир', 'Маматова Айдана'])
  expect(rows[1]).toHaveTextContent('эта карточка')
  expect(rows[2]).toHaveTextContent(/9 лет/)
  expect(rows[2]).toHaveTextContent(/Пора на осмотр с 01\.09/)
  expect(rows[2]).toHaveTextContent(/долг 2\s000 сом/)
  expect(rows[3]).toHaveTextContent(/план 10\s000 сом/)
  expect(rows[0]).toHaveTextContent(/Запись: .*10:30/)
  expect(within(dialog).getByText(/После записи этой карточки/)).toHaveTextContent(/11:00 у Айгерим Садыкова/)
  // Папа уже записан в тот же день — ему «следом» не предлагаем
  expect(within(rows[0]!).getByRole('button', { name: '＋ Записать' })).toBeInTheDocument()

  const money = within(dialog).getByRole('region', { name: 'Деньги семьи' })
  expect(money).toHaveTextContent(/Аванс семьи\s*20\s000 сом/)
  expect(money).toHaveTextContent(/Долг семьи\s*7\s000 сом/)
  expect(money).toHaveTextContent(/Гульнара 5\s000 сом · Эмир 2\s000 сом/)
  const history = within(money).getByRole('list', { name: 'История денег семьи' })
  expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent(/Аванс наличными · Маматов Б\. · Жылдыз\s*\+20\s000 сом/)
  expect(within(history).getAllByRole('listitem')[1]).toHaveTextContent(/Оплата приёма 01\.03 наличными · Маматов Э\./)
  expect(within(money).getByRole('button', { name: 'Оплатить за семью' })).toBeInTheDocument()
  expect(within(money).getByRole('button', { name: '＋ Внести аванс семьи' })).toBeInTheDocument()

  // Записать ребёнка следом — в «Расписание» с врачом и временем
  await userEvent.click(within(rows[2]!).getByRole('button', { name: 'Записать в 11:00' }))
  expect(window.location.hash).toBe('#/schedule')
})

test('окно «Семья»: ассистенту сервер не прислал деньги — блока денег нет', async () => {
  backend({ ...me, admin: false, doctorId: undefined, assistantOf: [1] }, { ...overview, money: undefined,
    members: overview.members!.map((m) => ({ ...m, debtSom: undefined, planLeftSom: undefined })) })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Маматова Гульнара' }))
  await userEvent.click(await screen.findByRole('button', { name: /Семья Маматовых · 4 — открыть семью/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Семья Маматовых' })
  expect(within(dialog).queryByRole('region', { name: 'Деньги семьи' })).not.toBeInTheDocument()
  expect(dialog).not.toHaveTextContent(/долг|план \d/)
})

test('кто есть кто: Tish предлагает, одно нажатие сохраняет всем — семья встаёт по поколениям', async () => {
  const roles = ['FATHER', 'MOTHER', 'SON', 'DAUGHTER'] as const
  const members = (saved: boolean) => overview.members!.map((m, i) => ({ ...m, ...(saved ? { role: roles[i] } : { guess: roles[i] }) }))
  let sent: Schemas['FamilyControllerRoles'] | undefined
  backend(reception)
  server.use(
    http.get('*/api/patients/:id/family/overview', () => HttpResponse.json({ ...overview, members: members(sent != null) })),
    http.put('*/api/families/7/roles', async ({ request }) => {
      sent = await request.json() as typeof sent
      return HttpResponse.json({ id: 7, name: 'Семья Маматовых', members: [] })
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Маматова Гульнара' }))
  await userEvent.click(await screen.findByRole('button', { name: /Семья Маматовых · 4 — открыть семью/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Семья Маматовых' })
  const guess = within(dialog).getByRole('note', { name: 'Кто есть кто' })
  expect(guess).toHaveTextContent('Бакыт — папа, Гульнара — мама, Эмир — сын, Айдана — дочь')
  await userEvent.click(within(guess).getByRole('button', { name: 'Да, сохранить' }))
  const parents = await within(dialog).findByRole('region', { name: 'Родители' })
  expect(sent?.members).toEqual([1, 2, 3, 4].map((patientId, i) => ({ patientId, role: roles[i] })))
  expect(within(parents).getByRole('combobox', { name: 'Кто это: Маматов Бакыт' })).toHaveTextContent('папа')
  expect(within(dialog).queryByRole('note', { name: 'Кто есть кто' })).not.toBeInTheDocument()
  // И в чипах шапки
  expect(screen.getByRole('button', { name: 'Карточка: Маматов Эмир', hidden: true })).toHaveTextContent('Эмир, сын · 9 лет')
})

test('не в семье: неприметное «＋ Семья» — окно со связью родственника', async () => {
  backend(reception, null)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Асанова Чолпон' }))
  await userEvent.click(await screen.findByRole('button', { name: '＋ Семья' }))
  const dialog = await screen.findByRole('dialog', { name: 'Семья' })
  expect(within(dialog).getByRole('searchbox', { name: 'Найти родственника' })).toBeInTheDocument()
})

test('«Пациенты»: «👨‍👩‍👧 Семьи» — семьи строками с долгом, авансом и записью; у члена семьи — значок', async () => {
  backend()
  renderApp()
  const list = await screen.findByRole('list', { name: 'Пациенты' })
  expect(await within(list).findByLabelText('Семья Маматовых: 4')).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: /Семьи · 1/ }))
  const families = await screen.findByRole('list', { name: 'Семьи' })
  const row = within(families).getAllByRole('listitem')[0]!
  expect(row).toHaveTextContent('Семья Маматовых · 4 человека')
  expect(row).toHaveTextContent(/Бакыт, Гульнара, Эмир, Айдана/)
  expect(row).toHaveTextContent(/долг 7\s000 сом · аванс 20\s000 сом/)
  expect(row).toHaveTextContent(/Маматова Г\.: .*10:00/)
  // Строка — общая карточка семьи: «эта карточка» и «следом» ни к кому, записать можно каждого
  await userEvent.click(within(row).getByRole('button', { name: 'Семья Маматовых' }))
  const whole = await screen.findByRole('dialog', { name: 'Семья Маматовых' })
  expect(whole).toHaveTextContent('4 человека, детей: 2')
  expect(whole).not.toHaveTextContent('эта карточка')
  expect(within(whole).getAllByRole('button', { name: '＋ Записать' })).toHaveLength(4)
  await userEvent.keyboard('{Escape}')
  await userEvent.click(within(row).getByRole('button', { name: 'Эмир' }))
  expect(await screen.findByRole('heading', { name: 'Маматов Эмир' })).toBeInTheDocument()
})

test('оплата приёма: «Аванс семьи · Долг семьи» — «Оплатить с аванса семьи» выбирает способ', async () => {
  const current = appointment(2, 1, '10:00', 'Маматова Гульнара', { status: 'DONE', servicePriceSom: 5000, version: 1 })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(reception)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(Number(new URL(request.url).searchParams.get('doctorId')) === 1 ? [current] : [])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/patients/:id/advance', () => HttpResponse.json({ patientId: 2, balanceSom: 20000, familyId: 7, familyName: 'Семья Маматовых', members: [], entries: [] })),
    http.get('*/api/patients/:id/family/overview', () => HttpResponse.json(overview)),
  )
  window.location.hash = ''
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Маматова Гульнара/ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const form = await openPay(panel)
  const line = await within(panel).findByRole('note', { name: 'Деньги семьи' })
  expect(line).toHaveTextContent(/Семья Маматовых: аванс семьи 20\s000 сом · долг семьи 7\s000 сом/)
  await userEvent.click(within(line).getByRole('button', { name: 'Оплатить с аванса семьи' }))
  expect(within(form).getByRole('button', { name: /С аванса · 20\s000 сом/ })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(line).getByRole('button', { name: 'Оплатить за всю семью' }))
  expect(within(line).getByRole('form', { name: 'Оплата за семью' })).toBeInTheDocument()
})
