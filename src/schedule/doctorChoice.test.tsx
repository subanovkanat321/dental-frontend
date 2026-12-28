import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { DoctorChoice } from './DoctorChoice'
import { TimePicker } from './TimePicker'
import { WeekDays } from './WeekDays'

/** «Новая запись»: ближайшее время на кнопке врача, неделя кружками и время сеткой. */

const doctors = [
  { id: 1, fullName: 'Асанова Гульнара', active: true, telegramLinked: true },
  { id: 2, fullName: 'Бекова Нурзат', active: true, telegramLinked: true },
] as Schemas['DoctorView'][]
const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>)

test('на кнопке врача — ближайшее время; нажали — врач и это время; у кого времени нет — так и написано', async () => {
  const tomorrow = addDays(todayIn(), 1)
  server.use(http.get('*/api/slots/nearest', () => HttpResponse.json({ specialties: [], slots: [{ doctorId: 2, startAt: slotInstant(tomorrow, 11 * 60 + 30) }] })))
  const onPick = vi.fn()
  show(<DoctorChoice doctors={doctors} value={1} duration={30} nearest onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /Бекова Н\..*завтра 11:30/ }))
  expect(onPick).toHaveBeenCalledWith(2, { date: tomorrow, time: '11:30' })
  await userEvent.click(screen.getByRole('button', { name: /Асанова Г\..*нет времени/ }))
  expect(onPick).toHaveBeenLastCalledWith(1, null)
})

test('сервер не ответил или «Сейчас» — просто имена, без «нет времени»', async () => {
  let asked = 0
  server.use(http.get('*/api/slots/nearest', () => { asked++; return HttpResponse.json({}, { status: 500 }) }))
  const view = show(<DoctorChoice doctors={doctors} value={1} duration={30} nearest={false} onPick={vi.fn()} />)
  expect(asked).toBe(0)
  view.unmount()
  show(<DoctorChoice doctors={doctors} value={1} duration={30} nearest onPick={vi.fn()} />)
  await waitForSlow(() => expect(asked).toBe(1))
  expect(screen.getByRole('button', { name: 'Бекова Н.' })).toBeInTheDocument()
})

test('неделя: прошедшие дни не нажать, назад в прошлое нельзя, вперёд — тот же день через неделю', async () => {
  // «Сейчас» в тестах — среда 11 ноября 2026
  const onPick = vi.fn()
  show(<WeekDays value="2026-11-12" doctorId={1} duration={30} onPick={onPick} />)
  const days = within(screen.getByRole('group', { name: 'Дни недели' })).getAllByRole('button')
  expect(days[1]).toBeDisabled()
  expect(days[0]).toBeDisabled()
  expect(days[4]).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(days[5]!)
  expect(onPick).toHaveBeenLastCalledWith('2026-11-13')
  await userEvent.click(screen.getByRole('button', { name: 'Неделя вперёд' }))
  expect(onPick).toHaveBeenLastCalledWith('2026-11-19')
})

test('время сеткой по частям дня: нажали — выбрано; без grid (телефон) сетки нет', async () => {
  server.use(http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, starts: [9 * 60, 14 * 60, 18 * 60].map((m) => slotInstant('2026-11-12', m)), free: [], breaks: [] })))
  const onChange = vi.fn()
  const view = show(<TimePicker grid date="2026-11-12" doctorId={1} duration={30} value="" onChange={onChange} />)
  await userEvent.click(within(await screen.findByRole('group', { name: 'Вечер' })).getByRole('button', { name: '18:00' }))
  expect(onChange).toHaveBeenCalledWith('18:00')
  view.unmount()
  show(<TimePicker date="2026-11-12" doctorId={1} duration={30} value="" onChange={onChange} />)
  expect(await screen.findByText(/Свободно: 09:00 … 18:00/)).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Вечер' })).toBeNull()
})
