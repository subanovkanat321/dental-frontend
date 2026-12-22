import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { leanOf, subsOf, visibleSubs } from './nav'

/**
 * Без команды (2026-11-30, владелец: «скрыть вещи, которые нужны только клиникам… слишком много вкладок для начала
 * путает»): частная практика (врач один в клинике) и врач в клинике «врачи работают отдельно» не видят вкладок для команды —
 * «Касса дня», «Зарплата», «Кресла»; «Задачи» — только если они есть. Адреса работают. Данные вымышленные.
 */

type Me = Schemas['BookingViewsMe']
const solo: Me = { ...me, doctors: [me.doctors![0]!] }
const independent: Me = { ...me, admin: false, doctorId: 2, clinic: { ...me.clinic!, independentDoctors: true } }
const person = (telegramId: number, role: string): Schemas['TaskControllerAssignee'] => ({ telegramId, fullName: `Сотрудник ${telegramId}`, role, me: telegramId === 1 })
const titles = (subs: { title: string }[]) => subs.map((s) => s.title)

beforeAll(warmSections, 60_000)

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

test('кто без команды: один врач-руководитель без регистратуры и других сотрудников; врач (не руководитель) «независимой» клиники', () => {
  expect(leanOf(solo, null)).toBe('solo')
  expect(leanOf(solo, 1)).toBe('solo')
  // Есть ассистент или руководитель без кресла — команда
  expect(leanOf(solo, 2)).toBeNull()
  expect(leanOf({ ...solo, hasReception: true }, null)).toBeNull()
  // Два врача — команда
  expect(leanOf(me, 1)).toBeNull()
  expect(leanOf(independent, 5)).toBe('independent')
  // Руководитель «независимой» клиники, регистратура и ассистент — как в команде
  expect(leanOf({ ...independent, admin: true }, 5)).toBeNull()
  expect(leanOf({ ...me, admin: false, reception: true, doctorId: undefined }, null)).toBeNull()
  expect(leanOf({ ...solo, admin: false, doctorId: undefined, assistantOf: [1] }, null)).toBeNull()
})

test('что прячем: «Касса дня», «Зарплата», у частной практики и «Мой заработок»; «Кресла»; «Задачи» — пока их нет; порядок прежний', () => {
  const cash = subsOf('cash', solo)
  expect(titles(visibleSubs('cash', cash, { lean: 'solo' }))).toEqual(['Деньги', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Приёмы за месяц', 'Отчёт за месяц'])
  // Открыли по адресу — вкладка на своём месте
  expect(titles(visibleSubs('cash', cash, { lean: 'solo', active: 'salary' }))).toEqual(['Деньги', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц'])
  // Врач «независимой» клиники: свои деньги — «Мой заработок» остаётся, видимость денег та же (Касса дня — только руководителю)
  expect(titles(visibleSubs('cash', subsOf('cash', independent), { lean: 'independent' }))).toEqual(['Деньги', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Приёмы за месяц'])
  const patients = subsOf('patients', solo)
  expect(titles(visibleSubs('patients', patients, { lean: 'solo' }))).not.toContain('Задачи')
  expect(titles(visibleSubs('patients', patients, { lean: 'solo', hasTasks: true }))).toContain('Задачи')
  expect(titles(visibleSubs('clinic', subsOf('clinic', solo), { lean: 'solo' }))).not.toContain('Кресла')
  // Команда — всё как было
  expect(visibleSubs('cash', subsOf('cash', me), { lean: null })).toEqual(subsOf('cash', me))
})

test('пустой склад: без «Расходов на склад» и «Заказа»; открытый по адресу — на месте; в других разделах ничего не прячем', () => {
  const stock = subsOf('stock', me)
  expect(titles(visibleSubs('stock', stock, { emptyStock: true }))).toEqual(['Остатки', 'Стерилизация'])
  expect(titles(visibleSubs('stock', stock, { emptyStock: true, active: 'purchase' }))).toEqual(['Остатки', 'Заказ', 'Стерилизация'])
  expect(visibleSubs('stock', stock, { emptyStock: false })).toEqual(stock)
  expect(visibleSubs('cash', subsOf('cash', me), { emptyStock: true })).toEqual(subsOf('cash', me))
})

test('частная практика: в «Кассе» нет «Касса дня», «Зарплаты», «Моего заработка»; #/cash/salary всё равно открывается; пришёл второй сотрудник — всё вернулось', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(solo)),
    http.get('*/api/tasks/assignees', () => HttpResponse.json([person(1, 'руководитель')])),
  )
  window.location.hash = '/cash'
  const first = renderApp()
  const tabs = () => screen.findByRole('navigation', { name: 'Подразделы: Касса' })
  const names = async () => within(await tabs()).getAllByRole('link').map((a) => a.textContent)
  await waitFor(async () => expect(await names()).toEqual(['Деньги', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Приёмы за месяц', 'Отчёт за месяц']))
  // «Задачи» у «Пациентов» — тоже нет (задач нет)
  await userEvent.click(within(screen.getByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: /^Пациенты/ }))
  const patients = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  expect(within(patients).queryByRole('link', { name: /^Задачи/ })).not.toBeInTheDocument()
  first.unmount()

  // Старая ссылка — открывается, вкладка на своём месте
  window.location.hash = '/cash/salary'
  const second = renderApp()
  expect(within(await tabs()).getByRole('link', { name: 'Зарплата' })).toHaveAttribute('aria-current', 'page')
  second.unmount()

  // Пришёл ассистент — команда: все вкладки
  server.use(http.get('*/api/tasks/assignees', () => HttpResponse.json([person(1, 'руководитель'), person(7, 'ассистент')])))
  window.location.hash = '/cash'
  renderApp()
  await waitFor(async () => expect(await names()).toEqual(['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц']))
})

test('врач «независимой» клиники: без «Зарплаты»; «Задачи» — когда они есть', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(independent)),
    http.get('*/api/tasks', () => HttpResponse.json([{
      id: 1, title: 'Позвонить', status: 'OPEN', assigneeId: 2, assigneeName: 'Дастан Т.', createdById: 2, createdByName: 'Дастан Т.',
      createdAt: '2026-11-30T04:00:00Z', overdue: false, mine: true, canEdit: true,
    }] satisfies Schemas['TaskView'][])),
  )
  window.location.hash = '/cash'
  const first = renderApp()
  const cash = await screen.findByRole('navigation', { name: 'Подразделы: Касса' })
  await waitFor(() => expect(within(cash).getAllByRole('link').map((a) => a.textContent)).toEqual(['Деньги', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Приёмы за месяц']))
  first.unmount()
  window.location.hash = '/patients'
  renderApp()
  const patients = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  expect(await within(patients).findByRole('link', { name: 'Задачи' })).toBeInTheDocument()
})
