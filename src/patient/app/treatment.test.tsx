import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { addDays, slotInstant, todayIn } from '../../lib/time'
import { renderApp } from '../../test/fixtures'
import { inTelegram, openAt, patientMe, patientPlan, patientServer, patientSmile } from '../../test/patient'
import { server } from '../../test/server'

/** «Лечение»: планы, зубы, брекеты, осмотры, гарантии и анкета здоровья. Люди и клиники вымышленные. */
const CLINIC = { patientId: 5, clinicId: 1, clinicName: 'Стоматология «Тест»' }

beforeEach(() => openAt('/me#/treatment'))
afterEach(() => { openAt('/'); delete window.Telegram })

/** Открыть «Лечение» с ответом сервера про брекеты и дождаться карточки. */
async function braces(card: Omit<Schemas['MyBracesCard'], 'patientId' | 'clinicId' | 'clinicName'>) {
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(http.get('*/api/patient/braces', () => HttpResponse.json({ cards: [{ ...CLINIC, ...card }] } satisfies Schemas['MyBracesView'])))
  renderApp()
  return screen.findByRole('region', { name: 'Мои брекеты' })
}

const wire = (placedOn: string, label: string): Schemas['PatientBracesPart'] => ({
  kind: 'WIRE', placedOn, jaw: 'UPPER', shape: 'ROUND', size: `0.0${label}`, label, material: 'NITI' })

test('план: сумма и «Ждёт решения» — открывается сам план; брекетов, гарантий и анкеты нет — и блоков нет', async () => {
  patientServer({ me: patientMe({ patientLogin: true }), plans: [patientPlan()] })
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('button', { name: /План лечения/ })
  expect(card).toHaveTextContent('18 500 сом')
  expect(card).toHaveTextContent('Ждёт решения')
  for (const name of ['Мои брекеты', 'Мои гарантии', 'Моё здоровье']) expect(screen.queryByRole('region', { name })).not.toBeInTheDocument()
  await user.click(card)
  await waitFor(() => expect(window.location.hash).toBe('#/plan/7'))
  expect(await screen.findByText('Этап 2')).toBeInTheDocument()
})

test('осмотры: дочери пора — запись сразу на неё; напоминание включается переключателем', async () => {
  let reminders: unknown = null
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(
    http.put('*/api/patient/smile/reminders', async ({ request }) => { reminders = await request.json(); return new HttpResponse(null, { status: 204 }) }),
    http.get('*/api/patient/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [slotInstant(addDays(todayIn(), 1), 600)], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])),
  )
  const user = userEvent.setup()
  renderApp()
  const list = await screen.findByRole('region', { name: 'Профилактические осмотры' })
  expect(list).toHaveTextContent('Айсулуу')
  expect(list).toHaveTextContent('Пора на профосмотр (срок — 30 сентября 2026)')
  const toggle = within(list).getByRole('switch', { name: /Напоминать об осмотре/ })
  expect(toggle).not.toBeChecked()
  await user.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  expect(reminders).toEqual({ enabled: true })

  await user.click(within(list).getByRole('button', { name: 'Записать: Айсулуу' }))
  // Услуга и врач в клинике одни — сразу день
  await user.click(await screen.findByRole('button', { name: /^Ближайшее свободное/ }))
  await user.click(await screen.findByRole('button', { name: '10:00' }))
  const who = await screen.findByRole('group', { name: 'Кого записываем?' })
  expect(within(who).getByRole('button', { name: 'Айсулуу Тестова' })).toHaveAttribute('aria-pressed', 'true')
})

test('«Моё здоровье»: своя анкета и «Что-то изменилось» открывает ссылку на анкету', async () => {
  const openLink = vi.fn()
  inTelegram({ openLink })
  let asked = 0
  patientServer()
  server.use(
    http.get('*/api/patient/health', () => HttpResponse.json({
      cards: [{ ...CLINIC, updatedAt: '2026-11-08T06:00:00Z', entries: [{ title: 'Аллергия', text: 'лидокаин' }] }],
    } satisfies Schemas['MyHealthView'])),
    http.post('*/api/patient/health/5/update-link', () => {
      asked++
      return HttpResponse.json({ url: 'https://tish.test/s#secret' } satisfies Schemas['MyHealthLink'])
    }),
  )
  renderApp()
  const card = await screen.findByRole('region', { name: 'Моё здоровье' })
  expect(within(card).getByText(/лидокаин/)).toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: 'Что-то изменилось' }))
  await waitFor(() => expect(openLink).toHaveBeenCalledWith('https://tish.test/s#secret'))
  expect(asked).toBe(1)
})

test('«Мои брекеты»: что стоит сейчас простыми словами и сколько раз меняли дугу', async () => {
  const card = await braces({
    active: [wire('2026-11-05', '16'), { kind: 'ELASTIC', placedOn: '2026-11-05', variant: 'CLASS_II', detail: 'круглосуточно', force: 'LIGHT', side: 'BOTH', hooks: '13-46,23-36' }],
    wires: [wire('2026-11-05', '16'), wire('2026-10-01', '14')],
  })
  expect(within(card).getByText(/Дуга 16, круглая/)).toBeInTheDocument()
  expect(within(card).getByText(/Резинки II класса/)).toBeInTheDocument()
  expect(within(card).getByText(/Дугу меняли раз: 1/)).toBeInTheDocument()
  // Дуге меньше шести недель — менять рано
  expect(within(card).queryByText(/пора на замену/)).not.toBeInTheDocument()
})

test('«Мои брекеты»: дуга стоит 6 недель и больше — подсказка «пора на замену»', async () => {
  const card = await braces({ active: [wire(addDays(todayIn(), -50), '16')], wires: [wire(addDays(todayIn(), -50), '16')] })
  expect(within(card).getByText(/пора на замену/)).toBeInTheDocument()
})

test('«Мои брекеты»: врач задал план — кнопка 3D, ползунок «Сейчас» по последнему осмотру', async () => {
  const card = await braces({
    active: [{ kind: 'LIGATURE', placedOn: '2026-10-15', jaw: 'UPPER', variant: 'ELASTIC', detail: 'синие' }], wires: [],
    progress: { startedOn: '2026-10-15', plannedMonths: 14, poses: { '12': { dn: -0.2, dt: 0.04, dy: -0.06, rot: 24 } }, stages: [{ day: '2026-11-10', percent: 30 }] },
  })
  await userEvent.click(within(card).getByRole('button', { name: /Мои зубы в 3D: как выравниваются/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Брекеты: путь к ровной улыбке' })
  expect(within(dialog).getByRole('slider', { name: /Этап лечения/ })).toHaveValue('30')
  expect(within(dialog).getByText(/Обычно лечение занимает около 14 мес/)).toBeInTheDocument()
})

test('«Мои брекеты»: лечение капами — ползунок по номеру капы', async () => {
  const card = await braces({ active: [], wires: [],
    progress: { startedOn: '2026-10-15', plannedMonths: 10, poses: { '12': { dn: -0.2, dt: 0.04, dy: -0.06, rot: 24 } }, stages: [{ day: '2026-11-10', percent: 50 }], alignerTrays: 20 } })
  await userEvent.click(within(card).getByRole('button', { name: /Мои зубы в 3D: как выравниваются/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Капы: путь к ровной улыбке' })
  expect(within(dialog).getByRole('slider', { name: /Какая капа/ })).toHaveValue('10')
  expect(within(dialog).getByText('капа 10 из 20')).toBeInTheDocument()
})

test('«Мои брекеты»: «Сменил капу» — номер следующей капы, после нажатия «Сегодня уже отмечено»', async () => {
  const progress = (trayNow?: number, trayChangedOn?: string) => ({ startedOn: '2026-10-15', plannedMonths: 10, poses: {},
    stages: [{ day: '2026-11-10', percent: 50 }], alignerTrays: 20, trayNow, trayChangedOn })
  let posted = 0
  server.use(http.post('*/api/patient/braces/5/tray', () => {
    posted += 1
    return HttpResponse.json({ cards: [{ ...CLINIC, active: [], wires: [], progress: progress(11, todayIn()) }] } satisfies Schemas['MyBracesView'])
  }))
  const card = await braces({ active: [], wires: [], progress: progress() })
  // Врач отметил 50 % из 20 кап — капа 10; пациент ещё не отмечал
  expect(within(card).getByText('Сейчас капа 10 из 20')).toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: 'Сменил капу' }))
  expect(await within(card).findByText('Сейчас капа 11 из 20')).toBeInTheDocument()
  expect(within(card).getByText('Сегодня уже отмечено')).toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: 'Сменил капу' })).toBeNull()
  expect(posted).toBe(1)
})

test('«Мои гарантии»: работа, зуб, клиника и до какого числа; скоро кончается — сколько осталось; истёкшая — «закончилась»', async () => {
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(http.get('*/api/patient/warranties', () => HttpResponse.json({
    cards: [{ ...CLINIC, items: [
      { serviceName: 'Пломба световая', tooth: 36, startsOn: '2026-03-12', endsOn: '2027-03-12', active: true, daysLeft: 121 },
      { serviceName: 'Коронка', tooth: 46, startsOn: '2024-11-30', endsOn: '2026-11-30', active: true, daysLeft: 19 },
      { serviceName: 'Профгигиена', startsOn: '2026-02-01', endsOn: '2026-05-01', active: false },
    ] }],
  } satisfies Schemas['MyWarrantiesView'])))
  const first = renderApp()
  const card = await screen.findByRole('region', { name: 'Мои гарантии' })
  expect(card).toHaveTextContent('Пломба световая · зуб 36')
  expect(card).toHaveTextContent('Стоматология «Тест» · сделано 12 марта 2026')
  expect(card).toHaveTextContent('Гарантия до 12 марта 2027')
  // До конца больше двух месяцев — остаток не пишем; меньше — «осталось 19 дней»
  expect(card).not.toHaveTextContent('осталось 121')
  expect(card).toHaveTextContent('Гарантия до 30 ноября 2026осталось 19 дней')
  expect(card).toHaveTextContent('Гарантия закончилась 1 мая 2026')
  first.unmount()

  // По-кыргызски — те же данные
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(patientMe({ patientLogin: true, lang: 'ky' }))))
  renderApp()
  const ky = await screen.findByRole('region', { name: 'Менин кепилдиктерим' })
  expect(ky).toHaveTextContent('Пломба световая · 36-тиш')
  expect(ky).toHaveTextContent(/Кепилдик .*2027 чейин/)
  expect(ky).toHaveTextContent('дагы 19 күн калды')
})

test('гарантия и брекеты ребёнка без своего Telegram — с его именем', async () => {
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(
    http.get('*/api/patient/warranties', () => HttpResponse.json({ cards: [{ ...CLINIC, patientId: 21, patientName: 'Айсулуу Тестова',
      items: [{ serviceName: 'Пломба', tooth: 75, startsOn: '2026-09-30', endsOn: '2027-09-30', active: true, daysLeft: 323 }] }] } satisfies Schemas['MyWarrantiesView'])),
    http.get('*/api/patient/braces', () => HttpResponse.json({ cards: [{ ...CLINIC, patientId: 21, patientName: 'Айсулуу Тестова', active: [wire('2026-11-05', '14')], wires: [] }] } satisfies Schemas['MyBracesView'])),
  )
  renderApp()
  expect(await screen.findByRole('region', { name: 'Мои гарантии' })).toHaveTextContent('Айсулуу · Стоматология «Тест»')
  expect(within(await screen.findByRole('region', { name: 'Мои брекеты' })).getByRole('heading', { name: 'Айсулуу' })).toBeInTheDocument()
})

const myImplant = (tooth: number, extra: Partial<Schemas['MyImplantsItem']> = {}): Schemas['MyImplantsItem'] => ({
  tooth, system: 'Osstem TS III', article: 'TS3S4510S', lot: 'FTS21K118', platform: 'Regular', diameterMm: 4.5, lengthMm: 10,
  placedOn: '2026-08-10', crownFrom: '2026-11-10', crown: '', doctorName: 'Болот Х.', ...extra,
})
/** «Лечение» с имплантами: два своих — срок коронки подошёл, у дочери ещё приживается, в другой клинике — уже с коронкой. */
function withImplants(upcoming: Schemas['MySmileUpcoming'][] = []) {
  const smile = patientSmile()
  smile.clinics![0]!.upcoming = upcoming
  patientServer({ me: patientMe({ patientLogin: true }), smile })
  server.use(http.get('*/api/patient/implants', () => HttpResponse.json({ cards: [
    { ...CLINIC, holder: 'Жылдыз Тестова', items: [myImplant(36), myImplant(46)] },
    { ...CLINIC, patientId: 6, holder: 'Айсулуу Тестова', patientName: 'Айсулуу Тестова', items: [myImplant(16, { placedOn: '2026-10-12', crownFrom: '2027-01-12' })] },
    { patientId: 7, clinicId: 2, clinicName: 'Улыбка Б', holder: 'Жылдыз Тестова', items: [myImplant(14, { system: 'Straumann BLX', crownedOn: '2026-11-01', crown: 'Цирконий' })] },
  ] } satisfies Schemas['MyImplantsView'])))
}

test('«Мои импланты»: какой стоит, сколько приживается; срок коронки подошёл — «Записаться» в эту клинику', async () => {
  withImplants()
  const user = userEvent.setup()
  renderApp()
  const card = await screen.findByRole('region', { name: 'Мои импланты' })
  const items = within(card).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('Osstem TS III · зуб 36')
  for (const own of items.slice(0, 2)) expect(own).toHaveTextContent('Подошёл срок коронки — запишитесь к врачу')
  expect(items[0]).toHaveTextContent('Партия (LOT)FTS21K118')
  expect(items[2]).toHaveTextContent('Айсулуу')
  expect(items[2]).toHaveTextContent('Коронку можно ставить с 12 января 2027')
  expect(items[2]).toHaveTextContent('30 из 92 дней')
  expect(items[3]).toHaveTextContent('Коронка стоит с 1 ноября 2026')
  // Записаться зовём только туда, где пора, и один раз: у дочери рано, во второй клинике коронка уже стоит
  expect(within(card).getAllByRole('button', { name: 'Записаться' })).toHaveLength(1)
  await user.click(within(items[0]!).getByRole('button', { name: 'Записаться' }))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/book/))
})

test('«Мои импланты»: уже записаны — видно, на когда, и второй раз не зовём', async () => {
  withImplants([{ id: 30, startAt: slotInstant(addDays(todayIn(), 3), 600), status: 'SCHEDULED', self: true, serviceName: 'Осмотр', doctorName: 'Болот Х.' }])
  renderApp()
  const item = within(await screen.findByRole('region', { name: 'Мои импланты' })).getAllByRole('listitem')[0]!
  await waitFor(() => expect(item).toHaveTextContent('Записаны: в субботу, 14 ноября, в 10:00'))
  expect(item).not.toHaveTextContent('запишитесь к врачу')
  expect(within(item).queryByRole('button', { name: 'Записаться' })).toBeNull()
})

test('ключ расширителя: повернули — осталось меньше, на сегодня всё — кнопки нет, ошибку можно отменить', async () => {
  const at = (done: number, today: number) => ({ startedOn: addDays(todayIn(), -3), perDay: 2, total: 20, done, today })
  const answer = (done: number, today: number) => HttpResponse.json(
    { cards: [{ ...CLINIC, active: [], wires: [], expander: at(done, today) }] } satisfies Schemas['MyBracesView'])
  let n = 0
  server.use(
    http.post('*/api/patient/braces/5/turn', () => { n += 1; return answer(4 + n, n) }),
    http.post('*/api/patient/braces/5/turn/undo', () => { n -= 1; return answer(4 + n, n) }))
  const card = within(await braces({ active: [], wires: [], expander: at(4, 0) }))
  expect(card.getByText('Сделано поворотов: 4 из 20')).toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Повернули ключ' }))
  expect(await card.findByText(/Сегодня осталось: 1/)).toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Повернули ключ' }))
  expect(await card.findByText('На сегодня всё. Следующий поворот завтра.')).toBeInTheDocument()
  expect(card.queryByRole('button', { name: 'Повернули ключ' })).not.toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Нажали по ошибке' }))
  expect(await card.findByText('Сделано поворотов: 5 из 20')).toBeInTheDocument()
})
