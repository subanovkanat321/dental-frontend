import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { pickSlot, stepText } from '../test/wizard'
import { DoctorSite, type DoctorPage } from './DoctorSite'
import { withChannel, type ClinicPage, type WebBooked, type WebBookingInfo } from './web'

/** «Моя ссылка для записи»: страница врача /c/<код>/d/<id>?from=doctor и запись только к нему. Врачи и пациенты вымышленные. */

const DOCTOR: DoctorPage = {
  id: 2, fullName: 'Бакыт Маматов', specialty: 'Хирург', languages: ['ru'], services: [{ name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }],
  rating: { count: 0 }, reviews: [], clinicName: 'Улыбка', clinicUrl: '/c/abc123', bookingUrl: '/c/abc123/d/2#book',
  telegramUrl: 'https://t.me/tish_bot?start=d_abc123_2', clinicListed: true, pageUrl: '/c/abc123/d/2', works: [], awards: [],
}

const CLINIC: ClinicPage = {
  name: 'Улыбка', settingUp: false, phones: ['996555000111'], doctors: [],
  services: [{ name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500, group: 'EXAM' }],
}

const INFO: WebBookingInfo = {
  clinicName: 'Улыбка', legalName: 'ИП Садыкова', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова' }, { id: 2, fullName: 'Бакыт Маматов', photoUrl: '/photos/2.jpg' }],
  services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60 }],
  // Бакыт делает только осмотр; Айгерим — всё
  doctorServices: [{ doctorId: 2, serviceTypeIds: [5] }],
}

let slotQueries: string[] = []

function backend(post: (body: Record<string, unknown>) => Response, info: WebBookingInfo = INFO) {
  server.use(
    http.get('*/web/doctor', () => HttpResponse.json(DOCTOR)),
    http.get('*/web/clinic', () => HttpResponse.json(CLINIC)),
    http.get('*/web/free-today', () => HttpResponse.json([])),
    http.get('*/web/booking', () => HttpResponse.json(info)),
    http.get('*/web/booking/slots', ({ request }) => {
      slotQueries.push(new URL(request.url).search)
      const date = new URL(request.url).searchParams.get('date')!
      return HttpResponse.json({ workingDay: true, starts: [`${date}T04:00:00Z`], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])
    }),
    http.get('*/web/booking/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.get('*/web/booking/short-days', () => HttpResponse.json([])),
    http.post('*/web/booking', async ({ request }) => post(await request.json() as Record<string, unknown>)),
  )
}

afterEach(() => {
  slotQueries = []
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('кнопки записи на странице врача — только к нему: запись на его же странице, бот — его ссылкой, метка канала сохраняется', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/2?from=doctor')
  backend(() => new HttpResponse(null, { status: 500 }))
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бакыт Маматов' })
  for (const a of screen.getAllByRole('link', { name: /Записаться/ }).filter((l) => !l.getAttribute('href')?.startsWith('https'))) expect(a).toHaveAttribute('href', '/c/abc123/d/2?from=doctor#book')
  expect(screen.getByRole('link', { name: /Записаться в Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=d_abc123_2_doctor')
  // Услуга ведёт в запись к этому врачу с её разделом
  expect(within(screen.getByRole('region', { name: 'Услуги и цены' })).getByRole('link', { name: /Осмотр и консультация/ }))
    .toHaveAttribute('href', '/c/abc123/d/2?from=doctor&group=EXAM#book')
  // Ни одной ссылки на общую запись клиники (там другие врачи)
  expect(document.querySelector('a[href*="/c/abc123?"], a[href="/c/abc123#book"]')).toBeNull()
})

test('метка канала в боте: ссылка врача d_<код>_<id> тоже получает «_метку», чужие ссылки — как были', () => {
  expect(withChannel('https://t.me/b?start=d_abc123_2', 'doctor')).toBe('https://t.me/b?start=d_abc123_2_doctor')
  expect(withChannel('https://t.me/b?start=c_abc123', 'doctor')).toBe('https://t.me/b?start=c_abc123_doctor')
  expect(withChannel('https://t.me/b?start=r_K7M4PQ2X', 'doctor')).toBe('https://t.me/b?start=r_K7M4PQ2X')
})

test('запись по ссылке врача: врач сверху, шага «Врач» и других врачей нет, только его услуги и время; заявка — с onlyDoctorId', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/2?from=doctor')
  let sent: Record<string, unknown> = {}
  backend((body) => {
    sent = body
    return HttpResponse.json({
      startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Бакыт Маматов', serviceName: 'Осмотр и консультация',
      clinicName: 'Улыбка', phones: ['996555000111'],
    } satisfies WebBooked, { status: 201 })
  })
  const user = userEvent.setup()
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бакыт Маматов' })
  await user.click(screen.getAllByRole('link', { name: /Записаться к врачу/ })[0]!)
  expect(window.location.hash).toBe('#book')
  expect(window.location.search).toBe('?from=doctor')

  // Врач зафиксирован сверху: фото и имя
  const locked = await screen.findByRole('note', { name: 'Запись к врачу' })
  expect(locked).toHaveTextContent('Бакыт Маматов')
  expect(locked.querySelector('img')).toHaveAttribute('src', '/photos/2.jpg')
  // Услуга у врача одна, врач один — шагов «Услуга» и «Врач» нет: сразу дата (Дата → Время → Контакты)
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  expect(stepText()).toBe('Шаг 1 из 3')
  expect(screen.queryByText('Айгерим Садыкова')).not.toBeInTheDocument()
  expect(screen.queryByText('Чистка')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Любой свободный/ })).not.toBeInTheDocument()

  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  expect(slotQueries.every((q) => q.includes('doctorId=2'))).toBe(true)
  // «Ваша запись»: врач — без «Изменить»
  expect(screen.queryByRole('button', { name: /Изменить врач/i })).not.toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Телефон' }), '700112233')
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).toMatchObject({ doctorId: 2, onlyDoctorId: 2, serviceTypeId: 5, from: 'doctor' })
})

test('врача нет среди записи онлайн — честно «недоступна» и телефон клиники, а не запись к другим врачам', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/2#book')
  backend(() => new HttpResponse(null, { status: 500 }), { ...INFO, doctors: [{ id: 1, fullName: 'Айгерим Садыкова' }] })
  render(<DoctorSite />)
  expect(await screen.findByText(/Онлайн-запись к этому врачу сейчас недоступна/)).toBeInTheDocument()
  expect(screen.queryByText('Айгерим Садыкова')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')
})
