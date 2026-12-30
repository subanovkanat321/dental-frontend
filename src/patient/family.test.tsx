import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { slotInstant, todayIn, addDays } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { pickSlot } from '../test/wizard'
import { waitForSlow } from '../test/wait'
import { relationKey } from './app/people'

/**
 * Мама записывает детей из своего Telegram: «Кого записываем?», новый ребёнок, приёмы с именами, «Семья».
 * Люди вымышленные.
 */
type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']
type Book = Schemas['PatientBookingControllerBook']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
})

const tomorrow = addDays(todayIn(), 1)

const own: Booking = { id: 9, startAt: slotInstant(tomorrow, 600), status: 'SCHEDULED', doctorId: 1, doctorName: 'Айгерим Садыкова',
  serviceName: 'Лечение кариеса', patientId: 40, patientName: 'Жылдыз Асанова', self: true, waiting: false }

const childBooking: Booking = { id: 12, startAt: slotInstant(addDays(todayIn(), 2), 660), status: 'REQUESTED', doctorId: 1,
  doctorName: 'Айгерим Садыкова', serviceName: 'Осмотр', patientId: 41, patientName: 'Аружан Асанова', self: false, waiting: false }

const mom = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Асанова', phone: '996700112233',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [{ id: 41, fullName: 'Аружан Асанова', relation: 'CHILD' }],
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false,
  ...extra,
})

/** Сервер записи: свободно 10:00 и 11:00 завтра; запоминает тело записи. */
function bookingServer(me: () => Me, onBook: (body: Book) => Booking) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/free-days', () => HttpResponse.json([tomorrow])),
    http.get('*/api/patient/slots', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('date') === tomorrow
      ? { workingDay: true, starts: [slotInstant(tomorrow, 600), slotInstant(tomorrow, 660)], taken: [], breaks: [] }
      : { workingDay: true, starts: [], taken: [], breaks: [] })),
    http.post('*/api/patient/booking', async ({ request }) => HttpResponse.json(onBook(await request.json() as Book), { status: 201 })),
  )
}

test('у мамы своя запись: «Записать ещё» → «Кого записываем?» → новый ребёнок с датой рождения', async () => {
  fakeTelegram()
  let me = mom({ booking: own, bookings: [own] })
  let booked: Book | null = null
  bookingServer(() => me, (body) => {
    booked = body
    const b: Booking = { ...childBooking, id: 13, startAt: body.startAt, patientId: 42, patientName: 'Бекзат Асанов' }
    me = { ...me, bookings: [own, b] }
    return b
  })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Подробнее' }))
  expect(await screen.findByRole('heading', { name: 'Ваша запись' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Записать ещё — себя или ребёнка' }))

  await pickSlot(user, tomorrow, '11:00')
  const who = screen.getByRole('group', { name: 'Кого записываем?' })
  // У себя запись уже есть — «Себя» не выбрать; по умолчанию — ребёнок из семьи
  expect(within(who).getByRole('button', { name: /Себя.*уже записан/ })).toBeDisabled()
  expect(within(who).getByRole('button', { name: 'Аружан Асанова' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('checkbox', { name: /Я законный представитель: Аружан Асанова/ })).toBeInTheDocument()

  await user.click(within(who).getByRole('button', { name: 'Ребёнка или родственника' }))
  // Своя карточка есть — своё имя не спрашиваем, телефон — «Ваш телефон»
  expect(screen.queryByRole('textbox', { name: 'Ваше имя' })).toBeNull()
  expect(screen.getByText('Ваш телефон')).toBeInTheDocument()
  // Без имени ребёнка — подсказка под полем
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByText('Укажите имя родственника')).toBeInTheDocument()

  await user.type(screen.getByRole('textbox', { name: 'Имя и фамилия' }), 'Бекзат Асанов')
  await user.click(within(screen.getByRole('group', { name: 'Кем приходится вам' })).getByRole('button', { name: 'Сын' }))
  expect(within(screen.getByRole('group', { name: 'Кем приходится вам' })).getByRole('button', { name: 'Сын' }))
    .toHaveAttribute('aria-pressed', 'true')
  // Дату набрали не до конца — запись не уходит молча без неё
  const birth = screen.getByRole('textbox', { name: 'Дата рождения (необязательно)' })
  await user.type(birth, '1503')
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByText('Допишите дату: ДД.ММ.ГГГГ')).toBeInTheDocument()
  await user.type(birth, '2020')
  await user.click(screen.getByRole('checkbox', { name: /Я законный представитель: Бекзат Асанов/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  // Сразу после записи — «Талон на приём» (2026-12-21); «К моей записи» ведёт к карточке записи
  expect(await screen.findByRole('group', { name: /^Талон на приём №/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'К моей записи' }))
  expect(await screen.findByRole('heading', { name: 'Запись: Бекзат Асанов' })).toBeInTheDocument()
  expect(booked).toEqual({ doctorId: 1, serviceTypeId: 5, startAt: slotInstant(tomorrow, 660), fullName: 'Жылдыз Асанова', consent: true,
    comment: '', relative: { fullName: 'Бекзат Асанов', birthDate: '2020-03-15', relation: 'CHILD', role: 'SON' } })
  // В «Приёмах» их теперь две
  await user.click(screen.getByRole('link', { name: 'Приёмы' }))
  expect(await screen.findByRole('button', { name: /Предстоящие.*2/ })).toHaveAttribute('aria-pressed', 'true')
})

test('первая запись — сразу ребёнка: спрашиваем и своё имя', async () => {
  fakeTelegram()
  let booked: Book | null = null
  bookingServer(() => mom({ hasCard: false, relatives: [], fullName: 'Жылдыз' }), (body) => {
    booked = body
    return { ...childBooking, startAt: body.startAt }
  })
  const user = userEvent.setup()
  renderApp()
  await pickSlot(user, tomorrow, '10:00')
  const who = screen.getByRole('group', { name: 'Кого записываем?' })
  expect(within(who).getByRole('button', { name: 'Себя' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(who).getByRole('button', { name: 'Ребёнка или родственника' }))
  // Имя из Telegram известно — строкой; поправить — «Изменить»
  expect(screen.queryByRole('textbox', { name: 'Ваше имя' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Изменить имя' }))
  const ownName = screen.getByRole('textbox', { name: 'Ваше имя' })
  await user.clear(ownName)
  await user.type(ownName, 'Жылдыз Асанова')
  await user.type(screen.getByRole('textbox', { name: 'Имя и фамилия' }), 'Аружан')
  await user.click(within(screen.getByRole('group', { name: 'Кем приходится вам' })).getByRole('button', { name: 'Сестра' }))
  await user.type(screen.getByRole('textbox', { name: /телефон/i }), '0700 11 22 33')
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await waitForSlow(() => expect(booked).not.toBeNull())
  expect(booked!.fullName).toBe('Жылдыз Асанова')
  expect(booked!.relative).toEqual({ fullName: 'Аружан', relation: 'SIBLING', role: 'SISTER', phone: '0700112233' })
})

test('по-кыргызски: «Кимди жаздырабыз?» — бала тизмеден', async () => {
  fakeTelegram()
  let booked: Book | null = null
  bookingServer(() => mom({ lang: 'ky' }), (body) => {
    booked = body
    return { ...childBooking, startAt: body.startAt }
  })
  const user = userEvent.setup()
  renderApp()
  await pickSlot(user, tomorrow, '10:00', 'ky')
  const who = screen.getByRole('group', { name: 'Кимди жаздырабыз?' })
  expect(within(who).getByRole('button', { name: 'Өзүмдү' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(who).getByRole('button', { name: 'Аружан Асанова' }))
  // Своё имя для ребёнка из списка не нужно
  expect(screen.queryAllByRole('textbox')).toHaveLength(0) // ни имени, ни комментария (он свёрнут)
  await user.click(screen.getByRole('checkbox', { name: /Мен мыйзамдуу өкүлмүн: Аружан Асанова/ }))
  await user.click(screen.getByRole('button', { name: 'Жазылуу' }))
  await waitForSlow(() => expect(booked).not.toBeNull())
  expect(booked!.patientId).toBe(41)
  expect(booked!).not.toHaveProperty('relative')
})

test('приёмы по-русски и по-кыргызски: чьи; отменить запись ребёнка — по её id', async () => {
  fakeTelegram()
  let me = mom({ lang: 'ky', booking: own, bookings: [own, childBooking] })
  const cancelled: (string | null)[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.post('*/api/patient/booking/cancel', ({ request }) => {
      cancelled.push(new URL(request.url).searchParams.get('appointmentId'))
      me = { ...me, bookings: [own] }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  // Главная: ближайшая — своя запись; вкладка «Кабылдоо» — все
  expect(await screen.findByRole('heading', { name: 'Жакынкы кабыл алууңуз' })).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Кабылдоо' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Кабыл алуулар' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Лечение кариеса.*Сиз/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Осмотр.*Аружан/ }))
  expect(await screen.findByRole('heading', { name: 'Жазылуу: Аружан Асанова' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /^RU$|Русский/ }))
  expect(screen.getByRole('heading', { name: 'Запись: Аружан Асанова' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Отменить запись' }))
  await user.click(screen.getByRole('button', { name: /Точно отменить/ }))
  expect(await screen.findByRole('heading', { name: 'Ваш ближайший приём' })).toBeInTheDocument()
  expect(cancelled).toEqual(['12'])
})

test('детская клиника: «Себя» нет — по умолчанию ребёнок из семьи', async () => {
  fakeTelegram()
  bookingServer(() => mom({ audience: 'KIDS', bookings: [] }), () => childBooking)
  const user = userEvent.setup()
  renderApp()
  await pickSlot(user, tomorrow, '10:00')
  const who = await screen.findByRole('group', { name: 'Кого записываем?' })
  expect(within(who).queryByRole('button', { name: /Себя/ })).toBeNull()
  expect(within(who).getByRole('button', { name: 'Аружан Асанова' })).toHaveAttribute('aria-pressed', 'true')
})

test('«Семья» на главной: у кого когда приём; у ребёнка записи нет — «Записать» сразу на него', async () => {
  fakeTelegram()
  const me = mom({ booking: own, bookings: [own, childBooking],
    relatives: [{ id: 41, fullName: 'Аружан Асанова', relation: 'CHILD' }, { id: 42, fullName: 'Бекзат Асанов', relation: 'CHILD' }] })
  bookingServer(() => me, () => childBooking)
  const user = userEvent.setup()
  renderApp()
  const family = await screen.findByRole('region', { name: 'Семья' })
  const rows = within(family).getAllByRole('listitem')
  // Своего приёма здесь нет — он крупно наверху
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent(/Аружан.*в 11:00/)
  expect(rows[1]).toHaveTextContent(/Бекзат.*Записи нет/)
  await user.click(within(family).getByRole('button', { name: 'Записать: Бекзат Асанов' }))
  await pickSlot(user, tomorrow, '11:00')
  expect(within(screen.getByRole('group', { name: 'Кого записываем?' })).getByRole('button', { name: 'Бекзат Асанов' }))
    .toHaveAttribute('aria-pressed', 'true')
})

test('раздел «Семья»: у каждого — приём, кем приходится и сколько лет; «История» — приёмы только этого человека', async () => {
  fakeTelegram()
  const me = mom({ booking: own, bookings: [own, childBooking],
    relatives: [{ id: 41, fullName: 'Аружан Асанова', relation: 'CHILD', role: 'DAUGHTER', birthDate: '2018-03-05' }], wards: [{ id: 7, fullName: 'Бекзат Вымышленный' }] })
  bookingServer(() => me, () => childBooking)
  server.use(http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, checkups: [], clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true,
    upcoming: [], visits: [{ id: 3, startAt: '2026-10-01T04:00:00Z', serviceName: 'Чистка', patientName: 'Аружан Асанова', self: false, canRate: false },
      { id: 4, startAt: '2026-10-02T04:00:00Z', serviceName: 'Пломба', patientName: 'Жылдыз Асанова', self: true, canRate: false }] }] } satisfies Schemas['MySmileView'])))
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('navigation', { name: 'Разделы' })).getByRole('link', { name: 'Семья' }))
  const child = await screen.findByRole('article', { name: 'Аружан Асанова' })
  expect(child).toHaveTextContent('Дочь · 8 лет')
  expect(within(child).getByRole('button', { name: 'Открыть приём: Аружан Асанова' })).toHaveTextContent('в 11:00')
  // Подопечного клиники записывает она: ни «Записать», ни неправды «записи нет»
  const ward = screen.getByRole('article', { name: 'Бекзат Вымышленный' })
  expect(ward).toHaveTextContent('вы — представитель, записывает клиника')
  expect(within(ward).queryByRole('button')).not.toBeInTheDocument()
  expect(ward).not.toHaveTextContent('Записи нет')
  await user.click(await within(child).findByRole('button', { name: 'История: Аружан Асанова' }))
  expect(await screen.findByRole('heading', { level: 3, name: 'Чистка' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { level: 3, name: 'Пломба' })).not.toBeInTheDocument()
})

test('«Добавить близкого» без записи: имя, согласие — и он сразу в «Семье»; без согласия не уходит', async () => {
  fakeTelegram()
  let me = mom({ relatives: [] })
  let sent: unknown = null
  bookingServer(() => me, () => childBooking)
  server.use(http.post('*/api/patient/relatives', async ({ request }) => {
    sent = await request.json()
    const added: Schemas['RelativesRelative'] = { id: 43, fullName: 'Нурия Асанова', relation: 'PARENT' }
    me = { ...me, relatives: [added] }
    return HttpResponse.json(added, { status: 201 })
  }))
  window.history.replaceState(null, '', '/?screen=family')
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: /^Добавить/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Добавить близкого' })).toBeInTheDocument()
  const submit = () => user.click(screen.getByRole('button', { name: 'Добавить' }))
  await submit()
  expect(await screen.findByText('Укажите имя родственника')).toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: 'Имя и фамилия' }), 'Нурия 55')
  await submit()
  expect(await screen.findByText('В имени не должно быть цифр')).toBeInTheDocument()
  await user.clear(screen.getByRole('textbox', { name: 'Имя и фамилия' }))
  await user.type(screen.getByRole('textbox', { name: 'Имя и фамилия' }), 'Нурия Асанова')
  await user.click(within(screen.getByRole('group', { name: 'Кем приходится вам' })).getByRole('button', { name: 'Мама' }))
  await submit()
  expect(sent).toBeNull()
  await user.click(screen.getByRole('checkbox', { name: /Я законный представитель: Нурия Асанова/ }))
  await submit()
  expect(await screen.findByRole('article', { name: 'Нурия Асанова' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Нурия')
  expect(sent).toEqual({ consent: true, relative: { fullName: 'Нурия Асанова', relation: 'PARENT', role: 'MOTHER' } })
  window.history.replaceState(null, '', '/')
})

test('Кто это в семье: свой ответ пациента точнее, без него — место в семье от клиники', () => {
  expect(relationKey({ relation: 'SPOUSE', role: 'WIFE' })).toBe('roleWIFE')
  expect(relationKey({ relation: 'SPOUSE', role: 'MOTHER' })).toBe('relSPOUSE')
  expect(relationKey({ role: 'MOTHER' })).toBe('famMOTHER')
  expect(relationKey({ role: 'OTHER' })).toBeNull()
  expect(relationKey({})).toBeNull()
})
