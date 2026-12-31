import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { dayGaps, gapsText, nextGap } from './dayWrap'
import { canalRange, guessServices, whyGuessed } from './serviceGuess'

type Service = Schemas['ServiceTypeView']

const service = (id: number, name: string, extra: Partial<Service> = {}): Service => ({ id, name, durationMinutes: 60, active: true, ...extra })
const CATALOG = [
  service(1, 'Лечение кариеса', { priceSom: 3500 }), service(2, 'Лечение пульпита, 1 канал', { priceSom: 4000 }),
  service(3, 'Лечение пульпита, 2–3 канала', { priceSom: 6000 }), service(4, 'Удаление зуба'), service(5, 'Удаление зуба мудрости'),
  service(6, 'Удаление молочного зуба'), service(7, 'Временная пломба'), service(8, 'Коронка циркониевая'), service(9, 'Коронка металлокерамическая'),
  service(10, 'Активация брекетов', { group: 'ORTHODONTICS', priceSom: 2000 }), service(11, 'Удаление всех зубов челюсти'),
]
const guess = (teeth: Schemas['VisitToothView'][], extra: Partial<Parameters<typeof guessServices>[0]> = {}) =>
  guessServices({ lines: [], teeth, services: CATALOG, popular: [], ...extra })
const names = (list: ReturnType<typeof guessServices>) => list.map((g) => g.service.name)

test('отмеченный зуб → услуга прайса; временная пломба — только второй', () => {
  expect(names(guess([{ number: 36, state: 'FILLING' }]))).toEqual(['Лечение кариеса', 'Временная пломба'])
  expect(guess([{ number: 36, state: 'FILLING' }, { number: 37, state: 'FILLING' }])[0]).toMatchObject({ teeth: [36, 37], qty: 2 })
  // Увидели кариес, а не вылечили — ничего не предлагаем
  expect(guess([{ number: 36, state: 'CARIES' }, { number: 35, state: 'HEALTHY' }])).toEqual([])
})

test('каналы — услуга с тем же числом каналов', () => {
  expect(canalRange('Лечение пульпита, 2–3 канала')).toEqual([2, 3])
  expect(canalRange('Трёхканальный зуб')).toEqual([3, 3])
  expect(canalRange('Лечение каналов')).toBeNull()
  const canals = [{ name: 'MB', done: true }, { name: 'ML', done: true }, { name: 'D', done: true }]
  expect(names(guess([{ number: 36, state: 'TREATING', endo: 'CANALS_FILLED', canals }]))).toEqual(['Лечение пульпита, 2–3 канала'])
  expect(names(guess([{ number: 11, state: 'TREATING', endo: 'CANALS_FILLED', canals: [{ name: '1', done: true }] }]))).toEqual(['Лечение пульпита, 1 канал'])
})

test('удаление: восьмёрка, молочный и обычный зуб — разные услуги', () => {
  expect(names(guess([{ number: 36, state: 'MISSING' }]))).toEqual(['Удаление зуба'])
  expect(names(guess([{ number: 48, state: 'MISSING' }]))[0]).toBe('Удаление зуба мудрости')
  expect(names(guess([{ number: 74, state: 'MISSING' }]))[0]).toBe('Удаление молочного зуба')
})

test('этап плана точнее догадки, частая услуга — раньше редкой', () => {
  const crown = [{ number: 16, state: 'CROWN' as const }]
  expect(names(guess(crown, { popular: [9] }))[0]).toBe('Коронка металлокерамическая')
  expect(names(guess(crown, { popular: [9], steps: [{ id: 1, tooth: 16, title: 'Коронка', serviceTypeId: 8, stage: 1 }] }))).toEqual(['Коронка циркониевая'])
})

test('зуб уже в услуге или услуга без зуба — не навязываем; ортодонту — как в прошлый раз', () => {
  const line = { id: 1, serviceTypeId: 1, name: 'Лечение кариеса', qty: 1, teeth: [36] }
  expect(guess([{ number: 36, state: 'FILLING' }], { lines: [line] })).toEqual([])
  expect(guess([{ number: 36, state: 'FILLING' }, { number: 46, state: 'MISSING' }], { lines: [line] })).toMatchObject([{ service: { id: 4 }, teeth: [46] }])
  expect(guess([{ number: 36, state: 'FILLING' }], { lines: [{ ...line, teeth: [] }] })).toEqual([])
  expect(guess([], { last: { serviceName: 'Активация брекетов' } })).toMatchObject([{ service: { id: 10 }, teeth: [], from: 'last' }])
  expect(guess([], { last: { serviceName: 'Лечение кариеса' } })).toEqual([])
})

test('подсказка объясняет себя: какие зубы, чего не хватает и что сделает кнопка', () => {
  expect(whyGuessed(guess([{ number: 36, state: 'FILLING' }]))).toBe('Зуб 36 отмечен, а услуга не выбрана. Нажмите нужную, чтобы вписать:')
  expect(whyGuessed(guess([{ number: 24, state: 'FILLING' }, { number: 23, state: 'FILLING' }, { number: 46, state: 'MISSING' }])))
    .toBe('Зубы 23, 24, 46 отмечены, а услуга не выбрана. Нажмите нужную, чтобы вписать:')
  expect(whyGuessed(guess([], { last: { serviceName: 'Активация брекетов' } }))).toBe('Услуга не выбрана. В прошлый раз была эта — нажмите, чтобы вписать:')
})

test('карточка приёма: одно нажатие вписывает услугу с зубом', async () => {
  let visit: Schemas['AppointmentView'] = appointment(10, 1, '09:30', 'Бакыт М.', { status: 'DONE' })
  let sent: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json(CATALOG)),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json([{ number: 36, state: 'FILLING' }])),
    http.post('*/api/appointments/10/services', async ({ request }) => {
      sent = await request.json()
      visit = { ...visit, serviceName: 'Лечение кариеса', services: [{ id: 5, serviceTypeId: 1, name: 'Лечение кариеса', qty: 1, teeth: [36] }] }
      return HttpResponse.json(visit)
    }),
  )
  renderApp()
  await userEvent.click((await screen.findAllByRole('button', { name: /Бакыт М\./ }))[0]!)
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const hint = await within(panel).findByRole('group', { name: 'Альтрон подсказывает услугу' })
  expect(hint).toHaveTextContent('Зуб 36 отмечен, а услуга не выбрана')
  const button = within(hint).getByRole('button', { name: 'Вписать: Лечение кариеса, зуб 36' })
  expect(button).toHaveTextContent(/36 · 3.500 сом/)
  await userEvent.click(button)
  await waitFor(() => expect(sent).toEqual({ serviceTypeId: 1, teeth: [36], qty: 1 }))
  await waitFor(() => expect(within(panel).queryByRole('group', { name: 'Альтрон подсказывает услугу' })).not.toBeInTheDocument())
})

test('вечером: чего не хватает сегодняшним приёмам', () => {
  const done = { status: 'DONE' as const, serviceName: 'Осмотр', paidSom: 500 }
  const day = [appointment(1, 1, '09:00', 'А', { status: 'DONE' }), appointment(2, 1, '10:00', 'Б', { ...done, paidSom: undefined }), appointment(3, 1, '11:00', 'В', done),
    appointment(4, 1, '11:30', 'Г', { status: 'CANCELLED' })]
  const evening = Date.parse(day[2]!.endAt) + 60_000
  const gaps = dayGaps(day, evening, true)!
  expect(gapsText(gaps)).toBe('1 приём без услуги, 2 без оплаты')
  expect(nextGap(gaps).id).toBe(1)
  // Деньги принимает регистратура — про оплату не спрашиваем
  expect(gapsText(dayGaps(day, evening, false)!)).toBe('1 приём без услуги')
  expect(gapsText(dayGaps([...day.slice(2), appointment(5, 1, '08:00', 'Д')], evening, true)!)).toBe('1 приём не отмечен')
  // Приём ещё впереди или всё заполнено — молчим
  expect(dayGaps([...day, appointment(6, 1, '15:00', 'Е')], evening, true)).toBeNull()
  expect(dayGaps([day[2]!], evening, true)).toBeNull()
})

test('вечерняя карточка над расписанием: «Заполнить» открывает приём, «Не сейчас» — до завтра', async () => {
  localStorage.removeItem('dental.dayWrapLater')
  const visit = appointment(10, 1, '09:30', 'Бакыт М.', { status: 'DONE', paidSom: 500 })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [visit] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
  )
  renderApp()
  const card = await screen.findByRole('region', { name: 'Альтрон: заполнить день' })
  expect(card).toHaveTextContent('сегодня 1 приём без услуги')
  await userEvent.click(within(card).getByRole('button', { name: 'Заполнить' }))
  expect(await screen.findByRole('complementary', { name: 'Карточка приёма' })).toHaveTextContent('Бакыт М.')
  await userEvent.click(within(card).getByRole('button', { name: 'Не сейчас' }))
  expect(screen.queryByRole('region', { name: 'Альтрон: заполнить день' })).not.toBeInTheDocument()
  expect(localStorage.getItem('dental.dayWrapLater')).toMatch(/^\d{4}-\d\d-\d\d$/)
  localStorage.removeItem('dental.dayWrapLater')
})
