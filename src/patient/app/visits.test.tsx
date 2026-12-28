import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { addDays, slotInstant, todayIn } from '../../lib/time'
import { renderApp } from '../../test/fixtures'
import { openAt, patientBooking, patientMe, patientServer, patientSmile } from '../../test/patient'
import { server } from '../../test/server'

/** «Приёмы»: предстоящие и история во всех клиниках; у прошедшего — зубы, рекомендации, 3D, квитанция и оценка. */
afterEach(() => openAt('/'))

/** Карточка прошедшего приёма по названию услуги. */
const pastOf = (service: string) => screen.getByRole('heading', { level: 3, name: service }).closest('article')!

test('история: по годам, зубы визита, рекомендации по нажатию; выбрать ребёнка — только его приёмы', async () => {
  openAt('/me#/visits/past')
  patientServer({ me: patientMe({ patientLogin: true }) })
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('region', { name: '2025' })).toBeInTheDocument()
  const own = pastOf('Пломба')
  expect(within(own).getByTitle('36 — пломба')).toBeInTheDocument()
  expect(within(own).getByTitle('16 — кариес')).toBeInTheDocument()
  expect(within(own).queryByText('Не ешьте 2 часа.')).not.toBeInTheDocument()
  await user.click(within(own).getByRole('button', { name: /Рекомендации после приёма/ }))
  expect(within(own).getByText('Не ешьте 2 часа.')).toBeInTheDocument()
  // Клиника «Улыбка Б» онлайн не записывает — «Записаться снова» у её приёма нет
  expect(within(own).queryByRole('button', { name: /Записаться снова/ })).not.toBeInTheDocument()

  await user.click(within(screen.getByRole('group', { name: 'Чьи приёмы' })).getByRole('button', { name: 'Айсулуу' }))
  expect(screen.queryByRole('heading', { level: 3, name: 'Пломба' })).not.toBeInTheDocument()
  expect(within(pastOf('Лечение кариеса')).getByTitle('75 — пломба')).toBeInTheDocument()
  // Чьи приёмы — личное: в адресе только раздел
  expect(window.location.hash).toBe('#/visits/past')
})

test('«Записаться снова» у прошлого приёма ребёнка — та же услуга и врач, записываем ребёнка', async () => {
  openAt('/me#/visits/past')
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(
    http.get('*/api/patient/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [slotInstant(addDays(todayIn(), 1), 600)], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Записаться снова: Лечение кариеса, Айгерим Садыкова' }))
  // Услуга и врач уже выбраны — сразу день
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: /^Ближайшее свободное/ }))
  await user.click(await screen.findByRole('button', { name: '10:00' }))
  const who = await screen.findByRole('group', { name: 'Кого записываем?' })
  expect(within(who).getByRole('button', { name: 'Айсулуу Тестова' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(who).getByRole('button', { name: /Себя/ })).toHaveAttribute('aria-pressed', 'false')
})

test('приём с отбеливанием: «Что это было — в 3D» открывает объяснение', async () => {
  openAt('/me#/visits/past')
  const smile = patientSmile()
  smile.clinics![0]!.visits = [{ id: 51, canRate: false, startAt: '2026-10-01T06:00:00Z', serviceName: 'Отбеливание ZOOM', doctorName: 'Айгерим Садыкова', patientName: 'Жылдыз Тестова', self: true }]
  patientServer({ me: patientMe({ patientLogin: true }), smile })
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('heading', { level: 3, name: 'Отбеливание ZOOM' })
  await user.click(within(pastOf('Отбеливание ZOOM')).getByRole('button', { name: /Что это было — в 3D/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Отбеливание' })
  expect(within(dialog).getByText(/разрушает красящие пигменты/)).toBeInTheDocument()
})

test('«Оцените приём»: недавний приём без оценки — звёзды и отзыв уходят на сервер, дальше «Спасибо»; уже оценённый — «уже сохранена»', async () => {
  openAt('/me#/visits/past')
  const smile = patientSmile()
  smile.clinics![0]!.visits = [
    { id: 51, startAt: '2026-11-07T06:00:00Z', serviceName: 'Осмотр', doctorName: 'Айгерим Садыкова', patientName: 'Жылдыз Тестова', self: true, teeth: [], canRate: true },
    { id: 52, startAt: '2026-11-05T06:00:00Z', serviceName: 'Чистка', doctorName: 'Айгерим Садыкова', patientName: 'Жылдыз Тестова', self: true, teeth: [], canRate: true },
  ]
  let sent: unknown = null
  patientServer({ me: patientMe({ patientLogin: true }), smile })
  server.use(
    http.post('*/api/patient/visits/51/review', async ({ request }) => { sent = await request.json(); return new HttpResponse(null, { status: 204 }) }),
    http.post('*/api/patient/visits/52/review', () => HttpResponse.json({ detail: 'Оценка уже сохранена — спасибо!', code: 'already-rated' }, { status: 409 })),
  )
  renderApp()
  const forms = await screen.findAllByRole('form', { name: 'Оцените приём' })
  expect(forms).toHaveLength(2)
  const [first, second] = forms as [HTMLElement, HTMLElement]
  // Пока нет звёзд — нечего отправлять
  expect(within(first).queryByRole('button', { name: 'Отправить оценку' })).not.toBeInTheDocument()
  await userEvent.click(within(first).getByRole('button', { name: '2 из 5' }))
  expect(within(first).getByRole('button', { name: '1 из 5' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(first).getByRole('button', { name: '3 из 5' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.type(within(first).getByRole('textbox', { name: /Что было не так/ }), 'Долго ждал')
  await userEvent.click(within(first).getByRole('button', { name: 'Отправить оценку' }))
  expect(await screen.findByText('Спасибо за оценку! Клиника её увидит.')).toBeInTheDocument()
  expect(sent).toEqual({ rating: 2, comment: 'Долго ждал', published: false })

  await userEvent.click(within(second).getByRole('button', { name: '5 из 5' }))
  expect(within(second).getByRole('textbox', { name: /Пару слов о приёме/ })).toBeInTheDocument()
  await userEvent.click(within(second).getByRole('button', { name: 'Отправить оценку' }))
  expect(await screen.findByText('Оценка этого приёма уже сохранена — спасибо!')).toBeInTheDocument()
})

test('предстоящие: свои и из другой клиники в одном списке; приём там — сначала переключить клинику', async () => {
  openAt('/me#/visits')
  const smile = patientSmile()
  smile.clinics![1]!.upcoming = [{ id: 44, startAt: slotInstant(addDays(todayIn(), 1), 900), serviceName: 'Консультация', doctorName: 'Бакыт Б.', status: 'REQUESTED', patientName: 'Жылдыз Тестова', self: true }]
  let chosen: unknown = null
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }), smile })
  server.use(http.put('*/api/patient/clinic', async ({ request }) => { chosen = await request.json(); return new HttpResponse(null, { status: 204 }) }))
  renderApp()
  const other = await screen.findByRole('button', { name: /Консультация/ })
  // Ближайший — первым, хотя он в другой клинике
  const all = screen.getAllByRole('listitem').map((li) => li.textContent ?? '')
  expect(all.findIndex((x) => x.includes('Консультация'))).toBeLessThan(all.findIndex((x) => x.includes('Осмотр')))
  expect(other).toHaveTextContent('Другая клиника')
  expect(other).toHaveTextContent('Ждёт подтверждения')
  await userEvent.click(other)
  await waitFor(() => expect(chosen).toEqual({ clinicId: 2 }))
})

test('ссылка на приём в другой клинике — не «записи нет», а кнопка «Открыть эту клинику»', async () => {
  openAt('/me#/visit/44')
  const smile = patientSmile()
  smile.clinics![1]!.upcoming = [{ id: 44, startAt: slotInstant(addDays(todayIn(), 1), 900), serviceName: 'Консультация', doctorName: 'Бакыт Б.', status: 'SCHEDULED', patientName: 'Жылдыз Тестова', self: true }]
  let chosen: unknown = null
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }), smile })
  server.use(http.put('*/api/patient/clinic', async ({ request }) => { chosen = await request.json(); return new HttpResponse(null, { status: 204 }) }))
  renderApp()
  expect(await screen.findByText(/У вас запись в «.+»: завтра, в 15:00/)).toBeInTheDocument()
  expect(screen.queryByText('Этой записи уже нет')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Открыть эту клинику' }))
  await waitFor(() => expect(chosen).toEqual({ clinicId: 2 }))
})

test('приёма по ссылке уже нет — так и сказано, с кнопкой к списку', async () => {
  openAt('/me#/visit/999')
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }) })
  renderApp()
  expect(await screen.findByText('Этой записи уже нет')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Все приёмы' }))
  expect(await screen.findByRole('group', { name: 'Приёмы' })).toBeInTheDocument()
})
