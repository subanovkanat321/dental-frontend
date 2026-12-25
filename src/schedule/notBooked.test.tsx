import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test } from 'vitest'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { pickDate } from '../test/date'
import { appointment, me, openBooked, renderApp, pickTime, servicesChosen } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { callbacksOn, laterText, savedText } from './callbacksModel'
import { linkHash, readDeepLink } from '../lib/deepLink'

type Lead = Schemas['LeadView']
type Patient = Schemas['PatientView']

/**
 * «Не записался» в «Новой записи» и «📞 Перезвонить» сверху «Пациенты → Задачи» (с 2026-12-09; раньше своя вкладка).
 * Люди и номера — вымышленные (+996 700 000 0xx, как в демо).
 */

function lead(id: number, extra: Partial<Lead>): Lead {
  const now = new Date().toISOString()
  return {
    id, phone: `9967000000${String(id).padStart(2, '0')}`, channel: 'CALL', status: 'THINKING', due: false, overdue: false, responsibleId: 111,
    responsibleName: 'Айгерим', createdByName: 'Айгерим', createdAt: now, updatedAt: now, statusTitle: 'Думает', mine: true, ...extra,
  }
}

const nurlan: Patient = { id: 7, fullName: 'Нурлан Тестов', phone: '996700000071', telegram: false }

function backend({ leads = [] as Lead[], found = [] as Patient[], profile = me } = {}) {
  const sent: { url: string; body: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(profile)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/leads', () => HttpResponse.json(leads)),
    http.post('*/api/patients/search', () => HttpResponse.json(found)),
    http.post('*/api/patients', async ({ request }) => {
      const body = await request.json() as { fullName: string }
      sent.push({ url: 'patient', body })
      return HttpResponse.json({ id: 50, fullName: body.fullName, telegram: false } satisfies Patient, { status: 201 })
    }),
    http.post('*/api/leads', async ({ request }) => {
      sent.push({ url: 'lead', body: await request.json() })
      return HttpResponse.json(lead(99, {}), { status: 201 })
    }),
    http.post('*/api/leads/:id/status', async ({ request, params }) => {
      sent.push({ url: `status ${String(params.id)}`, body: await request.json() })
      return HttpResponse.json(leads.find((l) => l.id === Number(params.id))!)
    }),
  )
  return sent
}

async function openNew() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: '＋ Новая запись' }))
  return screen.getByRole('complementary', { name: 'Новая запись' })
}

afterEach(() => {
  window.location.hash = ''
})

test('по умолчанию — обычная запись; «Не записался»: день, время и врач прячутся, «Перезвонить» — завтра, новый пациент без номера', async () => {
  const sent = backend()
  const panel = await openNew()
  const toggle = within(panel).getByRole('switch', { name: 'Не записался — сохранить как обращение' })
  expect(toggle).not.toBeChecked()
  expect(within(panel).getByRole('group', { name: 'Когда' })).toBeInTheDocument()

  await userEvent.type(within(panel).getByRole('searchbox', { name: 'Имя или номер' }), 'Айжан Тестова')
  await userEvent.click(await within(panel).findByRole('button', { name: '＋ Новый пациент «Айжан Тестова»' }))
  await userEvent.click(toggle)
  expect(within(panel).queryByRole('group', { name: 'Когда' })).toBeNull()
  expect(within(panel).queryByRole('group', { name: 'Врач' })).toBeNull()
  // Без «Что ответил» не сохранить — скажем
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить обращение' }))
  expect(await within(panel).findByRole('alert')).toHaveTextContent('Выберите, что ответил пациент')

  await userEvent.click(within(panel).getByRole('button', { name: 'Перезвонить' }))
  expect(within(panel).getByLabelText('Когда перезвонить')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'WhatsApp' }))
  await userEvent.type(within(panel).getByLabelText(/Комментарий/), 'цена импланта')
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить обращение' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено: перезвонить завтра')
  expect(screen.queryByRole('complementary', { name: 'Новая запись' })).toBeNull()
  expect(sent).toEqual([
    { url: 'patient', body: expect.objectContaining({ fullName: 'Айжан Тестова', phone: '' }) },
    { url: 'lead', body: { patientId: 50, fullName: 'Айжан Тестова', channel: 'WHATSAPP', wish: 'цена импланта', status: 'THINKING',
      callbackAt: slotInstant(addDays(todayIn(), 1), 600) } },
  ])
})

test('«Спросил цену» у найденного пациента — «Думает» с пометкой; «Отказался» — комментарий становится причиной', async () => {
  const sent = backend({ found: [nurlan] })
  const panel = await openNew()
  await userEvent.type(within(panel).getByRole('searchbox', { name: 'Имя или номер' }), 'Нур')
  await userEvent.click(await within(panel).findByRole('button', { name: /Нурлан Тестов/ }))
  await userEvent.click(within(panel).getByRole('switch', { name: /Не записался/ }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Спросил цену' }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить обращение' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено: спросил цену')
  expect(sent).toEqual([{ url: 'lead', body: { patientId: 7, fullName: 'Нурлан Тестов', channel: 'CALL', wish: 'Спросил цену', status: 'THINKING' } }])
  expect(savedText('refused', todayIn())).toBe('Сохранено: отказался')
})

test('«Записать позже»: врач и услуга из формы, примерный день и время — в обращении', async () => {
  const sent = backend({ found: [nurlan] })
  server.use(http.get('*/api/service-types', () => HttpResponse.json([
    { id: 3, name: 'Осмотр', durationMinutes: 30, priceSom: 500, active: true },
    { id: 4, name: 'Чистка', durationMinutes: 60, priceSom: 2500, active: true },
  ] satisfies Schemas['ServiceTypeView'][])))
  const panel = await openNew()
  await userEvent.type(within(panel).getByRole('searchbox', { name: 'Имя или номер' }), 'Нур')
  await userEvent.click(await within(panel).findByRole('button', { name: /Нурлан Тестов/ }))
  await userEvent.click(within(panel).getByRole('switch', { name: /Не записался/ }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Записать позже' }))
  const later = within(panel).getByRole('group', { name: 'Записать позже' })
  await choose(within(later).getByRole('combobox', { name: 'Врач' }), 'Дастан Т.')
  await choose(within(later).getByRole('combobox', { name: 'Услуга' }), 'Чистка')
  await userEvent.type(within(later).getByRole('textbox', { name: /Время/ }), 'после 18:00')
  // Срок — чипом, без календаря
  await userEvent.click(within(later).getByRole('button', { name: 'Через месяц' }))
  expect(within(later).getByRole('button', { name: 'Через месяц' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить обращение' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено: записать позже, напомним')
  const inMonth = addDays(todayIn(), 30)
  expect(sent).toEqual([{ url: 'lead', body: { patientId: 7, fullName: 'Нурлан Тестов', channel: 'CALL', status: 'THINKING',
    callbackAt: slotInstant(inMonth, 600), wantDoctorId: 2, wantServiceId: 4, wantOn: inMonth, wantTime: 'после 18:00' } }])
})

test('«Записать позже» в списке и «Записать» — врач, услуга и день из обращения', async () => {
  const day = addDays(todayIn(), 2)
  const want = { patientId: 7, patientName: 'Нурлан Тестов', due: true, callbackAt: new Date().toISOString(),
    wantDoctorId: 2, wantDoctorName: 'Дастан Т.', wantServiceId: 4, wantServiceName: 'Чистка', wantOn: day, wantTime: 'после 18:00' }
  backend({ leads: [lead(6, want)] })
  const slotsAsked: string[] = []
  server.use(
    http.get('*/api/leads/6', () => HttpResponse.json(lead(6, want))),
    http.get('*/api/appointments/by-patient/7', () => HttpResponse.json({ patient: nurlan, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] })),
    http.get('*/api/service-types', () => HttpResponse.json([{ id: 4, name: 'Чистка', durationMinutes: 60, priceSom: 2500, active: true }] satisfies Schemas['ServiceTypeView'][])),
    http.get('*/api/slots', ({ request }) => {
      slotsAsked.push(new URL(request.url).search)
      return HttpResponse.json({ workingDay: true, breaks: [], starts: [], free: [] })
    }),
  )
  window.location.hash = '/patients/calls'
  renderApp()
  const item = await within(await screen.findByRole('region', { name: 'Перезвонить' })).findByRole('listitem', { name: 'Нурлан Тестов' })
  expect(item).toHaveTextContent('Записать позже: Дастан Т. · Чистка · ~послезавтра, после 18:00')
  await userEvent.click(within(item).getByRole('button', { name: 'Записать' }))
  const form = await screen.findByRole('complementary', { name: 'Новая запись' })
  await waitFor(() => expect(within(within(form).getByRole('group', { name: 'Врач' })).getByRole('button', { name: 'Дастан Т.' })).toHaveAttribute('aria-pressed', 'true'))
  await waitFor(() => expect(servicesChosen(form)).toHaveTextContent('Чистка'))
  await waitFor(() => expect(slotsAsked.some((q) => q.includes(`date=${day}`) && q.includes('doctorId=2'))).toBe(true))
  expect(laterText({ wantTime: 'утром' }, todayIn())).toBe('Записать позже: утром')
  expect(laterText({}, todayIn())).toBeNull()
})

test('ассистенту переключателя «Не записался» нет', async () => {
  backend({ profile: { ...me, admin: false, doctorId: undefined, assistantOf: [1] } })
  const panel = await openNew()
  expect(within(panel).queryByRole('switch', { name: /Не записался/ })).toBeNull()
})

test('«Пациенты → Задачи» → «📞 Перезвонить»: «Позвонить», «Не записался» → «Не дозвонились» на завтра, «Закрыть»', async () => {
  const yesterday = slotInstant(addDays(todayIn(), -1), 11 * 60)
  const sent = backend({ leads: [
    lead(1, { patientId: 7, patientName: 'Нурлан Тестов', callbackAt: yesterday, due: true, overdue: true, wish: 'Спросил цену' }),
    lead(2, { fullName: 'Гулина', status: 'NEW', phone: undefined, statusTitle: 'Новое' }),
    // На послезавтра — сегодня не показываем
    lead(3, { fullName: 'Бакыт', callbackAt: slotInstant(addDays(todayIn(), 2), 600) }),
  ] })
  window.location.hash = '/patients/tasks'
  renderApp()
  // С 2026-12-09 — блок сверху «Задач» (раньше своя вкладка «Перезвонить»)
  const dialog = await screen.findByRole('region', { name: 'Перезвонить' })
  const first = await within(dialog).findByRole('listitem', { name: 'Нурлан Тестов' })
  expect(within(dialog).getByRole('heading', { name: /📞 Перезвонить/ })).toHaveTextContent('2')
  expect(first).toHaveTextContent('Спросил цену')
  expect(within(first).getByText(/вчера, 11:00/)).toHaveClass('overdue')
  expect(within(first).getByRole('link', { name: 'Позвонить: Нурлан Тестов' })).toHaveAttribute('href', 'tel:+996700000001')
  // Без номера — позвонить нельзя, но записать и отметить можно
  const second = within(dialog).getByRole('listitem', { name: 'Гулина' })
  expect(within(second).getByRole('button', { name: 'Нет номера' })).toBeDisabled()

  await userEvent.click(within(first).getByRole('button', { name: 'Не записался' }))
  await userEvent.click(within(first).getByRole('button', { name: 'Не дозвонились' }))
  await userEvent.click(within(first).getByRole('button', { name: 'Сохранить' }))
  await userEvent.click(within(second).getByRole('button', { name: 'Закрыть: Гулина' }))
  await waitFor(() => expect(sent).toEqual([
    { url: 'status 1', body: { status: 'NO_ANSWER', callbackAt: slotInstant(addDays(todayIn(), 1), 600) } },
    { url: 'status 2', body: { status: 'THINKING' } },
  ]))
})

test('«Записать» из списка — «Новая запись» на карточку обращения, запись уходит с fromLeadId', async () => {
  backend({ leads: [lead(5, { patientId: 7, patientName: 'Нурлан Тестов', due: true, callbackAt: new Date().toISOString() })] })
  const at = (h: number) => slotInstant(todayIn(), h * 60)
  const created: unknown[] = []
  server.use(
    http.get('*/api/appointments/by-patient/7', () => HttpResponse.json({ patient: nurlan, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] })),
    http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, breaks: [], starts: [at(23)], free: [{ start: at(23), end: at(23) }] })),
    http.post('*/api/appointments', async ({ request }) => {
      created.push(await request.json())
      return HttpResponse.json(appointment(55, 1, '10:00', 'Нурлан Тестов'), { status: 201 })
    }),
  )
  server.use(http.get('*/api/leads/5', () => HttpResponse.json(lead(5, { patientId: 7, patientName: 'Нурлан Тестов', due: true }))))
  window.location.hash = '/patients/calls'
  renderApp()
  await userEvent.click(await within(await screen.findByRole('region', { name: 'Перезвонить' })).findByRole('button', { name: 'Записать' }))
  const form = await screen.findByRole('complementary', { name: 'Новая запись' })
  expect(form).toHaveTextContent('Нурлан Тестов')
  // Из обращения «Не записался» не предлагаем — для этого есть список
  expect(within(form).queryByRole('switch', { name: /Не записался/ })).toBeNull()
  await pickTime(form, '23:00')
  await userEvent.click(within(form).getByRole('button', { name: /^Записать( ·|$)/ }))
  expect(await openBooked()).toBeInTheDocument()
  expect(created).toEqual([expect.objectContaining({ patientId: 7, fromLeadId: 5 })])
})

test.each(['/patients/leads', '/patients/calls', '/schedule/calls'])('старый адрес %s (вкладка «Перезвонить», окно в расписании) — «Задачи» с обращениями', async (old) => {
  backend({ leads: [lead(1, { fullName: 'Гулина', due: true, callbackAt: new Date().toISOString() })] })
  window.location.hash = old
  renderApp()
  const block = await screen.findByRole('region', { name: 'Перезвонить' })
  expect(await within(block).findByText('Гулина')).toBeInTheDocument()
  expect(window.location.hash).toBe('#/patients/tasks')
  expect(screen.queryByRole('link', { name: /^Перезвонить/ })).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('кому перезвонить в день: сегодня — сегодня, просроченные и новые без даты; будущий день — его; прошлый — никого', () => {
  const today = todayIn()
  const tomorrow = addDays(today, 1)
  const list = [
    lead(1, { due: true, callbackAt: slotInstant(today, 900) }),
    lead(2, { due: true, overdue: true, callbackAt: slotInstant(addDays(today, -2), 600) }),
    lead(3, { status: 'NEW', statusTitle: 'Новое' }),
    lead(4, { callbackAt: slotInstant(tomorrow, 600) }),
    lead(5, { status: 'REFUSED', due: false }),
  ]
  expect(callbacksOn(list, today, today).map((l) => l.id)).toEqual([2, 1, 3])
  expect(callbacksOn(list, tomorrow, today).map((l) => l.id)).toEqual([4])
  expect(callbacksOn(list, addDays(today, -1), today)).toEqual([])
})

test('цепочка фокуса: имя → «Далее» → номер → полный номер → дата рождения → услуга → время → «Записать»', async () => {
  backend()
  server.use(
    http.get('*/api/service-types', () => HttpResponse.json([{ id: 3, name: 'Осмотр', durationMinutes: 30, priceSom: 500, active: true }] satisfies Schemas['ServiceTypeView'][])),
    http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, breaks: [], starts: [slotInstant(todayIn(), 23 * 60)], free: [] })),
  )
  const panel = await openNew()
  await userEvent.type(within(panel).getByRole('searchbox', { name: 'Имя или номер' }), '0700000099')
  await userEvent.click(await within(panel).findByRole('button', { name: '＋ Новый пациент «0700000099»' }))
  // Ввели номер — он в телефоне, курсор — в имени; «Далее» на клавиатуре — следующий шаг
  const name = within(panel).getByLabelText('Имя и фамилия')
  expect(name).toHaveFocus()
  expect(within(panel).getByRole('textbox', { name: 'Телефон' })).toHaveValue('700 000 099')
  await userEvent.type(name, 'Айжан{Enter}')
  expect(within(panel).getByRole('textbox', { name: 'Телефон' })).toHaveFocus()
  // Номер набран целиком (заново) — сам переход к дате рождения, выбрали её — к услуге
  await userEvent.clear(within(panel).getByRole('textbox', { name: 'Телефон' }))
  await userEvent.type(within(panel).getByRole('textbox', { name: 'Телефон' }), '700000098')
  const birth = within(panel).getByRole('button', { name: 'Дата рождения' })
  await waitFor(() => expect(birth).toHaveFocus())
  await pickDate(birth, '1990-05-15')
  const service = within(panel).getByRole('combobox', { name: 'Услуга' })
  await waitFor(() => expect(service).toHaveFocus())
  // Выбрали время — фокус на «Записать»
  await pickTime(panel, '23:00')
  expect(within(panel).getByRole('button', { name: /^Записать( ·|$)/ })).toHaveFocus()
})

test('«📞 Пора перезвонить» из бота (?screen=leads) — «Пациенты → Задачи» (обращения сверху)', () => {
  expect(readDeepLink('?screen=leads')).toEqual({ page: 'patients', tab: 'tasks' })
  expect(linkHash({ page: 'patients', tab: 'tasks' })).toBe('patients/tasks')
})
