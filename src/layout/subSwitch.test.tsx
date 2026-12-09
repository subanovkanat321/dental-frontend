import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { LAST_SUB_KEY } from '../lib/sub'
import { SUB_HINT_KEY } from './section'

/**
 * Подразделы. С 2026-11-30 и на телефоне, и на компьютере — все вкладки над страницей, строками, в постоянном порядке
 * (открытая подсвечена на месте). Телефон: нажатие на раздел в нижнем меню — лист подразделов (layout/NavSheet.tsx) в том
 * же порядке, последний открытый подсвечен; один подраздел — сразу переход. Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

/**
 * В jsdom нет раскладки: размеры панели задаём сами. `fits` — вкладки влезают в строку (390px); иначе
 * каждая вкладка шириной 100px, видно 300px строки — справа скрыты все с 4-й.
 */
function layout(fits: boolean) {
  const tabIndex = (el: HTMLElement) => [...(el.parentElement?.children ?? [])].indexOf(el)
  const props: Record<string, (el: HTMLElement) => number> = {
    offsetWidth: (el) => (el.classList.contains('sub-tabs-list') ? (fits ? 300 : 900) : el.classList.contains('sub-tab') ? 100 : 0),
    offsetLeft: (el) => (el.classList.contains('sub-tab') ? tabIndex(el) * 100 : 0),
    clientWidth: (el) => (el.classList.contains('sub-tabs') ? 390 : el.classList.contains('sub-tabs-scroll') ? (fits ? 390 : 300) : 0),
    scrollWidth: (el) => (el.classList.contains('sub-tabs-scroll') ? (fits ? 390 : 900) : 0),
  }
  for (const [name, get] of Object.entries(props)) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return get(this) } })
  }
}

/** Свои свойства HTMLElement.prototype до подмены (clientWidth и scrollWidth — у Element, их просто убираем) */
const own = Object.fromEntries(['offsetWidth', 'offsetLeft', 'clientWidth', 'scrollWidth']
  .map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]))

// Ленивые разделы — заранее, со своим сроком: иначе под нагрузкой первый тест каждого раздела ждёт их сборку в 5 с findBy
beforeAll(warmSections, 60_000)

beforeEach(() => {
  phone()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  // Подсказку уже видели — кроме тестов про неё
  localStorage.setItem(SUB_HINT_KEY, 'seen')
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  for (const [name, d] of Object.entries(own)) {
    if (d) Object.defineProperty(HTMLElement.prototype, name, d)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
  }
})

const tabs = (title: string) => screen.findByRole('navigation', { name: `Подразделы: ${title}` })
const names = (row: HTMLElement) => within(row).getAllByRole('link').map((a) => a.firstChild?.textContent)
const bottomNav = () => screen.findByRole('navigation', { name: 'Разделы' })
const navButton = async (title: string) => within(await bottomNav()).getByRole('button', { name: new RegExp(`^${title}`) })
const sheetOf = (title: string) => screen.getByRole('menu', { name: `Подразделы: ${title}` })
const noSheet = () => expect(screen.queryByRole('menu', { name: /^Подразделы/ })).not.toBeInTheDocument()
/** Названия строк листа по порядку (без чисел и отметок) */
const rows = (sheet: HTMLElement) => within(sheet).getAllByRole('menuitem').filter((a) => a.classList.contains('nav-sheet-item')).map((a) => a.querySelector('.nav-sheet-title')?.textContent)

test('телефон: над страницей — строка «Пациенты · Записаны ▾»; нажатие — лист на весь экран, порядок всегда тот же, открытый подсвечен на месте', async () => {
  server.use(
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 2 } satisfies Schemas['QuestionControllerNewCount'])),
    http.get('*/api/waitlist', () => HttpResponse.json([{ id: 1, durationMinutes: 0 }, { id: 2, durationMinutes: 0 }, { id: 3, durationMinutes: 0 }] satisfies Schemas['WaitlistView'][])),
  )
  window.location.hash = '/patients/booked'
  renderApp()
  const row = await tabs('Пациенты')
  // Строка-кнопка «Раздел · Подраздел ▾» (владелец 2026-11-30: «это же было в дропдауне»), вкладок строками нет
  const button = await within(row).findByRole('button', { name: /^Пациенты · Записаны: выбрать подраздел/ })
  expect(within(row).queryByRole('link', { name: 'Все' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Записаны' })).toHaveClass('sr-only')

  await userEvent.click(button)
  const sheet = sheetOf('Пациенты')
  expect(rows(sheet)).toEqual(ORDER)
  const lit = within(sheet).getByRole('menuitem', { name: 'Записаны · открыт сейчас' })
  expect(lit).toHaveAttribute('aria-current', 'page')
  expect(lit).toHaveFocus()
  // Открытый — заливкой и ✓, подсказка остаётся своя (2026-12-09: раньше «Открыт сейчас» заменял описание)
  expect(lit.querySelector('.nav-sheet-hint')).toHaveTextContent('У кого есть запись')
  // Две группы по смыслу: списки сверху, «Ответить и сделать» — ниже; запас в конце — над нижним меню
  expect([...sheet.querySelectorAll('.nav-group')].map((g) => g.textContent)).toEqual(['Списки пациентов', 'Ответить и сделать'])
  expect(sheet.lastElementChild).toHaveClass('nav-sheet-end')
  expect(await within(sheet).findByRole('menuitem', { name: 'Вопросы: 2 без ответа' })).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('menuitem', { name: 'Лист ожидания · 3' }))
  expect(window.location.hash).toBe('#/patients/waitlist')
  noSheet()
  expect(await screen.findByRole('heading', { name: 'Лист ожидания' })).toBeInTheDocument()

  // В следующий раз порядок тот же — открытый не поднимается наверх
  await userEvent.click(within(await tabs('Пациенты')).getByRole('button', { name: /^Пациенты · Лист ожидания: выбрать подраздел/ }))
  expect(rows(sheetOf('Пациенты'))).toEqual(ORDER)
})

// 2026-12-09: «Перезвонить» — в «Задачах», «Запросы» — в «Вопросах», «До и после» — в «Клинике»
const ORDER = ['Все', 'Записаны', 'Лист ожидания', 'Дни рождения', 'Позвать снова', 'Без бота', 'Вопросы', 'Задачи', 'Оценки']

test('телефон: нажатие на «Касса» внизу — лист подразделов, раздел не меняется до выбора; в следующий раз последний подсвечен на своём месте', async () => {
  window.location.hash = '/schedule'
  renderApp()
  // «Расписание» без подразделов — обычная кнопка, без меню
  expect(await navButton('Расписание')).not.toHaveAttribute('aria-haspopup')
  const cash = await navButton('Касса')
  expect(cash).toHaveAttribute('aria-haspopup', 'menu')
  expect(cash).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(cash)
  expect(cash).toHaveAttribute('aria-expanded', 'true')
  expect(window.location.hash).toBe('#/schedule')
  const sheet = sheetOf('Касса')
  // Ещё не выбирали — первым подраздел по умолчанию, без отметки «в прошлый раз»
  expect(rows(sheet)).toEqual(['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц'])
  expect(within(sheet).getAllByRole('menuitem')[0]).toHaveAccessibleName('Деньги')
  // У каждой строки своя иконка (украшение) и подсказка
  const items = within(sheet).getAllByRole('menuitem')
  for (const a of items) {
    expect(a.querySelector('svg.sub-ico')).toHaveAttribute('aria-hidden', 'true')
    expect(a.querySelector('.nav-sheet-hint')?.textContent).toBeTruthy()
  }
  expect(new Set(items.map((a) => a.querySelector('svg.sub-ico')!.innerHTML)).size).toBe(items.length)
  await userEvent.click(within(sheet).getByRole('menuitem', { name: 'Должники' }))
  expect(window.location.hash).toBe('#/cash/debtors')
  noSheet()
  expect(cash).toHaveAttribute('aria-expanded', 'false')
  // Запомнено и на устройстве — только ключи подразделов
  expect(JSON.parse(localStorage.getItem(LAST_SUB_KEY) ?? '{}')).toMatchObject({ cash: 'debtors' })

  // Ушли в «Расписание» (сразу переход) и снова «Касса» — порядок прежний, «Должники» подсвечены на месте, «в прошлый раз»
  await userEvent.click(await navButton('Расписание'))
  expect(window.location.hash).toBe('#/schedule')
  noSheet()
  await userEvent.click(await navButton('Касса'))
  const again = sheetOf('Касса')
  expect(rows(again)).toEqual(['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц'])
  const lit = within(again).getByRole('menuitem', { name: 'Должники · в прошлый раз' })
  expect(lit).toHaveClass('first')
  expect(lit).toHaveFocus()
  expect(lit).not.toHaveAttribute('aria-current')
  await userEvent.click(lit)
  expect(window.location.hash).toBe('#/cash/debtors')
})

test('телефон: лист закрывают тот же раздел ещё раз, Esc, ✕ и нажатие мимо; другой раздел — его подразделы', async () => {
  window.location.hash = '/schedule'
  renderApp()
  const stock = await navButton('Склад')
  await userEvent.click(stock)
  expect(rows(sheetOf('Склад'))).toEqual(['Материалы', 'Расходы на склад', 'Заказ'])
  // Тот же раздел ещё раз — закрыть (меню под листом не закрыто фоном)
  await userEvent.click(stock)
  noSheet()
  expect(window.location.hash).toBe('#/schedule')

  await userEvent.click(stock)
  // Другой раздел — сразу его лист, без закрытия
  await userEvent.click(await navButton('Пациенты'))
  expect(screen.queryByRole('menu', { name: 'Подразделы: Склад' })).not.toBeInTheDocument()
  expect(sheetOf('Пациенты')).toBeInTheDocument()
  expect(stock).toHaveAttribute('aria-expanded', 'false')
  // Esc — закрыть, фокус обратно на кнопку раздела
  await userEvent.keyboard('{Escape}')
  noSheet()
  expect(await navButton('Пациенты')).toHaveFocus()

  await userEvent.click(stock)
  await userEvent.click(within(sheetOf('Склад')).getByRole('button', { name: 'Закрыть' }))
  noSheet()

  await userEvent.click(stock)
  await userEvent.click(sheetOf('Склад').parentElement!)
  noSheet()
  expect(window.location.hash).toBe('#/schedule')
})

test('телефон: «Ещё» и лист подразделов не открыты вместе', async () => {
  window.location.hash = '/schedule'
  renderApp()
  await userEvent.click(await navButton('Касса'))
  await userEvent.click(within(await bottomNav()).getByRole('button', { name: 'Ещё' }))
  noSheet()
  expect(screen.getByRole('dialog', { name: 'Ещё разделы' })).toBeInTheDocument()
  await userEvent.click(await navButton('Склад'))
  expect(screen.queryByRole('dialog', { name: 'Ещё разделы' })).not.toBeInTheDocument()
  expect(sheetOf('Склад')).toBeInTheDocument()
})

test('телефон: у «Кассы» без подразделов (регистратура без денег) — сразу переход, без листа', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })))
  window.location.hash = '/schedule'
  renderApp()
  const cash = await navButton('Касса')
  expect(cash).not.toHaveAttribute('aria-haspopup')
  await userEvent.click(cash)
  expect(window.location.hash).toBe('#/cash')
  noSheet()
})

test('телефон: «Настройки» — строка «Настройки · Главное ▾»; из «Ещё» — лист с группами подзаголовками и иконками', async () => {
  window.location.hash = '/settings'
  renderApp()
  const row = await tabs('Настройки')
  expect(within(row).getByRole('button', { name: /^Настройки · Главное: выбрать подраздел/ })).toBeInTheDocument()
  await userEvent.click(within(await bottomNav()).getByRole('button', { name: 'Ещё' }))
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Ещё разделы' })).getByRole('button', { name: 'Настройки' }))
  const sheet = await screen.findByRole('menu', { name: 'Подразделы: Настройки' })
  expect(rows(sheet)[0]).toBe('Главное')
  expect([...sheet.querySelectorAll('.nav-group')].map((p) => p.textContent)).toEqual(['Пациентам', 'Работа клиники', 'Аккаунт'])
  for (const a of within(sheet).getAllByRole('menuitem')) expect(a.querySelector('svg.sub-ico')).toHaveAttribute('aria-hidden', 'true')
  // Подсказки — из пунктов «Настроек»: что внутри, вкладками
  expect(within(sheet).getByRole('menuitem', { name: 'Клиника в Tish' })).toHaveTextContent('Коллеги, договор, импорт, ИИ')
  await userEvent.click(within(sheet).getByRole('menuitem', { name: 'Клиника в Tish' }))
  expect(window.location.hash).toBe('#/settings/account')
  expect(await screen.findByRole('tab', { name: 'Коллеги' })).toHaveAttribute('aria-selected', 'true')
})

test('компьютер: Касса — все 10 вкладок; Платформа — 8 вкладок владельца, старый адрес «Рассылки» — новая вкладка', async () => {
  vi.unstubAllGlobals()
  window.location.hash = '/cash'
  const first = renderApp()
  const row = await tabs('Касса')
  expect(names(row)).toEqual(['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц'])
  expect(within(row).getByRole('link', { name: 'Деньги' })).toHaveAttribute('aria-current', 'page')
  // «?» раздела — в конце строки вкладок; иконок во вкладках нет
  expect(within(row).getByRole('button', { name: /^Подсказка:/ })).toBeInTheDocument()
  expect(row.querySelector('.sub-ico')).toBeNull()
  // Кнопки разделов на компьютере — без меню: подразделы панелью при наведении
  expect(await navButton('Касса')).not.toHaveAttribute('aria-haspopup')
  first.unmount()

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctor: false, admin: false, platform: true, owner: true })))
  window.location.hash = '/platform/outreach'
  renderApp()
  const platform = await tabs('Платформа')
  expect(within(platform).getAllByRole('link').map((a) => a.textContent)).toEqual(['Клиники', 'Аналитика', 'Финансы', 'Обратная связь',
    'Рассылка клиникам', 'Здоровье', 'Расход ИИ', 'Настройки'])
  expect(within(platform).getByRole('link', { name: 'Рассылка клиникам' })).toHaveAttribute('aria-current', 'page')
  expect(window.location.hash).toBe('#/platform/mailing/one')
})

test('компьютер: вкладки не листаются вбок и без «⌄» — не влезли, переносятся строкой ниже', async () => {
  vi.unstubAllGlobals()
  layout(false)
  window.location.hash = '/patients'
  renderApp()
  const row = await tabs('Пациенты')
  expect(row).toHaveClass('sub-tabs-wrap')
  expect(row.querySelector('.sub-tabs-scroll')).toBeNull()
  expect(within(row).queryByRole('button', { name: /подразделы/ })).not.toBeInTheDocument()
  expect(names(row)).toEqual(ORDER)
})

test('компьютер: вкладки над страницей; открытая подсвечена на своём месте, порядок не меняется; подсказки нет', async () => {
  vi.unstubAllGlobals()
  localStorage.removeItem(SUB_HINT_KEY)
  window.location.hash = '/cash'
  renderApp()
  const row = await tabs('Касса')
  const order = names(row)
  expect(order).toHaveLength(9)
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  await userEvent.click(within(row).getByRole('link', { name: 'Приёмы за месяц' }))
  expect(window.location.hash).toBe('#/cash/report')
  const after = await tabs('Касса')
  expect(within(after).getByRole('link', { name: 'Приёмы за месяц' })).toHaveAttribute('aria-current', 'page')
  expect(names(after)).toEqual(order)
})
