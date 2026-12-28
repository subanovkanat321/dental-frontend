import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { CHAPTERS, sectionId } from '../site/guide/content'
import { sectionsOf } from '../layout/menuSections'
import { subsOf } from '../layout/nav'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { resetIntent } from './intent'
import { search } from './match'
import { HELP_SCREENS } from './helpScreens'
import { loadRecent, pushRecent, RECENT_KEY } from './recent'
import { buildIndex, synonymCount } from './searchIndex'
import { editDistance, enToRu, norm } from './text'

type Me = Schemas['BookingViewsMe']

/** Индекс роли — как его строит Shell: разделы меню и их подразделы по правам. */
function indexOf(who: Me) {
  return buildIndex(who, { sections: sectionsOf(who), subs: (p) => subsOf(p, who), lean: null })
}
const ids = (who: Me) => indexOf(who).map((i) => i.id)
const first = (who: Me, q: string) => search(indexOf(who), q)[0]?.item

// Вымышленные сотрудники
const admin: Me = me
const doctor: Me = { ...me, admin: false, owner: false, doctorId: 1 }
const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined }
const assistant: Me = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }
const manager: Me = { ...me, doctor: false, admin: false, platform: true, owner: false, clinic: undefined, doctorId: undefined }

afterEach(() => {
  resetIntent()
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('индекс строится из меню (nav.ts) по правам: врач не видит экранов руководителя', () => {
  const head = ids(admin)
  // Разделы, подразделы, вкладки пунктов «Настроек» и карточки «Позвать снова» — сами, из nav.ts
  expect(head).toEqual(expect.arrayContaining(['p:schedule', 's:cash/salary', 's:clinic/staff', 's:clinic/chairs',
    's:settings/messages/reviews', 's:patients/comeback/dropped', 's:clinic/hours/timeoff', 'a:new-staff', 'm:me/appearance']))
  const doc = ids(doctor)
  expect(doc).toContain('s:cash/earnings')
  expect(doc).toContain('s:clinic/services')
  for (const headOnly of ['s:cash/day', 's:cash/month', 's:clinic/chairs', 's:settings/messages/reminder', 's:settings/account/plan', 'a:new-staff']) {
    expect(doc).not.toContain(headOnly)
  }
  // Ассистент — без «Кассы» и цен; менеджер платформы — только «Платформа», без пациентов и действий клиники
  expect(ids(assistant).some((id) => id.startsWith('s:cash') || id === 'a:new-expense' || id === 's:clinic/services')).toBe(false)
  expect(ids(manager).filter((id) => !id.startsWith('m:me/')).every((id) => id.startsWith('s:platform') || id === 'p:platform')).toBe(true)
  // Путь «Настройки → Сообщения пациентам → Оценка приёма»
  const reviews = indexOf(admin).find((i) => i.id === 's:settings/messages/reviews')!
  expect([...reviews.crumbs, reviews.title].join(' → ')).toBe('Настройки → Сообщения пациентам → Оценка приёма')
})

test('слова по смыслу: «аренда» → Касса → Зарплата, «техник» → Лаборатория, «прайс» → Услуги; словарь большой', () => {
  expect(first(admin, 'аренда')?.id).toBe('s:cash/salary')
  expect(first(admin, 'техник')?.id).toBe('p:lab')
  expect(first(admin, 'прайс')?.id).toBe('s:clinic/services')
  expect(first(admin, 'вацап')?.id).toBe('s:settings/integrations/whatsapp')
  expect(first(admin, 'интеграции')?.id).toBe('s:settings/integrations')
  expect(first(admin, 'подключения')?.id).toBe('s:settings/integrations')
  expect(first(admin, 'отпуск')?.id).toBe('s:clinic/hours/timeoff')
  expect(first(admin, 'напоминание')?.id).toBe('s:settings/messages/reminder')
  // Точное название выше слова по смыслу: «Расходы» — сам экран, а не «＋ Расход»
  expect(first(admin, 'расходы')?.id).toBe('s:cash/expenses')
  expect(synonymCount()).toBeGreaterThan(400)
})

test('после переездов 2026-12-09: старые слова ведут на новые места', () => {
  for (const q of ['перезвонить', 'звонки']) expect(first(admin, q)?.id, q).toBe('s:patients/tasks')
  expect(first(admin, 'запросы')?.id).toBe('s:patients/questions')
  // «Второе мнение» — точное название вкладки настроек (принимать ли запросы); ответы — «Вопросы», сразу следом
  expect(search(indexOf(admin), 'второе мнение').slice(0, 2).map((r) => r.item.id)).toEqual(expect.arrayContaining(['s:patients/questions']))
  expect(first(admin, 'до и после')?.id).toBe('s:clinic/beforeafter')
  expect(first(admin, 'должники')?.id).toBe('s:cash/debtors')
  // «Долг» — точное название карточки «Позвать снова → Долг»; «Касса → Должники» — рядом, во второй строке
  expect(search(indexOf(admin), 'долг').slice(0, 2).map((r) => r.item.id)).toEqual(expect.arrayContaining(['s:cash/debtors']))
  expect(search(indexOf(admin), 'история визитов').slice(0, 2).map((r) => r.item.title)).toEqual(['Пациенты', 'Медкарта: анкета и карта зубов'])
  expect(first(admin, 'все разделы')?.title).toBe('Разделы на телефоне')
  expect(search(indexOf(admin), 'ещё').slice(0, 2).map((r) => r.item.title)).toContain('Разделы на телефоне')
  expect(first(admin, 'кто когда работает')?.id).toBe('s:clinic/hours')
})

test('английская раскладка и опечатка: «hfcgbcfybt» → Расписание, «зарпалта» → Зарплата', () => {
  expect(enToRu('hfcgbcfybt')).toBe('расписание')
  expect(first(admin, 'hfcgbcfybt')?.id).toBe('p:schedule')
  expect(first(admin, 'pfhgkfnf')?.id).toBe('s:cash/salary')
  expect(first(admin, 'зарпалта')?.id).toBe('s:cash/salary')
  expect(editDistance('лаборатрия', 'лаборатория')).toBe(1)
  // Короткие слова без опечаток: «кас» не находит «час»
  expect(search(indexOf(admin), 'zzzqqq')).toEqual([])
})

test('регистр и «ё/е» не важны', () => {
  expect(norm('ЁЛКА Отчёт')).toBe('елка отчет')
  expect(first(admin, 'ОТЧЕТ ЗА МЕСЯЦ')?.id).toBe('s:cash/month')
  expect(first(admin, 'отчёт за месяц')?.id).toBe('s:cash/month')
  expect(first(admin, 'мои закупки')).toBeDefined()
})

test('«Недавние» — только ключи экранов, без имён и номеров', () => {
  pushRecent('s:cash/salary')
  pushRecent('a:new-patient')
  pushRecent('patient-12')
  pushRecent('Асель Тестова')
  pushRecent('+996 555 100 200')
  expect(loadRecent()).toEqual(['a:new-patient', 's:cash/salary'])
  localStorage.setItem(RECENT_KEY, JSON.stringify(['s:cash/salary', 'Асель', 7]))
  expect(loadRecent()).toEqual(['s:cash/salary'])
})

test('⌘K открывает поиск, стрелки и Enter ведут на экран, «Недавние» запоминают ключ', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(admin)))
  window.location.hash = '/schedule'
  renderApp()
  await screen.findByRole('button', { name: 'Поиск по Tish' })
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true })
  const dialog = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  const input = within(dialog).getByRole('combobox', { name: 'Найти в Tish' })
  await waitFor(() => expect(input).toHaveFocus())
  // Пусто — «Часто нужно»
  expect(within(dialog).getByText('Часто нужно')).toBeInTheDocument()
  await userEvent.type(input, 'аренда')
  const options = within(dialog).getAllByRole('option')
  expect(options[0]).toHaveAccessibleName('Касса → Зарплата')
  expect(options[0]).toHaveAttribute('aria-selected', 'true')
  expect(input).toHaveAttribute('aria-activedescendant', options[0]!.id)
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(within(dialog).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(input, { key: 'ArrowUp' })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Поиск по Tish' })).not.toBeInTheDocument())
  await waitFor(() => expect(window.location.hash).toBe('#/cash/salary'))
  expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual(['s:cash/salary'])

  // Снова — «Недавние» сверху; Esc закрывает
  fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
  const again = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  expect(within(again).getByText('Недавние')).toBeInTheDocument()
  fireEvent.keyDown(within(again).getByRole('combobox'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Поиск по Tish' })).not.toBeInTheDocument())
})

test('пациенты: регистратура видит до трёх найденных, запрос не попадает в адрес и localStorage', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(reception)),
    http.post('*/api/patients/search', async ({ request }) => {
      asked.push(((await request.json()) as { query: string }).query)
      return HttpResponse.json([
        { id: 101, fullName: 'Асель Тестова', phone: '996555100200', telegram: true },
        { id: 102, fullName: 'Асель Примерова', telegram: false },
        { id: 103, fullName: 'Асель Демо', telegram: false },
        { id: 104, fullName: 'Асель Пример', telegram: false },
      ] satisfies Schemas['PatientView'][])
    }),
  )
  window.location.hash = '/schedule'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Поиск по Tish' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  await userEvent.type(within(dialog).getByRole('combobox'), 'Асель')
  await within(dialog).findByRole('option', { name: 'Асель Тестова' })
  expect(within(dialog).queryByRole('option', { name: 'Асель Пример' })).not.toBeInTheDocument()
  expect(within(dialog).getByRole('option', { name: 'Все результаты в «Пациентах»' })).toBeInTheDocument()
  expect(asked).toContain('Асель')
  expect(window.location.href).not.toMatch(/%D0%90|Асель/)
  await userEvent.click(within(dialog).getByRole('option', { name: 'Асель Тестова' }))
  await waitFor(() => expect(window.location.hash).toBe('#/patients/all'))
  expect(window.location.href).not.toContain('Асель')
  expect(JSON.stringify({ ...localStorage })).not.toContain('Асель')
})

test('пациенты: менеджеру платформы поиск пациентов не показывается и сервер не спрашивается', async () => {
  let asked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(manager)),
    http.post('*/api/patients/search', () => { asked++; return HttpResponse.json([]) }),
  )
  window.location.hash = '/platform'
  renderApp()
  await screen.findByRole('button', { name: 'Поиск по Tish' })
  fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
  const dialog = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  await userEvent.type(within(dialog).getByRole('combobox'), 'Асель')
  await within(dialog).findByText('Ничего не нашли')
  await new Promise((r) => setTimeout(r, 400))
  expect(asked).toBe(0)
  expect(within(dialog).queryByText('Пациенты')).not.toBeInTheDocument()
})

test('телефон: лупа в шапке открывает поиск во весь экран, вкладка внизу его закрывает; действие «Добавить пациента»', async () => {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width: (\d+)px/.exec(query)
    const min = /min-width: (\d+)px/.exec(query)
    return { matches: (!max || 390 <= Number(max[1])) && (!min || 390 >= Number(min[1])), addEventListener() {}, removeEventListener() {} }
  })
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(admin)))
  window.location.hash = '/schedule'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Поиск по Tish' }))
  const dialog = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  expect(dialog.parentElement).toHaveClass('phone')
  await userEvent.click(screen.getByRole('button', { name: 'Расписание' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Поиск по Tish' })).not.toBeInTheDocument())

  await userEvent.click(screen.getAllByRole('button', { name: 'Поиск по Tish' })[0]!)
  const again = await screen.findByRole('dialog', { name: 'Поиск по Tish' })
  await userEvent.type(within(again).getByRole('combobox'), 'добавить пациента')
  await userEvent.click(within(again).getByRole('option', { name: 'Добавить пациента' }))
  await waitFor(() => expect(window.location.hash).toBe('#/patients/all'))
  expect(await screen.findByRole('form', { name: /пациент/i })).toBeInTheDocument()
})

test('новое за декабрь находится поиском — через руководство: повтор записей, проверка карт, голос, звук', () => {
  const titles = (q: string) => search(indexOf(admin), q).slice(0, 3).map((r) => r.item.title)
  expect(titles('повторить запись')).toContain('Повторить запись: курс и ортодонтия по графику')
  expect(titles('проверка карт')).toContain('Проверка карт и потенциал лечения')
  expect(titles('голосом')).toContain('Tish AI: готовые вопросы и голос')
  expect(titles('звук уведомлений')).toContain('Звук уведомлений')
  expect(titles('каждую неделю')).toContain('Повторить запись: курс и ортодонтия по графику')
})

test('поиск ведёт на настоящий экран, а руководство — ниже: «гарантия», «сертификат», «план лечения»', () => {
  const top = (who: Me, q: string) => search(indexOf(who), q).slice(0, 2).map((r) => r.item.id)
  expect(top(admin, 'гарантия')).toEqual(['s:clinic/services', 'h:pacienty/garantii'])
  expect(first(admin, 'сертификат')?.group).toBe('screen')
  expect(first(admin, 'печать чека')?.id).toBe('p:schedule')
  const plan = search(indexOf(admin), 'план лечения')
  expect(plan[0]?.item.id).toBe('p:patients')
  expect(plan[0]?.via).toBe('План лечения: откройте карточку пациента → «План лечения»')
  // Экран — один раз, даже если о нём несколько разделов руководства
  expect(new Set(plan.map((h) => h.item.id)).size).toBe(plan.length)
  // Чужих экранов роль не получает: права — от индекса
  for (const who of [doctor, reception, assistant]) {
    const has = new Set(ids(who))
    for (const q of ['гарантия', 'аванс', 'сертификат', 'зарплата', 'журнал действий']) {
      for (const h of search(indexOf(who), q)) expect(has.has(h.item.id), `${q}: ${h.item.id}`).toBe(true)
    }
  }
})

test('у каждого раздела руководства указан экран (или явно нет), и такие экраны есть', () => {
  const sections = CHAPTERS.flatMap((c) => c.sections.map((s) => `${c.id}/${sectionId(s)}`))
  expect(Object.keys(HELP_SCREENS).sort()).toEqual([...new Set(sections)].sort())
  // «Импланты» есть только у клиник, где их ставят (me.implants)
  const known = new Set([{ ...admin, implants: true }, doctor, reception, assistant].flatMap(ids))
  const wanted = Object.values(HELP_SCREENS).flatMap((v) => v.split('|')).map((v) => v.split(' — ')[0]!).filter(Boolean)
  expect(wanted.filter((id) => !known.has(id))).toEqual([])
})
