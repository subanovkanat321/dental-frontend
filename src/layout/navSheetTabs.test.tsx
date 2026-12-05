import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { innerTabInHash, innerTabsOf } from './nav'
import { NAV_TABS_KEY } from './NavSheet'
import { SUB_HINT_KEY } from './section'

/**
 * Вкладки внутри подраздела в листе подразделов (телефон, 2026-11-30, владелец: «может тут добавим возможность раскрыть
 * подвкладки?»): «⌄» у строки раскрывает вкладки, нажатие на вкладку — сразу туда (#/раздел/подраздел/вкладка).
 * Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

beforeAll(warmSections, 60_000)

beforeEach(() => {
  phone()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  localStorage.setItem(SUB_HINT_KEY, 'seen')
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const sheetOf = (title: string) => screen.getByRole('menu', { name: `Подразделы: ${title}` })
const openSheet = async (title: string) => {
  const bar = await screen.findByRole('navigation', { name: `Подразделы: ${title}` })
  await userEvent.click(await within(bar).findByRole('button', { name: new RegExp(`^${title} · .*: выбрать подраздел`) }))
  return sheetOf(title)
}
const tabsOf = (sheet: HTMLElement, name: string) => within(sheet).queryByRole('group', { name: `Вкладки: ${name}` })

test('«Пациенты → Позвать снова ⌄»: открытый подраздел раскрыт, открытая карточка подсвечена; вкладка — сразу на неё', async () => {
  window.location.hash = '/patients/comeback/debt'
  renderApp()
  const sheet = await openSheet('Пациенты')
  const expand = within(sheet).getByRole('button', { name: 'Показать вкладки: Позвать снова' })
  expect(expand).toHaveAttribute('aria-expanded', 'true')
  const group = tabsOf(sheet, 'Позвать снова')!
  const names = within(group).getAllByRole('menuitem').map((a) => a.textContent)
  expect(names).toEqual(['План есть, не записались', 'Все', 'Бросили лечение', 'План отправлен', 'Отменили', 'Не пришли', 'Пора на осмотр', 'Не были 6+ месяцев', 'Долг✓', 'День рождения в этом месяце'])
  expect(within(group).getByRole('menuitem', { name: 'Долг' })).toHaveAttribute('aria-current', 'page')
  expect(within(group).getByRole('menuitem', { name: 'Отменили' })).toHaveAttribute('href', '#/patients/comeback/cancelled')
  // У «Все» свой адрес (2026-12-05): без карточки открывается «План есть, не записались», когда там кто-то есть
  expect(within(group).getByRole('menuitem', { name: 'Все' })).toHaveAttribute('href', '#/patients/comeback/all')
  expect(within(group).getByRole('menuitem', { name: 'План есть, не записались' })).toHaveAttribute('href', '#/patients/comeback/plan')
  // У других подразделов вкладок нет — и «⌄» нет
  expect(within(sheet).getAllByRole('button', { name: /^Показать вкладки/ })).toHaveLength(1)

  await userEvent.click(within(group).getByRole('menuitem', { name: 'Отменили' }))
  expect(window.location.hash).toBe('#/patients/comeback/cancelled')
  expect(screen.queryByRole('menu', { name: /^Подразделы/ })).not.toBeInTheDocument()
})

test('«⌄» сворачивает и раскрывает вкладки; выбор помнится на устройстве; строка подраздела по-прежнему открывает подраздел', async () => {
  window.location.hash = '/patients/comeback/all'
  renderApp()
  let sheet = await openSheet('Пациенты')
  const expand = within(sheet).getByRole('button', { name: 'Показать вкладки: Позвать снова' })
  // Открытая карточка «Все» подсвечена
  expect(within(tabsOf(sheet, 'Позвать снова')!).getByRole('menuitem', { name: 'Все' })).toHaveAttribute('aria-current', 'page')
  await userEvent.click(expand)
  expect(expand).toHaveAttribute('aria-expanded', 'false')
  expect(tabsOf(sheet, 'Позвать снова')).not.toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem(NAV_TABS_KEY)!)).toEqual({ 'patients/comeback': false })
  // Клавиатура: → раскрывает, ← сворачивает
  const row = within(sheet).getByRole('menuitem', { name: /^Позвать снова/ })
  row.focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(tabsOf(sheet, 'Позвать снова')).toBeInTheDocument()
  await userEvent.keyboard('{ArrowLeft}')
  expect(tabsOf(sheet, 'Позвать снова')).not.toBeInTheDocument()

  await userEvent.click(within(sheet).getByRole('menuitem', { name: 'Записаны' }))
  expect(window.location.hash).toBe('#/patients/booked')
  sheet = await openSheet('Пациенты')
  // Свернул сам — так и осталось
  expect(within(sheet).getByRole('button', { name: 'Показать вкладки: Позвать снова' })).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(within(sheet).getByRole('menuitem', { name: /^Позвать снова/ }))
  expect(window.location.hash).toBe('#/patients/comeback')
})

test('«Настройки»: пункт с вкладками раскрывается, вкладка ведёт на #/settings/<пункт>/<вкладка>', async () => {
  window.location.hash = '/settings/messages/debt'
  renderApp()
  const sheet = await openSheet('Настройки')
  // Открытый пункт раскрыт сам, «О долге» подсвечена; другие пункты свёрнуты
  const messages = tabsOf(sheet, 'Сообщения пациентам')!
  expect(within(messages).getByRole('menuitem', { name: 'Напоминание о долге' })).toHaveAttribute('aria-current', 'page')
  expect(tabsOf(sheet, 'Привлечение пациентов')).not.toBeInTheDocument()
  // У «Главного» вкладок нет
  expect(within(sheet).queryByRole('button', { name: 'Показать вкладки: Главное' })).not.toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Показать вкладки: Привлечение пациентов' }))
  const attract = tabsOf(sheet, 'Привлечение пациентов')!
  // В другом пункте открытой вкладки нет
  expect(within(attract).getAllByRole('menuitem').filter((a) => a.getAttribute('aria-current'))).toHaveLength(0)
  await userEvent.click(within(attract).getByRole('menuitem', { name: 'Дни рождения' }))
  expect(window.location.hash).toBe('#/settings/attract/birthdays')
  expect(await screen.findByRole('tab', { name: 'Дни рождения', selected: true })).toBeInTheDocument()
})

test('вкладки — по тем же правам, что на страницах: роль, ассистент, частная практика', () => {
  const titles = (...a: Parameters<typeof innerTabsOf>) => innerTabsOf(...a).map((t) => t.key)
  // Руководитель — все вкладки
  expect(titles('settings', 'attract', me)).toEqual(['sources', 'promo', 'maps', 'site-widget', 'referral', 'birthdays', 'comeback-auto', 'second-opinion', 'cashback', 'patient-news'])
  // Врач без руководства — только свои: «Откуда узнают» и «Промокоды»; «Сообщения пациентам» — не его
  const doctor = { ...me, admin: false }
  expect(titles('settings', 'attract', doctor)).toEqual(['sources', 'promo', 'maps', 'site-widget'])
  expect(titles('settings', 'messages', doctor)).toEqual([])
  // Ассистенту: у «Привлечения» одна вкладка — раскрывать нечего; «Позвать снова» у него нет (у него «Профосмотр»)
  const assistant: typeof me = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }
  expect(titles('settings', 'attract', assistant)).toEqual([])
  expect(titles('patients', 'comeback', assistant)).toEqual([])
  expect(titles('patients', 'comeback', me)).toHaveLength(10)
  // Частная практика: без «Скидок» и «Правки приёмов»; открытая по ссылке — на месте
  expect(titles('settings', 'patients', me, { lean: 'solo' })).toEqual([])
  expect(titles('settings', 'patients', me, { lean: 'solo', active: 'discounts' })).toEqual(['tags', 'discounts'])
  expect(titles('settings', 'visits', me, { lean: 'solo' })).toEqual(['visit-templates', 'plan-templates'])
  // Рабочее время — три вида; у остальных подразделов вкладок нет
  expect(titles('clinic', 'hours', me)).toEqual(['template', 'week', 'timeoff'])
  expect(titles('cash', 'money', me)).toEqual([])
})

test('открытая вкладка по адресу; «Рабочее время» — и по старым #/clinic/shifts, #/clinic/timeoff', () => {
  window.location.hash = '/settings/messages/debt'
  expect(innerTabInHash('settings', 'messages')).toBe('debt')
  expect(innerTabInHash('settings', 'attract')).toBeUndefined()
  window.location.hash = '/patients/comeback'
  expect(innerTabInHash('patients', 'comeback')).toBeNull()
  window.location.hash = '/clinic/shifts'
  expect(innerTabInHash('clinic', 'hours')).toBe('week')
  window.location.hash = '/clinic/timeoff'
  expect(innerTabInHash('clinic', 'hours')).toBe('timeoff')
  window.location.hash = '/clinic/hours/d12'
  expect(innerTabInHash('clinic', 'hours')).toBeNull()
  window.location.hash = '/schedule'
  expect(innerTabInHash('clinic', 'hours')).toBeUndefined()
})
