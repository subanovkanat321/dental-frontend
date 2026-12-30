import { screen, waitFor, within } from '@testing-library/react'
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
const noSheet = () => expect(screen.queryByRole('menu', { name: /^Подразделы/ })).not.toBeInTheDocument()
/** Страница раздела (layout/SectionHub.tsx, с 2026-12-10 вместо листа плиток у «Пациентов», «Кассы» и «Склада») */
const hubOf = (title: string) => screen.getByRole('region', { name: `Раздел «${title}»` })
const noHub = () => expect(screen.queryByRole('region', { name: /^Раздел «/ })).not.toBeInTheDocument()
const hubLinks = (hub: HTMLElement) => within(hub).getAllByRole('link').filter((a) => a.classList.contains('hub-row'))
/** Названия строк подразделов по порядку (без чисел и подсказок) */
const rows = (hub: HTMLElement) => hubLinks(hub).map((a) => a.querySelector('.hub-title')?.textContent)
const backToSection = (title: string) => screen.getByRole('button', { name: `${title} — назад к разделу` })

test('телефон: строка «Пациенты · Записаны ▾» открывает страницу раздела: подразделы строками по группам с подсказками, порядок всегда тот же, открытый подсвечен', async () => {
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
  const hub = hubOf('Пациенты')
  // Страница, а не лист: шапка «‹ Пациенты», экран раздела под ней спрятан, листа нет
  noSheet()
  expect(backToSection('Пациенты')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Записаны', hidden: true }).closest('.hub-under')).toHaveAttribute('hidden')
  expect(rows(hub)).toEqual(ORDER)
  const lit = within(hub).getByRole('link', { name: 'Записаны — У кого есть запись' })
  expect(lit).toHaveAttribute('aria-current', 'page')
  expect(lit).toHaveClass('on')
  expect(lit).toHaveFocus()
  // Строка: значок в плашке, название и подсказка одной строкой под ним
  expect(lit.querySelector('.hub-ico svg.sub-ico')).toBeInTheDocument()
  expect(lit.querySelector('.hub-hint')).toHaveTextContent('У кого есть запись')
  // Две группы по смыслу — подзаголовками над своими карточками
  expect(within(hub).getAllByRole('heading', { level: 2 }).map((h) => h.textContent).slice(0, 2)).toEqual(['Списки пациентов', 'Ответить и сделать'])
  // «Рентген» — журнал, а не список пациентов: своя карточка снизу
  expect(within(hub).getByRole('heading', { level: 2, name: 'Журналы' })).toBeInTheDocument()
  expect(hub.querySelectorAll('.hub-rows')).toHaveLength(3)
  expect(await within(hub).findByRole('link', { name: 'Вопросы: 2 без ответа — Из бота и запросы города' })).toBeInTheDocument()
  await userEvent.click(within(hub).getByRole('link', { name: /^Лист ожидания · 3/ }))
  expect(window.location.hash).toBe('#/patients/waitlist')
  noHub()
  expect(await screen.findByRole('heading', { name: 'Лист ожидания' })).toBeInTheDocument()

  // В следующий раз порядок тот же — открытый не поднимается наверх
  await userEvent.click(within(await tabs('Пациенты')).getByRole('button', { name: /^Пациенты · Лист ожидания: выбрать подраздел/ }))
  expect(rows(hubOf('Пациенты'))).toEqual(ORDER)
  expect(within(hubOf('Пациенты')).getByRole('link', { name: /^Лист ожидания/ })).toHaveAttribute('aria-current', 'page')
})

test('телефон: страница раздела — по правам роли: ассистенту в «Пациентах» «Профосмотр» вместо «Позвать снова»', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: false, doctorId: undefined, assistantOf: [1] })))
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await navButton('Пациенты'))
  const hub = hubOf('Пациенты')
  expect(rows(hub)).toContain('Профосмотр')
  expect(rows(hub)).not.toContain('Позвать снова')
  expect(hubLinks(hub)[0]).toHaveFocus()
})

// 2026-12-09: «Перезвонить» — в «Задачах», «Запросы» — в «Вопросах», «До и после» — в «Клинике»
const ORDER = ['Все', 'Записаны', 'Позвать снова', 'Лист ожидания', 'Дни рождения', 'Без бота', 'Вопросы', 'Задачи', 'Оценки', 'Рентген']
const CASH = ['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц']

test('телефон: нажатие на «Касса» внизу — сразу страница раздела; повторное её не закрывает; выбрали пункт — его экран', async () => {
  window.location.hash = '/schedule'
  renderApp()
  // «Расписание» без подразделов — обычная кнопка
  expect(await navButton('Расписание')).not.toHaveAttribute('aria-expanded')
  const cash = await navButton('Касса')
  // Из другого раздела — сразу страница раздела (владелец 2026-12-10: «пусть сразу открывается эти страницы»)
  await userEvent.click(cash)
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/cash/))
  const hub = await screen.findByRole('region', { name: 'Раздел «Касса»' })
  expect(cash).toHaveAttribute('aria-expanded', 'true')
  expect(cash).not.toHaveAttribute('aria-haspopup')
  expect(rows(hub)).toEqual(CASH)
  // У каждой строки свой значок (украшение) и подсказка
  const items = hubLinks(hub)
  for (const a of items) {
    expect(a.querySelector('svg.sub-ico')).toHaveAttribute('aria-hidden', 'true')
    expect(a.querySelector('.hub-hint')?.textContent).toBeTruthy()
  }
  expect(new Set(items.map((a) => a.querySelector('svg.sub-ico')!.innerHTML)).size).toBe(items.length)
  // Повторное нажатие — страница остаётся
  await userEvent.click(cash)
  expect(hubOf('Касса')).toBeInTheDocument()

  await userEvent.click(within(hubOf('Касса')).getByRole('link', { name: /^Должники/ }))
  expect(window.location.hash).toBe('#/cash/debtors')
  noHub()
  expect(cash).toHaveAttribute('aria-expanded', 'false')
  // Запомнено и на устройстве — только ключи подразделов
  expect(JSON.parse(localStorage.getItem(LAST_SUB_KEY) ?? '{}')).toMatchObject({ cash: 'debtors' })
  // Из пункта нажатие внизу — снова страница раздела, «Должники» подсвечены на своём месте
  await userEvent.click(cash)
  const again = hubOf('Касса')
  expect(rows(again)).toEqual(CASH)
  expect(within(again).getByRole('link', { name: /^Должники/ })).toHaveFocus()

  // Ушли в «Расписание» и снова «Касса» — страница раздела, не последний пункт
  await userEvent.click(await navButton('Расписание'))
  await waitFor(() => expect(window.location.hash).toBe('#/schedule'))
  noHub()
  await userEvent.click(await navButton('Касса'))
  expect(await screen.findByRole('region', { name: 'Раздел «Касса»' })).toBeInTheDocument()
})

test('телефон: страницу раздела закрывают «‹» и Esc; другой раздел — сразу его страница', async () => {
  window.location.hash = '/patients'
  renderApp()
  const patients = await navButton('Пациенты')
  await userEvent.click(patients)
  expect(hubOf('Пациенты')).toBeInTheDocument()
  // Плавающих кнопок над строками страницы раздела нет; ассистент — в самом нижнем меню, посередине (2026-12-12)
  expect(document.querySelector('.help-fab')).toBeNull()
  expect(within(screen.getByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: 'Ассистент Tish' })).toBeInTheDocument()
  await userEvent.click(backToSection('Пациенты'))
  noHub()
  expect(window.location.hash).toMatch(/^#\/patients/)
  expect(within(screen.getByRole('navigation', { name: 'Разделы' })).getByRole('button', { name: 'Ассистент Tish' })).toBeInTheDocument()

  await userEvent.click(patients)
  await userEvent.keyboard('{Escape}')
  noHub()

  await userEvent.click(patients)
  // Другой раздел — его страница
  await userEvent.click(await navButton('Касса'))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/cash/))
  expect(await screen.findByRole('region', { name: 'Раздел «Касса»' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Раздел «Пациенты»' })).not.toBeInTheDocument()
})

test('телефон: «Ещё» и страница раздела не открыты вместе', async () => {
  window.location.hash = '/cash'
  renderApp()
  await userEvent.click(await navButton('Касса'))
  expect(hubOf('Касса')).toBeInTheDocument()
  await userEvent.click(within(await bottomNav()).getByRole('button', { name: 'Ещё' }))
  noHub()
  // «Ещё» — страница-сетка (#/more)
  expect(await screen.findByRole('region', { name: 'Ещё разделы' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/more')
  await userEvent.click(await navButton('Касса'))
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/cash/))
  expect(await screen.findByRole('region', { name: 'Раздел «Касса»' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Ещё разделы' })).not.toBeInTheDocument()
})
test('телефон: «Касса» регистратуры — сразу «К оплате», повторное нажатие — лист с «Кассой дня»', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })))
  window.location.hash = '/schedule'
  renderApp()
  const cash = await navButton('Касса')
  expect(cash).not.toHaveAttribute('aria-haspopup')
  await userEvent.click(cash)
  expect(window.location.hash).toMatch(/^#\/cash/)
  noSheet()
  expect(screen.queryByRole('region', { name: 'Раздел «Касса»' })).not.toBeInTheDocument()
  await userEvent.click(await navButton('Касса'))
  expect(await screen.findByText('Касса дня')).toBeInTheDocument()
})

test('телефон: «Настройки» из «Ещё» — мини-приложение: «‹ Настройки» и список пунктов, без полосы вкладок', async () => {
  window.location.hash = '/schedule'
  renderApp()
  await userEvent.click(within(await bottomNav()).getByRole('button', { name: 'Ещё' }))
  await userEvent.click(within(await screen.findByRole('region', { name: 'Ещё разделы' })).getByRole('button', { name: 'Настройки' }))
  expect(window.location.hash).toBe('#/settings')
  expect(await screen.findByRole('button', { name: 'Настройки — назад в «Ещё»' })).toBeInTheDocument()
  const list = await screen.findByRole('region', { name: 'Настройки' })
  expect(screen.queryByRole('navigation', { name: 'Подразделы: Настройки' })).not.toBeInTheDocument()
  expect(within(list).getAllByRole('link').map((a) => a.querySelector('.hub-title')?.textContent))
    .toEqual(['Главное', 'Сообщения пациентам', 'Привлечение пациентов', 'Документы для пациента', 'Интеграции', 'Приём', 'Пациенты и скидки', 'Клиника в Tish'])
  await userEvent.click(within(list).getByRole('link', { name: /^Клиника в Tish/ }))
  await waitFor(() => expect(window.location.hash).toBe('#/settings/account'))
  expect(await screen.findByRole('tab', { name: 'Коллеги' })).toHaveAttribute('aria-selected', 'true')
})

test('компьютер: Касса — все 10 вкладок; Платформа — 8 вкладок владельца, старый адрес «Рассылки» — новая вкладка', async () => {
  vi.unstubAllGlobals()
  window.location.hash = '/cash'
  const first = renderApp()
  const row = await tabs('Касса')
  expect(names(row)).toEqual(['Деньги', 'Касса дня', 'Мой заработок', 'Аналитика', 'Расходы', 'Должники', 'Сертификаты', 'Зарплата', 'Приёмы за месяц', 'Отчёт за месяц'])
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
  expect(within(platform).getAllByRole('link').map((a) => a.textContent)).toEqual(['Клиники', 'Лаборатории', 'Аналитика', 'Цели врачей', 'Финансы', 'Обратная связь',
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
  expect(order).toHaveLength(10)
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  await userEvent.click(within(row).getByRole('link', { name: 'Приёмы за месяц' }))
  expect(window.location.hash).toBe('#/cash/report')
  const after = await tabs('Касса')
  expect(within(after).getByRole('link', { name: 'Приёмы за месяц' })).toHaveAttribute('aria-current', 'page')
  expect(names(after)).toEqual(order)
})
