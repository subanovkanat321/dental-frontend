import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, contactMenu, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose, chosen } from '../test/select'

type Row = Schemas['PatientListControllerPatientRow']

/** Вымышленные пациенты: Бакыт был давно, Айгуль — вчера и записана снова, Нурлан — новый. */
const rows: Row[] = [
  { id: 1, fullName: 'Бакыт М.', phone: '996555111222', telegram: true, lastVisit: '2026-01-10T04:00:00Z' },
  { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false, lastVisit: '2026-10-30T05:00:00Z', nextVisit: '2026-11-05T06:00:00Z' },
  { id: 3, fullName: 'Нурлан К.', phone: '996777555666', telegram: false },
]

function backend(extra: Parameters<typeof server.use> = []) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json(rows)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    ...extra,
    // Поиск от 2 символов всегда спрашивает и сервер: по умолчанию сверх списка никого (после extra — свой у теста главнее)
    http.post('*/api/patients/search', () => HttpResponse.json([])),
  )
}

beforeEach(() => {
  window.location.hash = '/patients'
})
afterEach(() => {
  window.location.hash = ''
})

const names = () => within(screen.getByRole('list', { name: 'Пациенты' })).getAllByRole('listitem').map((li) => within(li).getAllByRole('button')[0]!.textContent)

test('таблица: сначала кто был недавно; сортировка по имени; поиск по имени и по номеру', async () => {
  backend()
  renderApp()
  // Подраздел «Все» — открытой вкладкой «Пациентов» и заголовком (для читалок экрана)
  expect(await screen.findByRole('heading', { name: 'Все' })).toBeInTheDocument()
  expect(within(await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })).getByRole('link', { name: 'Все' })).toHaveAttribute('aria-current', 'page')
  await screen.findByText('Айгуль Т.')
  // Не был ни разу — в конце, даже при обратной сортировке
  expect(names()).toEqual(['Айгуль Т.', 'Бакыт М.', 'Нурлан К.'])

  // Строка спокойная: имя, под ним телефон; справа — следующая запись или когда был; без метки «Telegram» (она в карточке)
  const aigul = within(screen.getByRole('list', { name: 'Пациенты' })).getAllByRole('listitem')[0]!
  expect(aigul).toHaveTextContent(/\+996 700 333 444/)
  expect(aigul).toHaveTextContent(/записан 5 нояб/)
  expect(within(screen.getByRole('list', { name: 'Пациенты' })).getAllByRole('listitem')[1]).toHaveTextContent(/визит 10 янв 2026/)
  expect(screen.queryByText('Telegram')).toBeNull()

  // Порядок — один выпадающий список вместо заголовков колонок
  await choose(screen.getByLabelText('Порядок'), 'По имени')
  expect(names()).toEqual(['Айгуль Т.', 'Бакыт М.', 'Нурлан К.'])
  await choose(screen.getByLabelText('Порядок'), 'Давно не были')
  expect(names()).toEqual(['Бакыт М.', 'Айгуль Т.', 'Нурлан К.'])
  await choose(screen.getByLabelText('Порядок'), 'Ближайшая запись')
  expect(names()[0]).toBe('Айгуль Т.')
  await choose(screen.getByLabelText('Порядок'), 'Сначала недавние')

  await userEvent.type(screen.getByLabelText('Поиск пациента'), 'бак')
  expect(names()).toEqual(['Бакыт М.'])
  await userEvent.clear(screen.getByLabelText('Поиск пациента'))
  await userEvent.type(screen.getByLabelText('Поиск пациента'), '0700 333')
  expect(names()).toEqual(['Айгуль Т.'])
})

test('нет среди последних — ищем по всей клинике на сервере', async () => {
  let asked: unknown
  backend([http.post('*/api/patients/search', async ({ request }) => {
    asked = await request.json()
    return HttpResponse.json([{ id: 9, fullName: 'Эрмек Давний', phone: '996555999000' }])
  })])
  renderApp()
  await screen.findByText('Айгуль Т.')
  await userEvent.type(screen.getByLabelText('Поиск пациента'), 'Эрмек')
  expect(await screen.findByText('Эрмек Давний')).toBeInTheDocument()
  expect(asked).toEqual({ query: 'эрмек' })
})

test('есть совпадение в списке — всё равно спрашиваем сервер и добавляем остальных без повторов', async () => {
  backend([http.post('*/api/patients/search', () => HttpResponse.json([
    { id: 1, fullName: 'Бакыт М.', phone: '996555111222' },
    { id: 9, fullName: 'Бакыт Давний', phone: '996555999000' },
  ]))])
  renderApp()
  await screen.findByText('Айгуль Т.')
  await userEvent.type(screen.getByLabelText('Поиск пациента'), 'бакыт')
  // Из списка — сразу, с сервера — следом; Бакыт М. один раз
  expect(await screen.findByText('Бакыт Давний')).toBeInTheDocument()
  expect(names()).toEqual(['Бакыт М.', 'Бакыт Давний'])
})

test('карточка пациента: визиты, неявки, долг; «Записать» — в «Расписание» с ним в «Новой записи»', async () => {
  const visit = appointment(50, 1, '10:00', 'Айгуль Т.', { status: 'DONE', serviceName: 'Пломба' })
  backend([
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false },
      done: 4, noShow: 1, cancelled: 0,
      upcoming: [appointment(51, 2, '12:00', 'Айгуль Т.')],
      past: [visit],
    })),
    http.get('*/api/appointments/debts', ({ request }) => HttpResponse.json(
      new URL(request.url).searchParams.get('patientId') === '2' ? [{ appointmentId: 50, debtSom: 1500, startAt: visit.startAt }] : [])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([{ appointmentId: 50, note: 'Пломба 36, контроль через год' }])),
    http.get('*/api/patients/2/expenses', () => HttpResponse.json([{ id: 1, amountSom: 2000, category: 'Зуботехническая лаборатория' }])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
  ])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  // Шапка: долг и неявки строкой, «Следующий визит ›» — ссылкой; плиток «Визитов / Следующий» нет (повторяли вкладку)
  expect(await within(panel).findByText('1 неявка')).toBeInTheDocument()
  expect(panel).toHaveTextContent(/Долг\s*1\s500 сом/)
  expect(within(panel).getByRole('button', { name: /^Следующий визит: .*12:00 ›$/ })).toBeInTheDocument()
  expect(within(panel).queryByText('Визитов')).not.toBeInTheDocument()
  expect(within(panel).getByRole('heading', { name: 'Предстоящие' })).toBeInTheDocument()
  expect(within(panel).getByRole('heading', { name: 'Прошлые визиты' })).toBeInTheDocument()
  // «Визиты» — вкладка по умолчанию: история с заметкой врача
  expect(within(panel).getByRole('tab', { name: 'Визиты' })).toHaveAttribute('aria-selected', 'true')
  expect(panel).toHaveTextContent('Пломба')
  expect(await within(panel).findByText(/Пломба 36, контроль через год/)).toBeInTheDocument()
  // «📞 Связаться ▾»: позвонить, WhatsApp и — есть долг — «Напомнить о долге» (откроет форму в «Деньгах»)
  await userEvent.click(contactMenu(panel)!)
  expect(screen.getAllByRole('menuitem').map((i) => i.querySelector('.menu-text')?.firstChild?.textContent))
    .toEqual(['Позвонить', 'Написать в WhatsApp', 'Напомнить о долге', 'Пригласить в Telegram-бот'])
  await userEvent.click(screen.getByRole('menuitem', { name: /^Напомнить о долге/ }))
  expect(within(panel).getByRole('tab', { name: 'Деньги' })).toHaveAttribute('aria-selected', 'true')
  // «Деньги»: долг по приёму, прежний расход на техника — в блоке «Лаборатория»
  expect(await within(panel).findByRole('button', { name: /Долг 1\s500 сом — приём/ })).toBeInTheDocument()
  const lab = within(panel).getByRole('region', { name: 'Лаборатория пациента' })
  expect(await within(lab).findByRole('list', { name: 'Расходы, записанные раньше' })).toHaveTextContent(/2 000 сом Зуботехническая лаборатория\s*Сделать заказом/)
  // Блок один на всю карточку: во вкладке «Деньги» второго нет
  expect(within(panel).getAllByRole('button', { name: '＋ Заказ в лабораторию' })).toHaveLength(1)
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Записать' }))
  const form = await screen.findByRole('complementary', { name: 'Новая запись' })
  expect(within(form).getByText('Айгуль Т.')).toBeInTheDocument()
  expect(window.location.hash).toBe('#/schedule')
})

test('визит в карточке пациента открывает карточку приёма в «Расписании»', async () => {
  const visit = appointment(50, 1, '10:00', 'Айгуль Т.', { status: 'DONE', serviceName: 'Пломба' })
  backend([
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [visit],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/50', () => HttpResponse.json(visit)),
  ])
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  await userEvent.click(await within(panel).findByRole('button', { name: /Пломба/ }))
  expect(await screen.findByRole('complementary', { name: 'Карточка приёма' })).toHaveTextContent('Айгуль Т.')
  expect(window.location.hash).toBe('#/schedule')
})

test('фильтр по врачу: только его пациенты, сервер получает doctorId', async () => {
  const asked: (string | null)[] = []
  backend()
  server.use(http.get('*/api/patients/recent', ({ request }) => {
    const doctorId = new URL(request.url).searchParams.get('doctorId')
    asked.push(doctorId)
    return HttpResponse.json(doctorId === '2' ? rows.slice(1, 2) : rows)
  }))
  renderApp()
  await screen.findByText('Нурлан К.')
  // По умолчанию — пациенты своего врача (2026-11-25), «Все врачи» — выбором
  expect(asked).toEqual(['1'])
  expect(chosen(screen.getByRole('button', { name: /^Чьи пациенты:/ }))).toContain('Айгерим')
  await choose(screen.getByRole('button', { name: /^Чьи пациенты:/ }), 'Дастан Т.')
  expect(await screen.findByText('Пациентов врача: 1')).toBeInTheDocument()
  expect(names()).toEqual(['Айгуль Т.'])
  expect(asked).toContain('2')
  await choose(screen.getByRole('button', { name: /^Чьи пациенты:/ }), 'Все врачи')
  expect(await screen.findByText('Нурлан К.')).toBeInTheDocument()
})

test('пусто у «своих» пациентов — всё равно «＋ Добавить пациента» и подсказка, где все пациенты клиники (2026-12-11)', async () => {
  backend()
  server.use(http.get('*/api/patients/recent', () => HttpResponse.json([])))
  renderApp()
  // Новый врач в клинике из двух врачей: по умолчанию — его пациенты, а их пока нет
  expect(await screen.findByText('У этого врача пока не было пациентов')).toBeInTheDocument()
  expect(screen.getByText(/Пациенты всей клиники — в «Чьи пациенты»/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '＋ Добавить пациента' }))
  expect(await screen.findByRole('textbox', { name: /Имя/ })).toBeInTheDocument()
})

test('клиника из одного врача: пустой список — «Пациентов пока нет», без «у этого врача» и «Чьи пациенты»', async () => {
  backend()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctors: me.doctors!.slice(0, 1) })),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
  )
  renderApp()
  expect(await screen.findByText('Пациентов пока нет')).toBeInTheDocument()
  expect(screen.getByText('Появятся с первой записью.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '＋ Добавить пациента' })).toBeInTheDocument()
  // «Пациентов врача: 0» над пустым списком — лишнее: это уже сказано ниже (UX-проход 2026-12-11)
  expect(screen.queryByText(/^Пациентов врача:/)).not.toBeInTheDocument()
})

/** Колонки компьютера: врач, «Долг / аванс», последний визит, следующая запись, метки (данные вымышленные). */
const wide: Row[] = [
  { id: 1, fullName: 'Бакыт М.', phone: '996555111222', telegram: true, lastVisit: '2026-01-10T04:00:00Z', doctorId: 2, debtSom: 3000, advanceSom: 0, tagIds: [] },
  { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false, lastVisit: '2026-10-30T05:00:00Z', nextVisit: '2026-11-05T06:00:00Z', doctorId: 1,
    debtSom: 0, advanceSom: 5000, tagIds: [1] },
  { id: 3, fullName: 'Нурлан К.', phone: '996777555666', telegram: false, debtSom: 0, advanceSom: 0, tagIds: [] },
]
const row = (name: string) => within(screen.getByRole('list', { name: 'Пациенты' })).getAllByRole('listitem')
  .find((li) => within(li).getAllByRole('button')[0]!.textContent === name)!

test('колонки компьютера: врач с кружком, долг красным и аванс, даты, метки; сортировка заголовками', async () => {
  backend()
  server.use(http.get('*/api/patients/recent', () => HttpResponse.json(wide)))
  renderApp()
  await screen.findByText('Айгуль Т.')
  const bakyt = row('Бакыт М.')
  expect(bakyt.querySelector('.pl-doctor')).toHaveTextContent('Дастан Т.')
  expect(bakyt.querySelector('.pl-doctor .avatar')).toHaveTextContent('ДТ')
  expect(bakyt.querySelector('.pl-debt')).toHaveTextContent(/−3\s000 сом/)
  expect(bakyt.querySelector('.pl-last')).toHaveTextContent('визит 10 янв')
  const aigul = row('Айгуль Т.')
  expect(aigul.querySelector('.pl-doctor')).toHaveTextContent('Айгерим С.')
  expect(aigul.querySelector('.pl-advance')).toHaveTextContent(/\+5\s000 аванс/)
  expect(aigul.querySelector('.pl-next')).toHaveTextContent(/5 нояб, \d\d:\d\d/)
  expect(await within(aigul).findByText('ВИП')).toBeInTheDocument()
  // Ноль — пусто
  expect(row('Нурлан К.').querySelector('.pl-money')).toBeEmptyDOMElement()

  // Шапка не строка списка; «Долг / аванс»: сначала должники, ещё раз — сначала с авансом; пустые — в конце
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: Долг \/ аванс/ }))
  expect(names()).toEqual(['Бакыт М.', 'Айгуль Т.', 'Нурлан К.'])
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: Долг \/ аванс/ }))
  expect(names()).toEqual(['Айгуль Т.', 'Бакыт М.', 'Нурлан К.'])
  expect(screen.getByRole('button', { name: 'Сортировать: Долг / аванс, по убыванию' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: ФИО/ }))
  expect(names()).toEqual(['Айгуль Т.', 'Бакыт М.', 'Нурлан К.'])
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: ФИО/ }))
  expect(names()).toEqual(['Нурлан К.', 'Бакыт М.', 'Айгуль Т.'])
  // Порядок заголовком — виден и в выпадающем списке телефона
  expect(chosen(screen.getByLabelText('Порядок'))).toContain('По имени, с конца')
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: Последний визит/ }))
  expect(names()).toEqual(['Айгуль Т.', 'Бакыт М.', 'Нурлан К.'])
  await userEvent.click(screen.getByRole('button', { name: /^Сортировать: Следующая запись/ }))
  expect(names()[0]).toBe('Айгуль Т.')
})

test('ассистенту колонки «Долг / аванс» нет', async () => {
  backend()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })),
    http.get('*/api/patients/recent', () => HttpResponse.json(wide.map((r) => ({ ...r, debtSom: undefined, advanceSom: undefined })))),
  )
  renderApp()
  await screen.findByText('Айгуль Т.')
  expect(screen.queryByRole('button', { name: /^Сортировать: Долг/ })).toBeNull()
  expect(document.querySelector('.pl-money')).toBeNull()
  expect(row('Бакыт М.').querySelector('.pl-doctor')).toHaveTextContent('Дастан Т.')
  // Кнопки «Аванс» нет: деньги пациентов ассистенту не показываем (и числа не спрашиваем)
  expect(screen.queryByRole('group', { name: 'Кого показать' })).toBeNull()
})

test('кнопки «Все · Аванс»: числа по всей клинике; «Долга» нет — должники в «Касса → Должники» (2026-12-09)', async () => {
  const asked: (string | null)[] = []
  const prepaid: Row = { id: 8, fullName: 'Вымышленный Аванс', phone: '996700000308', telegram: false, lastVisit: '2025-02-01T04:00:00Z',
    debtSom: 0, advanceSom: 2000, tagIds: [] }
  backend()
  server.use(
    http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 149, debt: 10, advance: 12 } satisfies Schemas['PatientListControllerCounts'])),
    http.get('*/api/patients/recent', ({ request }) => {
      const balance = new URL(request.url).searchParams.get('balance')
      asked.push(balance)
      return HttpResponse.json(balance === 'ADVANCE' ? [prepaid] : wide)
    }),
  )
  renderApp()
  await screen.findByText('Айгуль Т.')
  const chips = await screen.findByRole('group', { name: 'Кого показать' })
  const all = within(chips).getByRole('button', { name: 'Все 149' })
  expect(all).toHaveAttribute('aria-pressed', 'true')
  // Второго пути к должникам нет: только «Все» и «Аванс»
  expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['Все 149', 'Аванс 12'])
  expect(within(chips).queryByRole('button', { name: /Долг/ })).toBeNull()
  await userEvent.click(within(chips).getByRole('button', { name: 'Аванс 12' }))
  expect(await screen.findByText('Вымышленный Аванс')).toBeInTheDocument()
  expect(within(chips).getByRole('button', { name: 'Аванс 12' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(all)
  expect(await screen.findByText('Айгуль Т.')).toBeInTheDocument()
  expect(asked.slice(0, 2)).toEqual([null, 'ADVANCE'])
  expect(asked).not.toContain('DEBT')
})

test('долги есть, авансов нет — кнопок нет (кнопка «Долг» убрана)', async () => {
  backend()
  server.use(
    http.get('*/api/patients/recent', () => HttpResponse.json(wide)),
    http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 3, debt: 5, advance: 0 } satisfies Schemas['PatientListControllerCounts'])),
  )
  renderApp()
  await screen.findByText('Айгуль Т.')
  expect(screen.queryByRole('group', { name: 'Кого показать' })).toBeNull()
})

test('нет ни долгов, ни авансов — или ответ без чисел — кнопок нет', async () => {
  backend()
  server.use(
    http.get('*/api/patients/recent', () => HttpResponse.json(wide)),
    http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 3, debt: 0, advance: 0 } satisfies Schemas['PatientListControllerCounts'])),
  )
  renderApp()
  await screen.findByText('Айгуль Т.')
  expect(screen.queryByRole('group', { name: 'Кого показать' })).toBeNull()
})
