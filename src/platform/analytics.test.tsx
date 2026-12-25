import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, findSub, querySub } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { toCsv } from '../lib/csv'

beforeEach(() => {
  window.location.hash = '/platform'
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/platform/clinics', () => HttpResponse.json([])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

const months = (n: number) => Array.from({ length: n }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)

/** Вымышленные клиники: «Улыбка» (Бишкек) платит, «Жемчуг» (Ош) — пилот кончается, «Белый зуб» — падает. */
const report = (days: number): Schemas['PlatformAnalyticsAnalytics'] => ({
  days,
  cities: ['Бишкек', 'Ош'],
  summary: { clinics: 3, working: 2, pilot: 1, paying: 1, overdue: 1, mrrSom: 2490, pilotMrrSom: 1500, appointments: days === 90 ? 400 : 120, appointmentsBefore: 100, referred: 1, referredPaying: 0 },
  funnel: {
    applications: { total: 4, approved: 2, rejected: 1, waiting: 1 },
    steps: [{ key: 'CREATED', clinics: 2 }, { key: 'ENTERED', clinics: 1 }, { key: 'RETURNED', clinics: 1 }, { key: 'RECORD', clinics: 1 }, { key: 'HABIT', clinics: 0 }, { key: 'MONTH', clinics: 0 }, { key: 'PAID', clinics: 0 }],
    sources: [{ channel: 'INSTAGRAM', clinics: 2 }, { channel: 'NONE', clinics: 1 }],
    stuck: [], nudged: 0, nudgedMoved: 0,
  },
  geography: [{ city: 'Бишкек', clinics: 2, working: 2, paying: 1, patients: 300, applications: 1 }, { city: 'Талас', clinics: 0, working: 0, paying: 0, patients: 0, applications: 2 }],
  money: {
    months: months(10).map((m) => ({ month: m, paidSom: m === '2026-10' ? 7470 : 0, payments: m === '2026-10' ? 1 : 0, mrrSom: 2490 })),
    due: [{ clinicId: 2, name: 'Жемчуг', city: 'Ош', date: '2026-11-20', kind: 'PILOT_ENDS', daysLeft: 17, tariff: 'Клиника', monthSom: 2490, appointments: 30, payPending: false }],
  },
  risks: [{ clinicId: 3, name: 'Белый зуб', city: 'Бишкек', plan: 'OVERDUE', last14: 2, prev14: 12, reasons: [{ code: 'FALLING', text: 'Приёмов меньше на 83%: 2 против 12' }] }],
  cohorts: [{ month: '2026-08', clinics: 2, after: [{ eligible: 2, active: 1 }, { eligible: 2, active: 1 }, { eligible: 0, active: 0 }] }],
  features: { activeClinics: 2, appointments: 120, selfBooked: 30, aiBooked: 4, items: [{ key: 'BOT', clinics: 2 }, { key: 'PLAN', clinics: 1 }, { key: 'PUSH', clinics: 0 }] },
  patients: { total: 300, withBot: 150, done: 90, noShow: 10, newByMonth: months(10).map((m) => ({ month: m, count: 5 })) },
})

test('владелец: аналитика платформы — сводка, кому звонить, риск, воронка; период меняет запрос', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', ({ request }) => {
      const url = new URL(request.url)
      asked.push(`${url.searchParams.get('days')}:${url.searchParams.get('city') ?? ''}`)
      return HttpResponse.json(report(Number(url.searchParams.get('days'))))
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))

  const summary = await screen.findByRole('region', { name: 'Сводка' })
  // Ровная сетка плиток в порядке по смыслу: клиники → работа → оплата → деньги → приёмы
  const tiles = within(within(summary).getByRole('list', { name: 'Сводка: числа' })).getAllByRole('listitem')
  expect(tiles.map((t) => t.firstChild?.textContent)).toEqual(['Клиник', 'Работают', 'В пилоте', 'Платят', 'Просрочили',
    'MRR — платящие', 'После пилота', 'Приёмов за 30 дней', 'По приглашению'])
  expect(tiles[3]).toHaveTextContent('Платят1')
  expect(tiles[5]).toHaveTextContent('MRR — платящие2 490 сомв месяц сейчас')
  expect(tiles[6]).toHaveTextContent('После пилота1 500 сомв месяц по тарифу')
  expect(tiles[7]).toHaveTextContent('▲ 20% · за прошлые 30 дней: 100')
  // «Клиника приводит клинику»: клиник, пришедших по приглашению другой клиники
  expect(tiles[8]).toHaveTextContent('По приглашению1из них платят 0')
  const due = screen.getByRole('region', { name: 'Кому звонить про оплату' })
  // Пояснение — в «?» у заголовка, а не строкой над таблицей
  expect(due).not.toHaveTextContent('Пилот или оплата кончаются')
  expect(within(due).getByRole('button', { name: 'Подсказка: Кому звонить про оплату' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Город' })).toBeInTheDocument()
  expect(within(screen.getByRole('table', { name: 'Оплата: кому звонить' })).getByText('Жемчуг')).toBeInTheDocument()
  expect(screen.getByRole('table', { name: 'Оплата: кому звонить' })).toHaveTextContent('через 17 дн.')
  expect(screen.getByRole('table', { name: 'Клиники в зоне риска' })).toHaveTextContent('Приёмов меньше на 83%')
  expect(screen.getByRole('list', { name: 'Шаги воронки' })).toHaveTextContent('Вошли в Tish1 · 50%')
  // Откуда пришли клиники, зарегистрировавшиеся сами: tish.kg/ig из шапки Instagram — отдельной строкой
  expect(screen.getByText(/откуда пришли: Instagram — 2, без метки — 1\./)).toBeInTheDocument()
  expect(screen.getByRole('table', { name: 'Клиники по городам' })).toHaveTextContent('Талас')
  expect(screen.getByRole('region', { name: 'Использование функций' })).toHaveTextContent('25%')
  expect(screen.getByRole('region', { name: 'Использование функций' })).toHaveTextContent('ИИ записал: 4')
  expect(screen.getByRole('table', { name: 'Когорты по месяцу подключения' })).toHaveTextContent('50% (1 из 2)')
  expect(asked).toEqual(['30:'])

  await user.click(screen.getByRole('button', { name: '90 дней' }))
  expect(await screen.findByText('400')).toBeInTheDocument()
  expect(asked).toContain('90:')
})

test('демо-клиника: входы по дням — только число; регистрации из демо — своим каналом', async () => {
  const r = report(30)
  r.funnel!.sources = [{ channel: 'DEMO', clinics: 3 }]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', () => HttpResponse.json(r)),
    http.get('*/api/platform/demo/entries', () => HttpResponse.json({
      days: [{ day: '2026-11-21', entries: 7 }, { day: '2026-11-20', entries: 3 }], total: 10, enabled: true,
    } satisfies Schemas['DemoControllerEntries'])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))

  const block = await screen.findByRole('region', { name: 'Входы в демо' })
  expect(block).toHaveTextContent('Входов за 30 дней: 10')
  expect(within(block).getByRole('list', { name: 'Входы в демо по дням' })).toHaveTextContent(/21 нояб?\.? 2026\s*7/)
  expect(screen.getByText(/откуда пришли: из демо-клиники — 3\./)).toBeInTheDocument()
})

test('менеджер платформы аналитику не видит', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: false, platform: true })))
  renderApp()
  expect(await findSub('Клиники')).toBeInTheDocument()
  expect(querySub('Аналитика')).not.toBeInTheDocument()
})

test('CSV для Excel: BOM, «;», кавычки', () => {
  expect(toCsv([['Клиника', 'Сом'], ['«Зуб; и ко»', 990]])).toBe('\uFEFFКлиника;Сом\r\n"«Зуб; и ко»";990')
})

test('пусто: оплат за год не было — текст вместо пустых столбиков; в воронке после нуля нет «—»', async () => {
  const empty = report(30)
  empty.money!.months = empty.money!.months!.map((m) => ({ ...m, paidSom: 0, payments: 0 }))
  empty.funnel!.steps = [{ key: 'CREATED', clinics: 1 }, { key: 'ENTERED', clinics: 0 }, { key: 'RECORD', clinics: 1 }]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', () => HttpResponse.json(empty)),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  const money = await screen.findByRole('region', { name: 'Оплаты по месяцам' })
  expect(money).toHaveTextContent('Оплат за год ещё не было')
  expect(within(money).queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Шаги воронки' })).toHaveTextContent('Первая запись1')
  expect(screen.getByRole('list', { name: 'Шаги воронки' })).not.toHaveTextContent('—')
})

test('пилоты: «Платят 0» и MRR 0, будущие деньги — «после пилота»; приёмов раньше не было; кому звонить — одной строкой; город один — без выбора', async () => {
  const pilots = report(30)
  pilots.cities = ['Бишкек']
  pilots.summary = { clinics: 2, working: 1, pilot: 2, paying: 0, overdue: 0, mrrSom: 0, pilotMrrSom: 1500, appointments: 69, appointmentsBefore: 0, referred: 0, referredPaying: 0 }
  pilots.money!.due = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', () => HttpResponse.json(pilots)),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  const summary = await screen.findByRole('region', { name: 'Сводка' })
  const tiles = within(summary).getAllByRole('listitem')
  expect(tiles[3]).toHaveTextContent('Платят0')
  expect(tiles[5]).toHaveTextContent('MRR — платящие0 сом')
  expect(tiles[6]).toHaveTextContent('После пилота1 500 сом')
  expect(tiles[7]).toHaveTextContent('Приёмов за 30 дней69за прошлые 30 дней: 0')
  expect(summary).not.toHaveTextContent('раньше было')

  const due = screen.getByRole('region', { name: 'Кому звонить про оплату' })
  expect(within(due).getAllByText(/./, { selector: 'p' })).toHaveLength(1)
  expect(due).toHaveTextContent('Звонить некому: в ближайшие 30 дней ни у кого не кончается.')
  await user.click(within(due).getByRole('button', { name: 'Подсказка: Кому звонить про оплату' }))
  expect(within(due).getByRole('note')).toHaveTextContent('Пилот без даты — по акции с подключения')

  expect(screen.queryByRole('combobox', { name: 'Город' })).not.toBeInTheDocument()
})

test('строки «Кому звонить» и «Кто может уйти» открывают «Клиники» с карточкой этой клиники', async () => {
  const row = (id: number, name: string) => ({
    id, name, code: `c${id}`, doctors: 1, staff: 1, patients: 3, appointments: 4, done30: 3, noShow30: 0, health: 'OK', billing: { state: 'FREE' },
    bookedWeek: 0, selfBooked30: 0, unmarked: 0, hidden: false, listed: true, settingUp: false, selfSignup: false, demo: false,
  }) satisfies Schemas['PlatformServiceClinicRow']
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', () => HttpResponse.json(report(30))),
    http.get('*/api/platform/clinics', () => HttpResponse.json([row(2, 'Жемчуг'), row(3, 'Белый зуб')])),
    http.get('*/api/platform/clinics/:id/agreement', () => HttpResponse.json({ scans: [] })),
    http.get('*/api/platform/clinics/:id/plan', () => HttpResponse.json({ billing: { state: 'FREE' }, doctors: 1, payments: [] })),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  // Нажатие по строке (не по названию) — вся строка кликабельна
  const due = await screen.findByRole('table', { name: 'Оплата: кому звонить' })
  await user.click(within(due).getByText('через 17 дн.', { exact: false }))
  expect(window.location.hash).toBe('#/platform/clinics/2')
  let panel = await screen.findByRole('complementary', { name: 'Клиника на платформе' })
  expect(within(panel).getByRole('heading', { name: 'Жемчуг' })).toBeInTheDocument()

  // Назад в аналитику — и название в «Кто может уйти» (кнопка для клавиатуры) ведёт туда же
  window.history.back()
  await user.click(await findSub('Аналитика'))
  const risk = await screen.findByRole('table', { name: 'Клиники в зоне риска' })
  await user.click(within(risk).getByRole('button', { name: /Белый зуб/ }))
  expect(window.location.hash).toBe('#/platform/clinics/3')
  panel = await screen.findByRole('complementary', { name: 'Клиника на платформе' })
  expect(within(panel).getByRole('heading', { name: 'Белый зуб' })).toBeInTheDocument()
})

test('где бросают: клиники по шагам, где остановились; «Написать» — WhatsApp с готовым текстом', async () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  const r = report(30)
  r.funnel!.stuck = [
    { clinicId: 11, name: 'Только что', city: 'Ош', createdAt: ago(0), step: 'ENTERED', daysSeen: 1, staffSeenAt: ago(0), patients: 0, records: 0 },
    { clinicId: 12, name: 'Один раз', city: 'Бишкек', createdAt: ago(12), step: 'ENTERED', daysSeen: 1, staffSeenAt: ago(12), patients: 0, records: 0,
      contactName: 'Вымышленная Айпери', contactPhone: '996555000091' },
    { clinicId: 13, name: 'Пара записей', city: 'Бишкек', createdAt: ago(20), step: 'RECORD', daysSeen: 4, staffSeenAt: ago(5), patients: 3, records: 2 },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: true, platform: true })),
    http.get('*/api/platform/analytics', () => HttpResponse.json(r)),
    http.post('*/api/platform/clinics/12/nudge', () => {
      r.funnel = { ...r.funnel!, nudged: 1, stuck: r.funnel!.stuck!.map((c) => (c.clinicId === 12 ? { ...c, nudgedAt: ago(0) } : c)) }
      return HttpResponse.json({ nudgedAt: ago(0) })
    }),
    http.delete('*/api/platform/clinics/12/nudge', () => {
      r.funnel = { ...r.funnel!, nudged: 0, stuck: r.funnel!.stuck!.map((c) => ({ ...c, nudgedAt: undefined })) }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))

  const once = await screen.findByRole('list', { name: 'Зашли и не вернулись' })
  expect(within(once).getAllByRole('listitem')).toHaveLength(1)
  expect(once).toHaveTextContent('заходили 1 день, последний раз 12 дней назад')
  expect(screen.getByRole('list', { name: 'Записывают, но мало' })).toHaveTextContent('пациентов: 3 · записей: 2')
  // Появилась сегодня — «не вернулась» про неё не говорим; телефона нет — кнопки нет
  const fresh = screen.getByRole('list', { name: 'Только появились' })
  expect(fresh).toHaveTextContent('Только что')
  expect(within(fresh).queryByRole('button', { name: /WhatsApp/ })).not.toBeInTheDocument()

  await user.click(within(once).getByRole('button', { name: 'Написать в WhatsApp: Один раз' }))
  const url = decodeURIComponent(String(open.mock.calls[0]?.[0]))
  expect(url).toContain('996555000091')
  expect(url).toContain('Здравствуйте, Вымышленная Айпери! Это Tish. Вы зарегистрировали клинику «Один раз»')
  open.mockRestore()
  // Отметка: кому уже написали; WhatsApp открыли, но не отправили — снять
  expect(await screen.findByText('✓ Написали сегодня')).toBeInTheDocument()
  expect(screen.getByText(/после этого продвинулись/)).toHaveTextContent('Написали: 1 · после этого продвинулись: 0')
  await user.click(screen.getByRole('button', { name: 'Не написали: Один раз' }))
  await waitForSlow(() => expect(screen.queryByText('✓ Написали сегодня')).not.toBeInTheDocument())
})
