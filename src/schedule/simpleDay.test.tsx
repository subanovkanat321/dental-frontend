import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { todayIn } from '../lib/time'
import { waitForSlow, warmSchedule } from '../test/wait'

/**
 * «Быстрее блокнота» (2026-11-30, владелец: «программа должна быть простой»): строка дня — время, имя, что; приём идёт —
 * «✓ Состоялся» одним нажатием; пришёл или подтвердил — без кнопок «Напомнить»; состоялся без оплаты — «к оплате»;
 * новичку — одна подсказка «Нажмите на свободное время…»; в «Новой записи» — «＋ Новый пациент «имя»» под поиском.
 * Пациенты — вымышленные.
 */
type Appointment = Schemas['AppointmentView']

const at = (time: string) => new Date(`${todayIn()}T${time}:00+06:00`).toISOString()

beforeAll(warmSchedule, 60_000)
beforeEach(() => {
  // Телефон: «День» списком — так его видят врачи в Telegram
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width') || query.includes('coarse'),
    media: query, addEventListener() {}, removeEventListener() {}, onchange: null,
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
  vi.stubGlobal('innerWidth', 390)
  fixNow(at('12:00'))
  localStorage.setItem('crm.schedule.view.v2', '1')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function backend(list: Appointment[], free: { start: string; end: string }[] = []) {
  let items = [...list]
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? items : [])),
    http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, starts: [], free, breaks: [] })),
    http.post('*/api/appointments/:id/status', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['AppointmentRequestsChangeStatus']
      calls.push(`status:${params.id}:${body.status}`)
      items = items.map((a) => (String(a.id) === params.id ? { ...a, status: body.status, version: a.version + 1 } : a))
      return HttpResponse.json(items.find((a) => String(a.id) === params.id))
    }),
  )
  return calls
}

const rowOf = async (name: string) => (await screen.findByRole('button', { name: new RegExp(`, ${name}: `) })).closest('li')!

test('приём начался — «✓ Состоялся» прямо в строке, одно нажатие; «Вернуть» под строкой', async () => {
  const calls = backend([appointment(10, 1, '11:30', 'Бакыт Тестов')])
  renderApp()
  const row = await rowOf('Бакыт Тестов')
  // Напоминать уже поздно — кнопок TG/WA нет, есть следующий шаг
  expect(within(row).queryByRole('button', { name: /Напомнить/ })).not.toBeInTheDocument()
  await userEvent.click(within(row).getByRole('button', { name: 'Приём состоялся: Бакыт Тестов, 11:30' }))
  await waitForSlow(() => expect(calls).toEqual(['status:10:DONE']))
  expect(await within(row).findByText('Отмечено: приём состоялся')).toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'Вернуть' })).toBeInTheDocument()
})

test('подтвердил или уже пришёл — «Напомнить» в строке не предлагаем; не напомнили — кнопка есть', async () => {
  backend([
    appointment(11, 1, '15:00', 'Айгуль Тестова', { reply: 'CONFIRMED' }),
    appointment(12, 1, '16:00', 'Нурлан Тестов', { arrivedAt: at('11:50') }),
    appointment(13, 1, '17:00', 'Динара Тестова'),
  ])
  renderApp()
  expect(within(await rowOf('Айгуль Тестова')).queryByRole('button', { name: /Напомнить/ })).not.toBeInTheDocument()
  expect(within(await rowOf('Нурлан Тестов')).queryByRole('button', { name: /Напомнить/ })).not.toBeInTheDocument()
  expect(await within(await rowOf('Динара Тестова')).findByRole('button', { name: /Напомнить в WhatsApp: Динара Тестова/ })).toBeInTheDocument()
})

test('состоялся, а оплату не отметили — «к оплате» в строке; оплачен — нет', async () => {
  backend([
    appointment(14, 1, '09:00', 'Бакыт Тестов', { status: 'DONE' }),
    appointment(15, 1, '09:30', 'Айгуль Тестова', { status: 'DONE', paidSom: 500 }),
  ])
  renderApp()
  expect(await rowOf('Бакыт Тестов')).toHaveTextContent('Приём состоялся · к оплате')
  expect(await rowOf('Айгуль Тестова')).not.toHaveTextContent('к оплате')
})

test('новичку — одна подсказка «Нажмите на свободное время…»; ✕ — больше не показываем', async () => {
  backend([appointment(16, 1, '15:00', 'Динара Тестова')], [{ start: at('13:00'), end: at('15:00') }])
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const first = renderApp()
  const hint = await screen.findByText('Нажмите на свободное время, чтобы записать пациента')
  await user.click(within(hint.closest('p')!).getByRole('button', { name: 'Закрыть подсказку' }))
  expect(screen.queryByText('Нажмите на свободное время, чтобы записать пациента')).not.toBeInTheDocument()
  expect(localStorage.getItem('crm.schedule.bookHint')).toBe('seen')
  first.unmount()
  renderApp()
  await rowOf('Динара Тестова')
  expect(screen.queryByText('Нажмите на свободное время, чтобы записать пациента')).not.toBeInTheDocument()
})

test('«как в блокноте»: свободное время → имя в поиске → «＋ Новый пациент «имя»» — имя уже в форме, курсор в номере', async () => {
  backend([], [{ start: at('13:00'), end: at('15:00') }])
  server.use(http.post('*/api/patients/search', () => HttpResponse.json([] satisfies Schemas['PatientView'][])))
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderApp()
  await user.click(await screen.findByRole('button', { name: /Свободно с 13:00 до 15:00/ }))
  const panel = await screen.findByRole('complementary', { name: 'Новая запись' })
  await user.type(within(panel).getByRole('searchbox', { name: 'Имя или номер' }), 'Бекова Айжан')
  await user.click(await within(panel).findByRole('button', { name: '＋ Новый пациент «Бекова Айжан»' }))
  expect(within(panel).getByLabelText('Имя и фамилия')).toHaveValue('Бекова Айжан')
  expect(within(panel).getByRole('textbox', { name: 'Телефон' })).toHaveFocus()
  // Дата рождения — сразу на виду, «откуда узнал» и метки — свёрнуты
  expect(within(panel).getByLabelText('Дата рождения')).toBeVisible()
  expect(within(panel).getByRole('button', { name: /Ещё о пациенте/ })).toHaveAttribute('aria-expanded', 'false')
  expect(within(panel).queryByLabelText('Откуда узнал о клинике')).not.toBeInTheDocument()
})
