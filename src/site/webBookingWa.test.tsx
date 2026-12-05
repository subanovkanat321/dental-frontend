import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { pickSlot } from '../test/wizard'
import { ClinicSite } from './ClinicSite'
import { waTokenFromUrl, type ClinicPage, type SiteProblem, type WebBooked, type WebBookingInfo } from './web'

/** Запись по ссылке из чата WhatsApp (/c/<код>?wa=<секрет>#book, ADR 0012 бэкенда). Клиника и пациенты — вымышленные. */
const TOKEN = 'Abc_def-123456789012345678901234567890ABCDE'.slice(0, 43)

const PAGE: ClinicPage = {
  name: 'Улыбка', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], telegramUrl: undefined,
  doctors: [{ fullName: 'Бакыт Маматов' }], services: [], bookingUrl: '/c/abc123#book', settingUp: false,
}

const INFO: WebBookingInfo = {
  clinicName: 'Улыбка', legalName: 'ИП Садыкова', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова' }, { id: 2, fullName: 'Бакыт Маматов' }],
  services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60 }],
  whatsapp: '996555000111', whatsappBookingUrl: 'https://wa.me/996555000111?text=%D0%97%D0%B0%D0%BF%D0%B8%D1%81%D0%B0%D1%82%D1%8C%D1%81%D1%8F',
}

const BOOKED: WebBooked = {
  startAt: '2030-01-01T04:00:00Z', endAt: '2030-01-01T04:30:00Z', doctorName: 'Бакыт Маматов', serviceName: 'Осмотр и консультация',
  clinicName: 'Улыбка', phones: ['996555000111'],
}

function backend(pass: () => Response, post: (body: Record<string, unknown>) => Response) {
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(PAGE)),
    http.get('*/web/booking', () => HttpResponse.json(INFO)),
    http.get('*/web/booking/wa', ({ request }) => (new URL(request.url).searchParams.get('token') === TOKEN ? pass()
      : HttpResponse.json({ code: 'wa-link-expired' } satisfies SiteProblem, { status: 409 }))),
    http.get('*/web/booking/slots', ({ request }) => {
      const date = new URL(request.url).searchParams.get('date')!
      return HttpResponse.json({ workingDay: true, starts: [`${date}T04:00:00Z`], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])
    }),
    http.get('*/web/booking/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.post('*/web/booking', async ({ request }) => post(await request.json() as Record<string, unknown>)),
  )
}

async function toContacts(user: ReturnType<typeof userEvent.setup>) {
  render(<ClinicSite />)
  await user.click(await screen.findByRole('button', { name: /^.?Консультация \/ осмотр/ }))
  await user.click(await screen.findByRole('button', { name: /Бакыт Маматов/ }))
  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  await user.type(screen.getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Тестова')
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('секрет из адреса: только 43 символа base64url', () => {
  expect(waTokenFromUrl(`?wa=${TOKEN}`)).toBe(TOKEN)
  expect(waTokenFromUrl('?wa=short')).toBeNull()
  expect(waTokenFromUrl('')).toBeNull()
})

test('ссылка из WhatsApp: номер подтверждён — маска вместо поля телефона, без SMS и звонка; заявка уходит с секретом, без номера', async () => {
  window.history.replaceState(null, '', `/c/abc123?wa=${TOKEN}#book`)
  let sent: Record<string, unknown> = {}
  backend(() => HttpResponse.json({ phone: '+996***01' }), (body) => {
    sent = body
    return HttpResponse.json(BOOKED, { status: 201 })
  })
  const user = userEvent.setup()
  await toContacts(user)

  // Поля телефона нет — номер показан маской и заблокирован
  expect(screen.queryByRole('textbox', { name: 'Телефон' })).toBeNull()
  const phone = screen.getByRole('note', { name: 'Телефон' })
  expect(phone).toHaveTextContent('+996***01')
  expect(phone).toHaveTextContent('подтверждён в WhatsApp')
  expect(screen.getByText(/подтверждение придёт в WhatsApp/)).toBeInTheDocument()
  // Кнопки «Записаться в WhatsApp» здесь нет — пациент уже пришёл из WhatsApp
  expect(screen.queryByRole('link', { name: /Записаться в WhatsApp/ })).toBeNull()

  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  const done = await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).toMatchObject({ waToken: TOKEN, fullName: 'Айгуль Тестова', consent: true })
  expect(sent).not.toHaveProperty('phone')
  expect(within(done).getByText(/сообщение придёт в WhatsApp/)).toBeInTheDocument()
})

test('ссылка устарела: предупреждение и обычное поле телефона; использована во время записи (409) — тоже телефон', async () => {
  window.history.replaceState(null, '', '/c/abc123?wa=' + 'x'.repeat(43) + '#book')
  backend(() => HttpResponse.json({ phone: '+996***01' }), () => HttpResponse.json({}, { status: 500 }))
  const user = userEvent.setup()
  await toContacts(user)
  expect(screen.getByText(/Ссылка из WhatsApp устарела/)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Телефон' })).toBeInTheDocument()
})

test('ссылку успели использовать — 409 при записи: форма просит номер', async () => {
  window.history.replaceState(null, '', `/c/abc123?wa=${TOKEN}#book`)
  backend(() => HttpResponse.json({ phone: '+996***01' }),
    () => HttpResponse.json({ code: 'wa-link-expired', detail: 'Ссылка из WhatsApp устарела' } satisfies SiteProblem, { status: 409 }))
  const user = userEvent.setup()
  await toContacts(user)
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/Ссылка из WhatsApp устарела/)
  expect(screen.getByRole('textbox', { name: 'Телефон' })).toBeInTheDocument()
})

test('WhatsApp клиники подключён через Tish: на форме «Записаться в WhatsApp» — ссылка wa.me с текстом «Записаться»', async () => {
  window.history.replaceState(null, '', '/c/abc123#book')
  backend(() => HttpResponse.json({ phone: '' }), () => HttpResponse.json(BOOKED, { status: 201 }))
  render(<ClinicSite />)
  const link = await screen.findByRole('link', { name: /Записаться в WhatsApp/ })
  expect(link).toHaveAttribute('href', INFO.whatsappBookingUrl)
  // Старой подсказки «Удобнее в WhatsApp?» рядом нет — одна кнопка
  expect(screen.queryByText('Удобнее в WhatsApp?')).toBeNull()
})
