import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { slotInstant, todayIn } from '../lib/time'
import { appointment, me, renderApp, chosenDoctor } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/** Телефон: экран уже 760px — «День» списком. */
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {}, onchange: null,
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

const at = (time: string) => slotInstant(todayIn(), Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))

function backend() {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => {
      const doctorId = Number(new URL(request.url).searchParams.get('doctorId'))
      return HttpResponse.json(doctorId === 1 ? [appointment(10, 1, '10:00', 'Бакыт М.')] : [appointment(11, 2, '12:00', 'Нурлан К.')])
    }),
    http.get('*/api/appointments/counts', () => HttpResponse.json([])),
    http.get('*/api/slots', ({ request }) => {
      const doctorId = Number(new URL(request.url).searchParams.get('doctorId'))
      return HttpResponse.json({
        workingDay: true, breaks: [],
        free: doctorId === 1 ? [{ start: at('13:00'), end: at('15:00') }] : [{ start: at('09:00'), end: at('12:00') }],
      })
    }),
  )
}

test('телефон, «Все врачи» — список: приёмы обоих врачей и свободные окна с именем врача', async () => {
  backend()
  localStorage.setItem('crm.schedule.view.v2', 'all')
  renderApp()
  // Как в прежнем приложении: открывается свой день, даже если в прошлый раз смотрели всех
  expect(await screen.findByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /12:00–12:30, Нурлан К\./ })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^Чьё расписание: Айгерим Садыкова/ }))
  const options = screen.getByRole('listbox', { name: 'Чьё расписание' })
  expect(within(options).getAllByRole('option').map((o) => o.querySelector('strong')?.textContent)).toEqual(['Айгерим Садыкова (я)', 'Дастан Т.', 'Все врачи'])
  await userEvent.click(within(options).getByRole('option', { name: /Все врачи/ }))
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /12:00–12:30, Нурлан К\./ })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Дастан Т.' })).not.toBeInTheDocument() // не сетка
  // Верх на телефоне — без повторов: один день крупно, одна «Новая запись»; отдельной «Без записи» нет — она «⚡ Сейчас» в форме
  expect(screen.getAllByRole('button', { name: 'Предыдущий день' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: '＋ Новая запись' })).toHaveLength(1)
  expect(screen.queryByRole('button', { name: /Без записи|Принять сейчас/ })).not.toBeInTheDocument()
  // Дата — месяц листом снизу (как вид «Месяц»), не системный календарь; «Закрыть» — назад к дню
  expect(document.querySelector('input[type=date]')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /выбрать день$/ }))
  const sheet = screen.getByRole('dialog', { name: 'Выбрать день' })
  expect(sheet.querySelector('.month.compact')).not.toBeNull()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog', { name: 'Выбрать день' })).not.toBeInTheDocument()
  // У каждого врача свой блок: приём Нурлана — в блоке Дастана, не в общем списке
  const dastan = screen.getByRole('region', { name: 'Дастан Т.' })
  expect(within(dastan).getByRole('button', { name: /12:00–12:30, Нурлан К\./ })).toBeInTheDocument()
  expect(within(dastan).queryByRole('button', { name: /10:00–10:30, Бакыт М\./ })).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Айгерим Садыкова' })).getByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: /Свободно с 09:00 до 12:00 у врача Дастан/ }))
  const panel = screen.getByRole('complementary', { name: 'Новая запись' })
  expect(chosenDoctor(panel)).toBe('Дастан Т.')
})

test('телефон, один врач — только его приёмы и окна', async () => {
  backend()
  localStorage.setItem('crm.schedule.view.v2', '1')
  renderApp()
  expect(await screen.findByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /12:00–12:30, Нурлан К\./ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Свободно с 13:00 до 15:00, записать/ })).toBeInTheDocument()
})

test('телефон в Telegram — «＋ Новая запись» кнопкой на экране', async () => {
  backend()
  vi.stubGlobal('Telegram', { WebApp: { initData: 'query_id=test', platform: 'ios', ready() {}, expand() {} } })
  try {
    renderApp()
    expect(await screen.findByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '＋ Новая запись' }))
    expect(await screen.findByRole('complementary', { name: 'Новая запись' })).toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('телефон: вместо ленты — один день; стрелка — «Завтра», «Сегодня» — назад', async () => {
  backend()
  renderApp()
  const bar = await screen.findByRole('group', { name: 'День' })
  expect(within(bar).getByText('Сегодня')).toBeInTheDocument()
  expect(within(bar).queryByRole('button', { name: 'Сегодня' })).not.toBeInTheDocument()
  await userEvent.click(within(bar).getByRole('button', { name: 'Следующий день' }))
  expect(within(bar).getByText('Завтра')).toBeInTheDocument()
  await userEvent.click(within(bar).getByRole('button', { name: 'Сегодня' }))
  expect(within(bar).getByText('Сегодня')).toBeInTheDocument()
  expect(within(bar).queryByRole('button', { name: 'Сегодня' })).not.toBeInTheDocument()
})

function remindBackend(start: ReturnType<typeof appointment>, fail = false) {
  let a = { ...start }
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [a] : [])),
    http.get('*/api/appointments/counts', () => HttpResponse.json([])),
    http.post('*/api/appointments/:id/remind-telegram', () => {
      calls.push('telegram')
      if (fail) return HttpResponse.json({ title: 'Bad Gateway', status: 502, detail: 'Telegram не ответил, попробуйте ещё раз' }, { status: 502 })
      a = { ...a, reminderOpenedAt: new Date().toISOString(), version: a.version + 1 }
      return HttpResponse.json(a)
    }),
    http.post('*/api/appointments/:id/reminder-opened', () => {
      calls.push('opened')
      a = { ...a, reminderOpenedAt: new Date().toISOString() }
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete('*/api/appointments/:id/reminder-opened', () => {
      calls.push('not-sent')
      a = { ...a, reminderOpenedAt: undefined }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return calls
}

test('телефон: быстрое «TG» — «✓ отправлено» вместо кнопки, второй раз не отправить', async () => {
  const calls = remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { patient: { id: 10, fullName: 'Бакыт М.', telegram: true } }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Напомнить в Telegram: Бакыт М\./ }))
  expect(await screen.findByRole('button', { name: /Напоминание отправлено: Бакыт М\./ })).toHaveTextContent('✓ отправлено')
  expect(screen.queryByRole('button', { name: /Напомнить в Telegram/ })).not.toBeInTheDocument()
  expect(calls).toEqual(['telegram'])
})

test('телефон: быстрое «TG» не прошло — ошибка под приёмом, кнопка остаётся', async () => {
  remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { patient: { id: 10, fullName: 'Бакыт М.', telegram: true } }), true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Напомнить в Telegram: Бакыт М\./ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Telegram не ответил')
  expect(screen.getByRole('button', { name: /Напомнить в Telegram: Бакыт М\./ })).toBeEnabled()
})

test('телефон: «WA» — WhatsApp с подписью клиники, затем «✓ отправлено»; уже напомнили — сразу отметка', async () => {
  const calls = remindBackend(appointment(10, 1, '23:30', 'Бакыт М.'))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  renderApp()
  const wa = await screen.findByRole('button', { name: /Напомнить в WhatsApp: Бакыт М\./ })
  await waitForSlow(() => expect(wa).toBeEnabled()) // ждёт настройки: без них в тексте нет подписи
  await userEvent.click(wa)
  expect(decodeURIComponent(opened[0]!)).toContain('Стоматология «Тест»')
  expect(await screen.findByRole('button', { name: /Напоминание отправлено: Бакыт М\./ })).toBeInTheDocument()
  expect(calls).toEqual(['opened'])
  vi.restoreAllMocks()
})

test('телефон: «✓ отправлено», а отправить ещё некуда (нет бота и номера) — спросить «не ушло?» и снять отметку', async () => {
  const calls = remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { reminderOpenedAt: new Date().toISOString(), patient: { id: 10, fullName: 'Бакыт М.', phone: '', telegram: false } }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Напоминание отправлено: Бакыт М\..*Не ушло/ }))
  expect(confirm.mock.calls[0]![0]).toContain('не ушло')
  await waitForSlow(() => expect(calls).toEqual(['not-sent']))
  vi.restoreAllMocks()
})

test('телефон: нажали «✓ отправлено» — «Отправить ещё?», повтор в WhatsApp другим текстом, отметка остаётся', async () => {
  const calls = remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { reminderOpenedAt: new Date().toISOString() }))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  const again = await screen.findByRole('button', { name: 'Напоминание отправлено: Бакыт М.. Отправить ещё' })
  await waitForSlow(() => expect(again).toBeEnabled())
  await userEvent.click(again)
  expect(confirm.mock.calls[0]![0]).toMatch(/^Уже напоминали в \d\d:\d\d\. Отправить ещё раз\?$/)
  await waitForSlow(() => expect(opened).toHaveLength(1))
  expect(decodeURIComponent(opened[0]!)).toContain('Ещё раз напоминаем')
  // Отметка «отправлено» осталась
  expect(await screen.findByRole('button', { name: /Напоминание отправлено: Бакыт М\./ })).toBeInTheDocument()
  await waitForSlow(() => expect(calls).toEqual(['opened']))
  vi.restoreAllMocks()
})

test('телефон: короткая полоса «Сегодня» над днём — только заявки и оплата, без склада; нажать на заявку — её карточка', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1'
      ? [appointment(10, 1, '23:30', 'Бакыт М.', { status: 'REQUESTED' })] : [])),
    http.get('*/api/appointments/counts', () => HttpResponse.json([])),
    http.get('*/api/supplies', () => HttpResponse.json([{ id: 1, name: 'Анестетик', unit: 'шт', quantity: 1, minQuantity: 5, low: true }])),
  )
  renderApp()
  const strip = await screen.findByRole('group', { name: 'Требует внимания' })
  expect(strip).toHaveClass('compact')
  expect(await within(strip).findByRole('button', { name: /1 заявка/ })).toBeInTheDocument()
  expect(within(strip).queryByRole('button', { name: /склад/ })).not.toBeInTheDocument()
  await userEvent.click(within(strip).getByRole('button', { name: /1 заявка/ }))
  expect(await screen.findByRole('complementary', { name: 'Карточка приёма' })).toHaveTextContent('Бакыт М.')
})

test('телефон: плашка «🆕 1 заявка на запись» видна — чип «1 заявка» под ней не повторяется, «просрочено» — на месте', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1'
      ? [appointment(10, 1, '23:30', 'Бакыт М.', { status: 'REQUESTED' })] : [])),
    http.get('*/api/appointments/counts', () => HttpResponse.json([])),
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/tasks/summary', () => HttpResponse.json({ overdue: 2 })),
  )
  renderApp()
  expect(await screen.findByRole('region', { name: 'Заявки на запись' })).toHaveTextContent('1 заявка на запись')
  const strip = await screen.findByRole('group', { name: 'Требует внимания' })
  expect(await within(strip).findByRole('button', { name: 'Просроченные задачи: 2' })).toBeInTheDocument()
  expect(within(strip).queryByRole('button', { name: /заявк/ })).not.toBeInTheDocument()
})

test('телефон: день врача запрашивается один раз — сетка и список берут один ответ', async () => {
  backend()
  const days: string[] = []
  server.use(http.get('*/api/appointments', ({ request }) => {
    const url = new URL(request.url)
    days.push(`${url.searchParams.get('doctorId')}:${url.searchParams.get('overnight') ?? ''}`)
    return HttpResponse.json([appointment(10, 1, '10:00', 'Бакыт М.')])
  }))
  renderApp()
  expect(await screen.findByRole('button', { name: /10:00–10:30, Бакыт М\./ })).toBeInTheDocument()
  await act(() => new Promise((r) => setTimeout(r, 100)))
  // Без хвостов ночной смены (overnight) — тот же запрос, что у «Дня» списком, по одному на врача
  expect(days.filter((d) => d.startsWith('1:'))).toEqual(['1:'])
})

test('телефон: пациент в Telegram и с номером — рядом с «TG» есть «WA» (WhatsApp готовым текстом)', async () => {
  remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { patient: { id: 10, fullName: 'Бакыт М.', phone: '996555000010', telegram: true } }))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  renderApp()
  expect(await screen.findByRole('button', { name: /Напомнить в Telegram: Бакыт М\./ })).toBeInTheDocument()
  const wa = screen.getByRole('button', { name: /Напомнить в WhatsApp: Бакыт М\./ })
  await waitForSlow(() => expect(wa).toBeEnabled())
  await userEvent.click(wa)
  expect(opened[0]).toMatch(/whatsapp\.com\/send\/\?phone=996555000010/)
  vi.restoreAllMocks()
})

test('карточка приёма: «Напоминание отправлено … · Отправить ещё» — после вопроса повтор в WhatsApp (вместо «не ушло?»)', async () => {
  remindBackend(appointment(10, 1, '23:30', 'Бакыт М.', { reminderOpenedAt: new Date().toISOString() }))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /^23:30.*Бакыт М\./ }))
  const panel = await screen.findByRole('complementary', { name: 'Карточка приёма' })
  expect(within(panel).queryByRole('button', { name: 'не ушло?' })).not.toBeInTheDocument()
  const again = within(panel).getByRole('button', { name: 'Отправить ещё' })
  await waitForSlow(() => expect(again).toBeEnabled())
  await userEvent.click(again)
  expect(confirm.mock.calls[0]![0]).toMatch(/^Уже напоминали/)
  await waitForSlow(() => expect(opened).toHaveLength(1))
  vi.restoreAllMocks()
})
