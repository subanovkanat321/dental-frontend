import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'

beforeEach(() => {
  window.location.hash = '/cash'
  localStorage.removeItem('tish.analytics.section')
})

async function openSection(name: string) {
  await userEvent.click(await screen.findByRole('tab', { name }))
}

// Пройти все разделы «Аналитики» — каждая карточка запрашивает свои данные только когда её раздел открыт
async function visitAll() {
  for (const name of ['Загрузка и приёмы', 'Пациенты и лечение', 'Реклама и источники', 'Деньги']) await openSection(name)
}
afterEach(() => {
  window.location.hash = ''
})

test('аналитика: выручка по месяцам, по врачам, по услугам, доля неявок', async () => {
  const thisMonth = todayIn().slice(0, 7)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/revenue', ({ request }) => {
      const q = new URL(request.url).searchParams
      const doctor = q.get('doctorId')
      // Текущий месяц — 50 000, прошлые — 40 000; по врачам — 30 000 и 20 000
      const total = doctor ? (doctor === '1' ? 30000 : 20000) : q.get('from')!.startsWith(thisMonth) ? 50000 : 40000
      // Касса (по дате платежа) — на 5 000 больше: доплаты за прошлые приёмы; по способам — она
      const cash = total + 5000
      return HttpResponse.json({
        totalSom: total, paidCount: 5, unpaidCount: 0, byMethod: doctor ? {} : { CASH: total * 0.6, TRANSFER: total * 0.4 }, days: [],
        cash: { totalSom: cash, paymentsCount: 6, depositsSom: 0, byMethod: doctor ? {} : { CASH: cash * 0.6, TRANSFER: cash * 0.4 }, days: [], openingDebtsSom: 0, advancesSom: 0, giftsSom: 0, refundsSom: 0 }, freeCount: 0, prepaidCount: 0, debtCount: 0, debtSom: 0, partialCount: 0, partialDebtSom: 0, discountCount: 0, discountSom: 0
      } satisfies Schemas['RevenueView'])
    }),
    // Отчёт — по месяцам: строки только за запрошенный месяц (30 дней могут захватить два)
    http.get('*/api/appointments/report', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('month') !== thisMonth ? [] : [
      { id: 1, startAt: `${todayIn()}T04:00:00Z`, patient: 'Бакыт М.', doctor: 'Айгерим', service: 'Пломба', status: 'DONE', paidSom: 3000 },
      { id: 2, startAt: `${todayIn()}T05:00:00Z`, patient: 'Нурлан К.', doctor: 'Айгерим', service: 'Пломба', status: 'DONE', paidSom: 3000 },
      { id: 3, startAt: `${todayIn()}T06:00:00Z`, patient: 'Асель У.', doctor: 'Дастан', service: 'Чистка', status: 'DONE', paidSom: 2000 },
    ] satisfies Schemas['AppointmentServiceReportRow'][])),
    http.get('*/api/appointments/sources', () => HttpResponse.json({
      newPatients: [{ sourceId: 11, emoji: '📱', title: 'Instagram', active: true, patients: 3 }, { sourceId: 19, emoji: '📣', title: 'Реклама', active: false, patients: 2 }, { active: true, patients: 1 }], firstVisits: 4, repeatVisits: 12,
    } satisfies Schemas['SourcesControllerSourcesView'])),
    http.get('*/api/appointments/stats', () => HttpResponse.json([
      { weekStart: '2026-10-26', booked: 10, done: 9, noShow: 1, cancelled: 0, unmarked: 0, reminded: 0 },
      { weekStart: '2026-10-19', booked: 10, done: 7, noShow: 3, cancelled: 1, unmarked: 0, reminded: 0 },
    ] satisfies Schemas['WeekStats'][])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))

  const months = await screen.findByRole('region', { name: 'Выручка за 6 месяцев' })
  // Главная цифра — последний полный месяц (текущий идёт): 40 000, как месяцем раньше
  expect(await within(months).findByText(/как было/)).toBeInTheDocument()
  expect(within(months).getByRole('img').getAttribute('aria-label')).toMatch(/50\s000 сом$/)
  // Рядом — касса того же месяца: деньги, полученные за период
  expect(within(months).getByLabelText('Касса за месяц')).toHaveTextContent(/45\s000 сом — деньги, полученные за месяц \(по дню оплаты\)/)

  // Врачей двое (2–6) — бублик: доли в описании и в легенде, в центре — выручка всех
  const doctors = await screen.findByRole('region', { name: 'Выручка по врачам' })
  const rows = await within(doctors).findAllByRole('listitem')
  expect(rows[0]).toHaveTextContent(/Айгерим Садыкова.*30\s000 сом.*60%/)
  expect(within(doctors).getByRole('img').getAttribute('aria-label')).toMatch(/^Выручка по врачам: Айгерим Садыкова 30\s000 сом \(60%\), .+ 20\s000 сом \(40%\)$/)
  expect(within(doctors).getByText('выручка').previousSibling).toHaveTextContent(/50\s000 сом/)

  const services = screen.getByRole('region', { name: 'Выручка по услугам' })
  expect((await within(services).findAllByRole('listitem'))[0]).toHaveTextContent(/Пломба.*6\s000 сом.*75%/)

  // Как платят: бублик — наличные 60%, перевод 40% (карты нет — сегмента нет), в центре касса за период
  const methods = screen.getByRole('region', { name: 'Способы оплаты' })
  expect(within(methods).getByRole('img').getAttribute('aria-label')).toMatch(/^Способы оплаты: Наличные [\d\s]+ сом \(60%\), Перевод [\d\s]+ сом \(40%\)$/)
  expect(within(within(methods).getByRole('list', { name: 'Способы оплаты' })).getAllByRole('button')).toHaveLength(2)
  expect(within(methods).getByText('касса').previousSibling).toHaveTextContent(/[\d\s]+ сом/)
  // Путь записи: все три пришли и оплачены
  await openSection('Загрузка и приёмы')
  const outcomes = screen.getByRole('region', { name: 'Чем закончились приёмы' })
  expect(within(outcomes).getByRole('img').getAttribute('aria-label')).toBe('Путь записи: записей 3: пришли 3; из пришедших: оплачено 3')
  expect(outcomes).toHaveTextContent(/100% пришли · 3 из 3 отмеченных записей/)
  // Главные числа над разделами видны в любом разделе
  const kpis = screen.getByRole('group', { name: 'Главные числа периода' })
  expect(within(kpis).getByRole('group', { name: 'Приёмов состоялось' })).toHaveTextContent('Приёмов состоялось3')
  expect(within(kpis).getByRole('group', { name: 'Новые пациенты' })).toHaveTextContent(/6первичных визитов 4, повторных 12/)
  expect(within(kpis).getByRole('group', { name: 'Средняя оплата' })).toHaveTextContent(/[810]\s000 сом/)
  // Загрузка: три приёма сегодня — пик в одном из часов, таблица дней × часов
  const load = screen.getByRole('region', { name: 'Загрузка по дням и часам' })
  expect(within(load).getByText(/Пик —/)).toBeInTheDocument()
  expect(within(load).getByRole('table', { name: 'Приёмы по дням недели и часам' })).toBeInTheDocument()

  await openSection('Реклама и источники')
  const sources = screen.getByRole('region', { name: 'Откуда новые пациенты' })
  // В центре бублика — сколько новых (3 + 2 + 1)
  expect((await within(sources).findByText('новых пациентов')).previousSibling).toHaveTextContent('6')
  expect(within(sources).getByRole('img').getAttribute('aria-label')).toBe('Новые пациенты по источникам: 📱 Instagram 3 чел. (50%), 📣 Реклама (скрыт) 2 чел. (33%), Не указано 1 чел. (17%)')
  expect(within(sources).getAllByRole('listitem')[0]).toHaveTextContent(/📱 Instagram.*3 чел\..*50%/)
  // Скрытый вариант — в истории, с пометкой; без варианта — «Не указано»
  expect(within(sources).getAllByRole('listitem')[1]).toHaveTextContent(/📣 Реклама \(скрыт\).*2 чел\./)
  expect(within(sources).getAllByRole('listitem')[2]).toHaveTextContent(/Не указано/)
  expect(within(sources).getByText(/Не указано» — в карточке/)).toBeInTheDocument()
  // Первичные и повторные: бублик, в центре — доля повторных; цифры — строкой под ним
  await openSection('Загрузка и приёмы')
  const visits = screen.getByRole('region', { name: 'Первичные и повторные визиты' })
  expect(within(visits).getByRole('img').getAttribute('aria-label')).toBe('Первичные и повторные визиты: Первичные 4 (25%), Повторные 12 (75%)')
  expect(within(visits).getByText('повторных').previousSibling).toHaveTextContent('75%')
  expect(within(visits).getByLabelText('Визиты за период')).toHaveTextContent(/16.*первичных 4, повторных 12/)

  const noShow = screen.getByRole('region', { name: 'Неявки по неделям' })
  expect(await within(noShow).findByText('20%')).toBeInTheDocument() // 4 неявки из 20
})

test('аналитика: отмены и неявки по причинам — больше всего первыми, «Не указана» последней', async () => {
  let asked: URLSearchParams | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/cancel-reasons', ({ request }) => {
      asked = new URL(request.url).searchParams
      return HttpResponse.json([
        { reason: 'DUPLICATE', cancelled: 3, noShow: 0 },
        { reason: 'ILL', cancelled: 1, noShow: 1 },
        { reason: 'PATIENT', cancelled: 1, noShow: 0 },
        { cancelled: 1, noShow: 1 },
      ] satisfies Schemas['CancelReasonsControllerReasonCount'][])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  await openSection('Загрузка и приёмы')
  const block = await screen.findByRole('region', { name: 'Отмены и неявки по причинам' })
  expect(await within(block).findByText(/не состоялось/)).toHaveTextContent('8 не состоялось · отмен 6, неявок 2')
  const rows = within(block).getAllByRole('listitem')
  expect(rows.map((r) => r.querySelector('.hbar-name')?.textContent)).toEqual(['Дубль записи', 'Заболел', 'Пациент отменил сам', 'Не указана'])
  expect(rows[1]).toHaveAttribute('title', 'Заболел: 2 · отмен 1, неявок 1')
  expect(asked!.get('from')).toBe(addDays(todayIn(), -29))
})

test('аналитика: «Диагнозы за период» — коды МКБ-10 по числу, скольким пациентам, сколько предварительных', async () => {
  let asked: URLSearchParams | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/diagnoses/report', ({ request }) => {
      asked = new URL(request.url).searchParams
      return HttpResponse.json([
        { code: 'K02.1', title: 'Кариес дентина', count: 12, patients: 9, preliminary: 2 },
        { code: 'K04.0', title: 'Пульпит', count: 3, patients: 3, preliminary: 0 },
      ] satisfies Schemas['DiagnosesCodeCount'][])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  await openSection('Пациенты и лечение')
  const block = await screen.findByRole('region', { name: 'Диагнозы за период' })
  expect(await within(block).findByText(/диагнозов/)).toHaveTextContent('15 диагнозов · кодов 2 · предварительных 2')
  const rows = within(block).getAllByRole('listitem')
  expect(rows.map((r) => r.querySelector('.hbar-name')?.textContent)).toEqual(['K02.1 Кариес дентина', 'K04.0 Пульпит'])
  expect(rows[0]).toHaveAttribute('title', 'K02.1 Кариес дентина: 12 · пациентов: 9, предварительных: 2')
  expect(rows[1]).toHaveAttribute('title', 'K04.0 Пульпит: 3 · пациентов: 3')
  expect(asked!.get('from')).toBe(addDays(todayIn(), -29))
})

test('аналитика: ошибка сервера — сообщение, а не «0 сом» и «оплат нет»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/revenue', () => HttpResponse.json({ title: 'Нет доступа', detail: 'Нет доступа к выручке', status: 403 }, { status: 403 })),
    http.get('*/api/appointments/stats', () => HttpResponse.json([])),
    http.get('*/api/appointments/sources', () => HttpResponse.json({ newPatients: [], firstVisits: 0, repeatVisits: 0 })),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  const months = await screen.findByRole('region', { name: 'Выручка за 6 месяцев' })
  expect(await within(months).findByText('Нет доступа к выручке')).toBeInTheDocument()
  expect(within(months).queryByText(/0 сом за/)).not.toBeInTheDocument()
})

test('аналитика: выручка по дням — среднее, лучший день, пустые дни нулём, клавиатура', async () => {
  const today = todayIn()
  const best = addDays(today, -3)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/stats', () => HttpResponse.json([])),
    http.get('*/api/appointments/sources', () => HttpResponse.json({ newPatients: [], firstVisits: 0, repeatVisits: 0 })),
    // Сервер отдаёт только дни с оплатами (вымышленные суммы)
    http.get('*/api/appointments/revenue', () => HttpResponse.json({
      totalSom: 17000, paidCount: 4, unpaidCount: 0, byMethod: { CASH: 17000 },
      days: [{ date: best, totalSom: 12000 }, { date: addDays(today, -1), totalSom: 5000 }], freeCount: 0, prepaidCount: 0, debtCount: 0, debtSom: 0, partialCount: 0, partialDebtSom: 0, discountCount: 0, discountSom: 0
    } satisfies Schemas['RevenueView'])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  const chart = await screen.findByRole('region', { name: 'Выручка по дням' })
  // Текстовая сводка: среднее за день с оплатами и сколько таких дней
  expect(await within(chart).findByLabelText('Среднее за день')).toHaveTextContent(/8\s500 сом в среднем за день с оплатами · таких дней 2 из 30/)
  const bars = within(chart).getAllByRole('button')
  expect(bars).toHaveLength(30)
  // У каждого столбика — подпись с датой и суммой; выбран лучший день, он один в Tab
  const picked = within(chart).getByRole('button', { pressed: true })
  expect(picked.getAttribute('aria-label')).toMatch(/12\s000 сом$/)
  expect(bars.filter((b) => b.tabIndex === 0)).toEqual([picked])
  expect(within(chart).getByText(/— лучший день/)).toBeInTheDocument()
  expect(bars.at(-1)!.getAttribute('aria-label')).toMatch(/: 0 сом$/)
  // ← → — соседний день
  picked.focus()
  await user.keyboard('{ArrowRight}{ArrowRight}')
  expect(within(chart).getByRole('button', { pressed: true }).getAttribute('aria-label')).toMatch(/5\s000 сом$/)
  expect(document.activeElement).toBe(within(chart).getByRole('button', { pressed: true }))
})

test('аналитика: выручка по дням — оплат нет', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/stats', () => HttpResponse.json([])),
    http.get('*/api/appointments/sources', () => HttpResponse.json({ newPatients: [], firstVisits: 0, repeatVisits: 0 })),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  const chart = await screen.findByRole('region', { name: 'Выручка по дням' })
  expect(await within(chart).findByText('Оплат за этот период нет')).toBeInTheDocument()
  expect(within(chart).queryByRole('group')).not.toBeInTheDocument()
})

test('«Аналитика»: под переключателем периода — какие именно дни считаются', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  renderApp()
  await userEvent.click(await findSub('Аналитика'))
  expect(await screen.findByLabelText('Даты периода')).toHaveTextContent('последние 30 дней по сегодня')
  await userEvent.click(within(screen.getByRole('group', { name: 'Период аналитики' })).getByRole('button', { name: 'Месяц' }))
  expect(screen.getByLabelText('Даты периода')).toHaveTextContent(/с 1-го числа|месяц только начался/)
})

test('«Аналитика»: один переключатель периода на экран — его слушают все карточки, кроме «6 месяцев» и «12 недель»', async () => {
  const today = todayIn()
  const asked = { revenue: [] as string[], load: [] as string[], conversion: [] as string[], sources: [] as string[], promo: [] as string[] }
  const range = (request: Request) => {
    const q = new URL(request.url).searchParams
    return `${q.get('from')}..${q.get('to')}`
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/revenue', ({ request }) => {
      asked.revenue.push(range(request))
      return HttpResponse.json({
        totalSom: 0, paidCount: 0, unpaidCount: 0, byMethod: {}, days: [], freeCount: 0, prepaidCount: 0, debtCount: 0, debtSom: 0,
        partialCount: 0, partialDebtSom: 0, discountCount: 0, discountSom: 0,
      } satisfies Schemas['RevenueView'])
    }),
    http.get('*/api/appointments/load', ({ request }) => {
      asked.load.push(range(request))
      return HttpResponse.json({ from: today, to: today, plannedMinutes: 0, bookedMinutes: 0, doneMinutes: 0, doctors: [], chairs: [] } satisfies Schemas['OwnerReportsLoadView'])
    }),
    http.get('*/api/appointments/conversion', ({ request }) => {
      asked.conversion.push(range(request))
      return HttpResponse.json({
        from: today, to: today, booked: 0, done: 0, cancelled: 0, noShow: 0, waiting: 0, patients: 0, continued: 0, newPatients: 0, returningPatients: 0, money: false, creators: [],
      } satisfies Schemas['OwnerReportsConversionView'])
    }),
    http.get('*/api/appointments/sources', ({ request }) => {
      asked.sources.push(range(request))
      return HttpResponse.json({ newPatients: [], firstVisits: 0, repeatVisits: 0 })
    }),
    http.get('*/api/appointments/promo-codes', ({ request }) => {
      asked.promo.push(range(request))
      return HttpResponse.json({ money: true, rows: [] })
    }),
    http.get('*/api/appointments/stats', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  // Переключатель периода — один (раньше над загрузкой был второй: «Эта неделя / Этот месяц / Свои даты»)
  // «Tish принёс» — своя карточка со своим окном (месяц / 3 месяца / с начала, считает сервер) — её группа отдельно
  await visitAll()
  expect(await screen.findAllByRole('group', { name: 'Период аналитики' })).toHaveLength(1)
  expect(screen.queryByRole('group', { name: 'Период загрузки и конверсии' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Эта неделя' })).not.toBeInTheDocument()
  const last30 = `${addDays(today, -29)}..${today}`
  await waitFor(() => expect(asked.load).toContain(last30))
  expect(asked.conversion).toContain(last30)
  expect(asked.revenue).toContain(last30)
  expect(asked.sources).toContain(last30)
  // Заголовки карточек периода — с периодом; у карточек со своим окном — окно в заголовке
  await openSection('Загрузка и приёмы')
  expect(screen.getByRole('heading', { name: /^Загрузка врачей за 30 дней/ })).toBeInTheDocument()
  await openSection('Деньги')
  expect(screen.getByRole('heading', { name: 'Выручка по дням за 30 дней' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Растём или нет? · 6 месяцев' })).toBeInTheDocument()
  await openSection('Загрузка и приёмы')
  expect(screen.getByRole('heading', { name: 'Сколько теряем на неявках · 12 недель' })).toBeInTheDocument()

  // «Неделя» — выручка и источники с понедельника по сегодня, загрузка и конверсия — вся неделя (с записанным впереди)
  await user.click(screen.getByRole('button', { name: 'Неделя' }))
  const monday = (() => { const d = new Date(`${today}T12:00:00Z`); return addDays(today, -((d.getUTCDay() + 6) % 7)) })()
  await visitAll()
  await waitFor(() => expect(asked.load).toContain(`${monday}..${addDays(monday, 6)}`))
  expect(asked.conversion).toContain(`${monday}..${addDays(monday, 6)}`)
  await waitFor(() => expect(asked.sources).toContain(`${monday}..${today}`))
  expect(asked.revenue).toContain(`${monday}..${today}`)
  await waitFor(() => expect(asked.promo).toContain(`${monday}..${today}`))
  await openSection('Деньги')
  expect(screen.getByRole('heading', { name: 'Выручка по дням за эту неделю' })).toBeInTheDocument()
  await openSection('Загрузка и приёмы')
  expect(screen.getByRole('heading', { name: /^Конверсия пациентов за эту неделю/ })).toBeInTheDocument()

  // «Свои даты» — тот же период у всех карточек
  await user.click(screen.getByRole('button', { name: 'Свои даты' }))
  fireEvent.change(screen.getByLabelText('С какого дня'), { target: { value: addDays(today, -9) } })
  await visitAll()
  const ten = `${addDays(today, -9)}..${today}`
  await waitFor(() => expect(asked.load).toContain(ten))
  await waitFor(() => expect(asked.revenue).toContain(ten))
  expect(asked.sources).toContain(ten)
  // «с» позже «по» — ошибка, карточки периода не спрашивают сервер; «6 месяцев» и «12 недель» остаются
  fireEvent.change(screen.getByLabelText('С какого дня'), { target: { value: addDays(today, 5) } })
  expect(screen.getByText('Период — до года, «с» не позже «по».')).toBeInTheDocument()
  await openSection('Деньги')
  expect(screen.queryByRole('region', { name: 'Выручка по дням' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Выручка за 6 месяцев' })).toBeInTheDocument()
  await openSection('Загрузка и приёмы')
  expect(screen.getByRole('region', { name: 'Неявки по неделям' })).toBeInTheDocument()
})

test('аналитика: загрузка врачей и кресел — свободные сверху, меньше 50 % подсвечено; конверсия со средним чеком', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/load', ({ request }) => {
      const q = new URL(request.url).searchParams
      asked.push(`${q.get('from')}..${q.get('to')}`)
      return HttpResponse.json({
        from: q.get('from')!, to: q.get('to')!, plannedMinutes: 4200, bookedMinutes: 2760, doneMinutes: 1800, loadPercent: 64,
        doctors: [
          { doctorId: 2, name: 'Дастан Т.', plannedMinutes: 2400, bookedMinutes: 960, outsideMinutes: 0, doneMinutes: 600, loadPercent: 40 },
          { doctorId: 1, name: 'Айгерим Садыкова', plannedMinutes: 1800, bookedMinutes: 1860, outsideMinutes: 60, doneMinutes: 1200, loadPercent: 100 },
        ],
        chairs: [{ chairId: 5, name: 'Кресло 1', availableMinutes: 3000, bookedMinutes: 2400, loadPercent: 80 }],
      } satisfies Schemas['OwnerReportsLoadView'])
    }),
    http.get('*/api/appointments/conversion', ({ request }) => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json({
        from: q.get('from')!, to: q.get('to')!, booked: 20, done: 14, cancelled: 3, noShow: 2, waiting: 1, patients: 12, continued: 9,
        newPatients: 4, returningPatients: 8, money: true, revenueSom: 70000, paidVisits: 14, avgCheckSom: 5000,
        creators: [
          { kind: 'STAFF', name: 'Айгуль Регистратор', booked: 12, done: 9, cancelled: 2, noShow: 1 },
          { kind: 'SELF', booked: 5, done: 4, cancelled: 1, noShow: 0 },
          { kind: 'UNKNOWN', booked: 3, done: 1, cancelled: 0, noShow: 1 },
        ],
      } satisfies Schemas['OwnerReportsConversionView'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Аналитика'))
  await openSection('Загрузка и приёмы')
  const load = await screen.findByRole('region', { name: 'Загрузка врачей и кресел' })
  expect(await within(load).findByText('64%')).toBeInTheDocument()
  const doctors = within(within(load).getByRole('list', { name: 'Загрузка врачей' })).getAllByRole('listitem')
  expect(doctors[0]).toHaveClass('low')
  expect(doctors[0]).toHaveTextContent(/Дастан Т\.есть свободные окна.*40%.*16 ч из 40 ч/)
  expect(doctors[1]).not.toHaveClass('low')
  expect(doctors[1]!.getAttribute('aria-label')).toMatch(/вне часов ещё 1 ч/)
  expect(within(within(load).getByRole('list', { name: 'Загрузка кресел' })).getByRole('listitem')).toHaveTextContent(/Кресло 1.*80%/)

  const conv = screen.getByRole('region', { name: 'Конверсия пациентов' })
  expect(await within(conv).findByText('70%')).toBeInTheDocument()
  const steps = within(within(conv).getByRole('list', { name: /Записались/ })).getAllByRole('listitem')
  expect(steps.map((s) => s.querySelector('.hbar-name')?.textContent)).toEqual(['Записались', 'Пришли', 'Отменили', 'Не пришли', 'Ещё ждут'])
  expect(within(conv).getByLabelText('Продолжили лечение')).toHaveTextContent(/75%.*9 из 12 пришедших/)
  expect(within(conv).getByLabelText('Новые и постоянные')).toHaveTextContent('4 / 8')
  expect(within(conv).getByLabelText('Средний чек')).toHaveTextContent(/5\s000 сом/)
  // «Кто записал»: сотрудник — по имени, самозапись и старые записи — строками ниже
  const creators = within(within(conv).getByRole('table', { name: 'Кто записал, таблица' })).getAllByRole('row')
  expect(creators.map((r) => r.textContent)).toEqual([
    'КтоЗаписалПришлиОтменилиНе пришли', 'Айгуль Регистратор129 · 75%21', 'Сами записались54 · 80%10', 'Не записано кто31 · 33%01',
  ])

  // Свои даты — запрос за выбранный период
  await user.click(screen.getByRole('button', { name: 'Свои даты' }))
  const from = screen.getByLabelText('С какого дня')
  fireEvent.change(from, { target: { value: '2026-10-01' } })
  await waitFor(() => expect(asked.some((a) => a.startsWith('2026-10-01..'))).toBe(true))
})

test('аналитика: конверсия без права на деньги — без среднего чека', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/conversion', ({ request }) => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json({
        from: q.get('from')!, to: q.get('to')!, booked: 5, done: 3, cancelled: 1, noShow: 1, waiting: 0, patients: 3, continued: 1,
        newPatients: 1, returningPatients: 2, money: false,
        creators: [{ kind: 'UNKNOWN', booked: 5, done: 3, cancelled: 1, noShow: 1 }],
      } satisfies Schemas['OwnerReportsConversionView'])
    }),
  )
  renderApp()
  await userEvent.click(await findSub('Аналитика'))
  await openSection('Загрузка и приёмы')
  const conv = await screen.findByRole('region', { name: 'Конверсия пациентов' })
  expect(await within(conv).findByLabelText('Продолжили лечение')).toBeInTheDocument()
  expect(within(conv).queryByLabelText('Средний чек')).not.toBeInTheDocument()
  expect(within(conv).queryByText('Ещё ждут')).not.toBeInTheDocument()
  // Записей сотрудников нет (все — до V360) — блока «Кто записал» нет
  expect(within(conv).queryByRole('table', { name: 'Кто записал, таблица' })).not.toBeInTheDocument()
})

test('аналитика: «Обращения → записаны» по источникам — руководителю', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/leads/conversion', ({ request }) => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json({
        from: q.get('from')!, to: q.get('to')!, total: 10, booked: 4, refused: 2,
        channels: [{ channel: 'INSTAGRAM', total: 6, booked: 3, refused: 1 }, { channel: 'CALL', total: 4, booked: 1, refused: 1 }],
      } satisfies Schemas['LeadServiceConversion'])
    }),
  )
  renderApp()
  await userEvent.click(await findSub('Аналитика'))
  await openSection('Загрузка и приёмы')
  const box = await screen.findByRole('region', { name: 'Обращения → записаны' })
  expect(await within(box).findByText('40%')).toBeInTheDocument()
  expect(box).toHaveTextContent('4 из 10 обращений · отказались 2')
  const rows = within(within(box).getByRole('list', { name: 'Обращения по источникам' })).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent(/Instagram.*3 из 6.*50%/)
  expect(rows[1]).toHaveTextContent(/Звонок.*1 из 4.*25%/)
})

test('«Календарь приёмов» виден в любом разделе: пришли, не пришли и отменили — по дню', async () => {
  const today = todayIn()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/days', () => HttpResponse.json([{ day: today, done: 4, noShow: 1, cancelled: 2 }] satisfies Schemas['DayVisitsControllerDayVisits'][])),
  )
  renderApp()
  await userEvent.click(await findSub('Аналитика'))
  const card = await screen.findByRole('region', { name: 'Календарь приёмов' })
  expect(await within(card).findByText(/— пришли 4, не пришли 1, отменили 2/)).toBeInTheDocument()
  expect(card).toHaveTextContent('4 пришли · не пришли 1 · 1 день с приёмами')
})
