import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { pickService, pickSlot, stepText } from '../test/wizard'
import { dayLong } from './i18n'
import { waitForSlow } from '../test/wait'

/**
 * Пошаговая запись в Telegram: шаги и «Назад», «Любой свободный врач», «Изменить» в итоге,
 * «время заняли» (409), поиск услуг. Клиника, врачи и пациенты — вымышленные.
 */
type Me = Schemas['BookingViewsMe']
type Book = Schemas['PatientBookingControllerBook']

function fakeTelegram(extra: Record<string, unknown> = {}) {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {}, ...extra } }
}

afterEach(() => {
  delete window.Telegram
})

const tomorrow = addDays(todayIn(), 1)
const later = addDays(todayIn(), 4)

const me = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль', phone: '996700111222',
  doctors: [
    { id: 1, fullName: 'Айгерим Садыкова', about: 'Терапевт\nЛечит без боли, 8 лет практики', photoUrl: '/doctors/1/photo?v=1', active: true, telegramLinked: false },
    { id: 2, fullName: 'Дастан Т.', about: 'Хирург', active: true, telegramLinked: false },
  ],
  services: [
    { id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, group: 'THERAPY', active: true },
    { id: 6, name: 'Удаление зуба', durationMinutes: 45, priceSom: 1500, group: 'SURGERY', active: true },
  ],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

/** Свободно завтра и через 4 дня: утро, день, вечер; запоминает запросы сетки и запись. */
function backend(patient: Me, book: (body: Book) => Response) {
  const asked: { free: string[]; slots: string[] } = { free: [], slots: [] }
  let current = patient
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(current)),
    http.get('*/api/patient/free-days', ({ request }) => {
      asked.free.push(new URL(request.url).search)
      return HttpResponse.json([tomorrow, later])
    }),
    http.get('*/api/patient/slots', ({ request }) => {
      const url = new URL(request.url)
      asked.slots.push(url.search)
      const date = url.searchParams.get('date')!
      return HttpResponse.json({ workingDay: true, starts: [slotInstant(date, 600), slotInstant(date, 780), slotInstant(date, 1080)], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])
    }),
    http.post('*/api/patient/booking', async ({ request }) => {
      const response = book(await request.json() as Book)
      if (response.status === 201) {
        const booking = await response.clone().json() as Schemas['BookingViewsBooking']
        current = { ...current, booking, bookings: [booking] }
      }
      return response
    }),
  )
  return asked
}

test('шаги и «Назад»: причина → услуга → врач → дата → время → контакты; «Назад» Telegram — на шаг назад', async () => {
  const back = { show: vi.fn(), hide: vi.fn(), onClick: vi.fn(), offClick: vi.fn() }
  fakeTelegram({ BackButton: back })
  backend(me(), () => HttpResponse.json({}))
  const user = userEvent.setup()
  renderApp()
  // Первый шаг — «Что вас беспокоит?» (чипы «Лечение», «Удаление»); «Другое — все услуги» — к прайсу
  expect(await screen.findByRole('heading', { name: 'Что вас беспокоит?' })).toBeInTheDocument()
  expect(stepText()).toBe('Шаг 1 из 5')
  await user.click(screen.getByRole('button', { name: 'Другое — все услуги' }))
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  expect(stepText()).toBe('Шаг 2 из 6')
  // Услуг мало — одним списком, без разделов: название, длительность, цена «от»
  expect(screen.queryByRole('button', { name: /^Терапия/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: /Лечение кариеса.*60 мин.*от 2\s500 сом/ }))
  expect(await screen.findByRole('heading', { name: 'Выберите врача' })).toBeInTheDocument()
  expect(stepText()).toBe('Шаг 3 из 6')
  // Карточка врача: фото, специальность (первая строка «о себе») и подробнее
  const aigerim = screen.getByRole('button', { name: /Айгерим Садыкова/ })
  expect(within(aigerim).getByText('Терапевт')).toHaveClass('wiz-specialty')
  expect(within(aigerim).getByText(/8 лет практики/)).toBeInTheDocument()
  expect(aigerim.querySelector('img')).toHaveAttribute('src', '/doctors/1/photo?v=1')
  // Без фото — рисунок врача, как на сайте клиники, а не инициалы
  const dastan = screen.getByRole('button', { name: /Дастан Т\./ })
  expect(dastan.querySelector('svg.doctor-art')).toBeInTheDocument()
  expect(within(dastan).queryByText('ДТ')).not.toBeInTheDocument()
  expect(back.show).toHaveBeenCalled()

  await user.click(aigerim)
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  // «Назад» Telegram — снова врач, услуга сохранилась
  const handler = back.onClick.mock.calls.at(-1)![0] as () => void
  handler()
  expect(await screen.findByRole('heading', { name: 'Выберите врача' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Айгерим Садыкова/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: '‹ Назад' }))
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Лечение кариеса/ })).toHaveAttribute('aria-pressed', 'true')
})

test('один врач — шага врача нет; время — «Утро / День / Вечер»', async () => {
  fakeTelegram()
  backend(me({ doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }] }), () => HttpResponse.json({}))
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  // Причина («Другое») → услуга → дата → время → контакты
  expect(stepText()).toBe('Шаг 3 из 5')
  expect(screen.queryByRole('button', { name: /Любой свободный врач/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: dayLong('ru', tomorrow) }))
  const grid = await screen.findByRole('group', { name: 'Свободное время' })
  expect(within(grid).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Утро', 'День', 'Вечер'])
  expect(within(grid).getByRole('button', { name: '18:00' })).toBeInTheDocument()
})

test('«Любой свободный врач»: сетка и запись без врача, врача назначает сервер', async () => {
  fakeTelegram()
  let booked: Book | null = null
  const asked = backend(me(), (body) => {
    booked = body
    return HttpResponse.json({ id: 9, startAt: body.startAt, status: 'REQUESTED', doctorId: 2, doctorName: 'Дастан Т.', serviceName: 'Удаление зуба', patientId: 0, self: true, waiting: false } satisfies Schemas['BookingViewsBooking'], { status: 201 })
  })
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  await user.click(await screen.findByRole('button', { name: /Любой свободный врач/ }))
  await pickSlot(user, tomorrow, '13:00')
  expect(asked.free).toEqual(['?serviceTypeId=6'])
  expect(asked.slots.every((q) => !q.includes('doctorId'))).toBe(true)
  expect(screen.getByRole('region', { name: 'Ваша запись' })).toHaveTextContent('Любой свободный')
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  // Сразу после записи — «Талон на приём» (2026-12-21); «К моей записи» ведёт к карточке записи
  expect(await screen.findByRole('group', { name: /^Талон на приём №/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'К моей записи' }))
  expect(await screen.findByRole('heading', { name: 'Ваша запись' })).toBeInTheDocument()
  expect(booked).not.toHaveProperty('doctorId')
  expect(booked).toMatchObject({ serviceTypeId: 6, startAt: slotInstant(tomorrow, 780) })
  // На экране записи — врач, которого назначил сервер
  expect(screen.getByText('Дастан Т.')).toBeInTheDocument()
})

test('«Изменить» в итоге: другая дата — остальное сохраняется, время выбирается заново; другой врач — сбрасывает только время', async () => {
  fakeTelegram()
  let booked: Book | null = null
  backend(me(), (body) => {
    booked = body
    return HttpResponse.json({ id: 9, startAt: body.startAt, status: 'REQUESTED', doctorId: body.doctorId ?? 0, patientId: 0, self: true, waiting: false } satisfies Schemas['BookingViewsBooking'], { status: 201 })
  })
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Терапия', /Лечение кариеса/)
  await user.click(await screen.findByRole('button', { name: /Айгерим Садыкова/ }))
  await pickSlot(user, tomorrow, '10:00')
  const summary = () => screen.getByRole('region', { name: 'Ваша запись' })
  expect(summary()).toHaveTextContent('10:00')

  await user.click(within(summary()).getByRole('button', { name: 'Изменить: дата' }))
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: dayLong('ru', tomorrow) })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: dayLong('ru', later) }))
  // Дата другая — к шагу «Время»; услуга и врач на месте, прежнего времени нет
  expect(await screen.findByRole('heading', { name: 'Выберите время' })).toBeInTheDocument()
  expect(summary()).toHaveTextContent('Лечение кариеса')
  expect(summary()).toHaveTextContent('Айгерим Садыкова')
  expect(within(summary()).queryByText('10:00')).toBeNull()
  await user.click(await screen.findByRole('button', { name: '18:00' }))

  await user.click(within(summary()).getByRole('button', { name: 'Изменить: врач' }))
  await user.click(await screen.findByRole('button', { name: /Дастан Т\./ }))
  // Врач другой — дата осталась, время заново
  expect(await screen.findByRole('heading', { name: 'Выберите время' })).toBeInTheDocument()
  expect(summary()).toHaveTextContent(dayLong('ru', later))
  await user.click(await screen.findByRole('button', { name: '13:00' }))
  // Тот же выбор — сразу к контактам
  await user.click(within(summary()).getByRole('button', { name: 'Изменить: услуга' }))
  await pickService(user, 'Терапия', /Лечение кариеса/)
  expect(await screen.findByRole('heading', { name: 'Проверьте и подтвердите' })).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await waitForSlow(() => expect(booked).toMatchObject({ doctorId: 2, serviceTypeId: 5, startAt: slotInstant(later, 780) }))
})

test('время заняли (409) — понятное сообщение, шаг «Время» и свежая сетка; согласие не теряется', async () => {
  fakeTelegram()
  const tries: Book[] = []
  const asked = backend(me({ doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }], services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, active: true }] }), (body) => {
    tries.push(body)
    return tries.length === 1
      ? HttpResponse.json({ status: 409, code: 'time-taken', detail: 'Время занято' }, { status: 409 })
      : HttpResponse.json({ id: 9, startAt: body.startAt, status: 'REQUESTED', doctorId: 1, patientId: 0, self: true, waiting: false } satisfies Schemas['BookingViewsBooking'], { status: 201 })
  })
  const user = userEvent.setup()
  renderApp()
  await pickSlot(user, tomorrow, '10:00')
  await user.click(screen.getByRole('checkbox'))
  const before = asked.slots.length
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  expect(await screen.findByRole('heading', { name: 'Выберите время' })).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Это время уже заняли — выберите другое')
  await waitForSlow(() => expect(asked.slots.length).toBeGreaterThan(before))
  expect(await screen.findByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'false')
  await user.click(screen.getByRole('button', { name: '13:00' }))
  expect(screen.getByRole('checkbox')).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await waitForSlow(() => expect(tries).toHaveLength(2))
  expect(tries[1]!.startAt).toBe(slotInstant(tomorrow, 780))
})

test('услуг много — поиск; по-кыргызски', async () => {
  fakeTelegram()
  const names = ['Осмотр', 'Чистка зубов', 'Лечение кариеса', 'Пломба', 'Удаление зуба', 'Коронка', 'Брекеты', 'Отбеливание']
  backend(me({ lang: 'ky', services: names.map((name, i) => ({ id: 10 + i, name, durationMinutes: 30, active: true })) }), () => HttpResponse.json({}))
  const user = userEvent.setup()
  renderApp()
  // Шаг причины по-кыргызски, «Башка — бардык кызматтар» — весь прайс
  expect(await screen.findByRole('heading', { name: 'Эмне тынчсыздандырат?' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Тиш ооруйт/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Башка — бардык кызматтар' }))
  expect(await screen.findByRole('heading', { name: 'Кызматты тандаңыз' })).toBeInTheDocument()
  expect(stepText()).toBe('6 кадамдын 2-кадамы')
  await user.type(screen.getByRole('searchbox', { name: 'Кызматты издөө' }), 'зуб')
  expect(screen.getAllByRole('button', { pressed: false }).filter((b) => b.classList.contains('wiz-card')).map((b) => b.textContent))
    .toEqual([expect.stringContaining('Чистка зубов'), expect.stringContaining('Удаление зуба')])
  await user.type(screen.getByRole('searchbox'), 'жок')
  await user.click(screen.getByRole('button', { name: 'Бардык кызматтарды көрсөтүү' }))
  expect(screen.getByRole('button', { name: /Отбеливание/ })).toBeInTheDocument()
})

test('«Причина визита» — первый шаг: «Болит зуб» сам выбирает услугу и сужает врачей; «Другое» — весь прайс', async () => {
  fakeTelegram()
  backend(me({
    services: [
      { id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, group: 'THERAPY', active: true },
      { id: 6, name: 'Удаление зуба', durationMinutes: 45, priceSom: 1500, group: 'SURGERY', active: true },
      { id: 7, name: 'Первичный осмотр', durationMinutes: 20, priceSom: 500, group: 'EXAM', active: true },
    ],
    // Осмотр делает только Айгерим — после «Болит зуб» шага врача нет
    doctorServices: [{ doctorId: 2, serviceTypeIds: [6] }],
  }), () => HttpResponse.json({}))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Что вас беспокоит?' })).toBeInTheDocument()
  expect(stepText()).toBe('Шаг 1 из 5')
  // Под чипом — какая услуга будет выбрана; «Ребёнку» и «Чистка» нет — таких услуг нет в прайсе
  expect(screen.getByRole('button', { name: /Болит зуб.*Первичный осмотр.*от 500 сом/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Ребёнку/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /^.?Чистка/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: /Болит зуб/ }))
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  const summary = screen.getByRole('region', { name: 'Ваша запись' })
  expect(within(summary).getByText('Болит зуб')).toBeInTheDocument()
  expect(within(summary).getByText('Первичный осмотр')).toBeInTheDocument()
  expect(within(summary).getByText('Айгерим Садыкова')).toBeInTheDocument()
  // «Изменить» услугу — снова причина; «Другое — все услуги» — разделы прайса
  await user.click(within(summary).getByRole('button', { name: 'Изменить: болит зуб' }))
  expect(await screen.findByRole('heading', { name: 'Что вас беспокоит?' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Болит зуб/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Другое — все услуги' }))
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  // Три услуги — одним списком; осмотр первым, с подсказкой «Начните с осмотра»
  expect(screen.getAllByRole('button', { pressed: false }).filter((b) => b.classList.contains('service')).map((b) => b.querySelector('strong')?.textContent))
    .toEqual(['Первичный осмотр', 'Лечение кариеса', 'Удаление зуба'])
  expect(screen.getByText('Не знаете, что выбрать? Начните с осмотра')).toBeInTheDocument()
})

test('«Записаться снова» к врачу — шага причины нет: контекст не теряется', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?doctor=2')
  backend(me({
    services: [
      { id: 6, name: 'Удаление зуба', durationMinutes: 45, priceSom: 1500, group: 'SURGERY', active: true },
      { id: 7, name: 'Первичный осмотр', durationMinutes: 20, priceSom: 500, group: 'EXAM', active: true },
    ],
  }), () => HttpResponse.json({}))
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Что вас беспокоит?' })).toBeNull()
  window.history.replaceState(null, '', '/')
})

test('личная ссылка врача из бота (?doctor=2&only=1): запись только к нему — без шага «Врач» и других врачей, только его время', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?doctor=2&only=1')
  const asked = backend(me({
    services: [
      { id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, group: 'THERAPY', active: true },
      { id: 6, name: 'Удаление зуба', durationMinutes: 45, priceSom: 1500, group: 'SURGERY', active: true },
    ],
    // Дастан (2) делает только удаление
    doctorServices: [{ doctorId: 2, serviceTypeIds: [6] }],
  }), () => HttpResponse.json({}))
  renderApp()
  // Одна услуга у врача, врач один — сразу дата; врач сверху (Hero) с именем
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
  expect(screen.getByText('Дастан Т.')).toBeInTheDocument()
  expect(screen.queryByText('Айгерим Садыкова')).toBeNull()
  expect(screen.queryByText('Лечение кариеса')).toBeNull()
  expect(stepText()).toBe('Шаг 1 из 3')
  await pickSlot(user0(), tomorrow, '10:00')
  expect(asked.slots.every((q) => q.includes('doctorId=2'))).toBe(true)
  window.history.replaceState(null, '', '/')
})

const user0 = () => userEvent.setup()

test('«Нет удобного времени? Подберите мне»: заявка (не запись) с днём и частью дня, «Ждёт подбора времени» и отмена', async () => {
  fakeTelegram()
  backend(me(), () => HttpResponse.json({}))
  let sent: Schemas['PatientBookingControllerTimeRequest'] | null = null
  let request: Schemas['BookingViewsTimeRequest'] | undefined
  let cancelled = false
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me({ timeRequest: request, timeRequests: request ? [request] : [] }))),
    http.post('*/api/patient/time-request', async ({ request: r }) => {
      sent = await r.json() as Schemas['PatientBookingControllerTimeRequest']
      request = { id: 3, serviceName: 'Удаление зуба', doctorName: 'Дастан Т.', date: sent.date, part: sent.part ?? 'ANY', patientId: 1 }
      return HttpResponse.json(request, { status: 201 })
    }),
    http.delete('*/api/patient/time-request', () => {
      cancelled = true
      request = undefined
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  await user.click(await screen.findByRole('button', { name: /Дастан Т\./ }))
  await user.click(await screen.findByRole('button', { name: dayLong('ru', tomorrow) }))
  await user.click(await screen.findByRole('button', { name: /Нет удобного времени\? Подберите мне/ }))
  expect(await screen.findByRole('heading', { name: 'Подберём время' })).toBeInTheDocument()
  expect(screen.getByText(/Это не запись, а заявка/)).toBeInTheDocument()
  // День, который смотрел, — уже выбран; часть дня — «вечером»
  expect(screen.getByRole('button', { name: dayLong('ru', tomorrow) })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'вечером (16–20)' }))
  await user.click(screen.getByRole('button', { name: /^＋ Комментарий/ }))
  await user.type(screen.getByRole('textbox', { name: /Комментарий/ }), 'Болит зуб слева')
  await user.click(screen.getByRole('checkbox', { name: /Согласен/ }))
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  await waitForSlow(() => expect(sent).toEqual({ serviceTypeId: 6, doctorId: 2, date: tomorrow, part: 'EVENING', fullName: 'Айгуль', consent: true, comment: 'Болит зуб слева' }))
  // Карточка «Ждёт подбора времени» над записью; «Отменить заявку»
  const card = await screen.findByRole('region', { name: 'Ждёт подбора времени' })
  expect(within(card).getByText(/Удаление зуба · Дастан Т\./)).toBeInTheDocument()
  expect(within(card).getByText(new RegExp(`${dayLong('ru', tomorrow)}, вечером`))).toBeInTheDocument()
  expect(screen.getByText(/Заявка отправлена\. Клиника подберёт время и подтвердит в Telegram/)).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Отменить заявку' }))
  await waitForSlow(() => expect(cancelled).toBe(true))
  expect(await screen.findByText('Заявка отменена')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Ждёт подбора времени' })).toBeNull()
})

test('«Подберите мне время» за родственника: тот же выбор «Кого записываем?», карточка с его именем, отмена по patientId', async () => {
  fakeTelegram()
  const family = { hasCard: true, relatives: [{ id: 7, fullName: 'Аружан Тестова', relation: 'CHILD' as const }] }
  backend(me(family), () => HttpResponse.json({}))
  let sent: Schemas['PatientBookingControllerTimeRequest'] | null = null
  let request: Schemas['BookingViewsTimeRequest'] | undefined
  let cancelUrl = ''
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me({ ...family, timeRequests: request ? [request] : [] }))),
    http.post('*/api/patient/time-request', async ({ request: r }) => {
      sent = await r.json() as Schemas['PatientBookingControllerTimeRequest']
      request = { id: 4, serviceName: 'Удаление зуба', part: sent.part ?? 'ANY', patientId: 7, patientName: 'Аружан Тестова' }
      return HttpResponse.json(request, { status: 201 })
    }),
    http.delete('*/api/patient/time-request', ({ request: r }) => {
      cancelUrl = r.url
      request = undefined
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  await user.click(await screen.findByRole('button', { name: /Дастан Т\./ }))
  await user.click(await screen.findByRole('button', { name: dayLong('ru', tomorrow) }))
  await user.click(await screen.findByRole('button', { name: /Нет удобного времени\? Подберите мне/ }))
  const who = await screen.findByRole('group', { name: 'Кого записываем?' })
  await user.click(within(who).getByRole('button', { name: 'Аружан Тестова' }))
  await user.click(screen.getByRole('checkbox', { name: /Аружан Тестова/ }))
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  await waitForSlow(() => expect(sent).toMatchObject({ serviceTypeId: 6, patientId: 7 }))
  expect(sent!.relative).toBeUndefined()
  const card = await screen.findByRole('region', { name: 'Ждёт подбора времени' })
  expect(within(card).getByText(/Аружан Тестова/)).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Отменить заявку' }))
  await waitForSlow(() => expect(cancelUrl).toContain('patientId=7'))
})

test('«＋ Комментарий врачу» при записи: подсказка «например: болит зуб слева», до 300 символов, уходит с заявкой', async () => {
  fakeTelegram()
  let booked: Book | null = null
  backend(me({ doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }] }), (body) => {
    booked = body
    return HttpResponse.json({ id: 9, startAt: body.startAt, status: 'REQUESTED', doctorId: 1, doctorName: 'Айгерим Садыкова', serviceName: 'Удаление зуба', patientId: 0, self: true, waiting: false } satisfies Schemas['BookingViewsBooking'], { status: 201 })
  })
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  await pickSlot(user, tomorrow, '10:00')
  await user.click(await screen.findByRole('button', { name: '＋ Комментарий врачу' }))
  const box = screen.getByRole('textbox', { name: /^Комментарий врачу/ })
  expect(box).toHaveAttribute('placeholder', 'Например: болит зуб слева')
  expect(box).toHaveAttribute('maxlength', '300')
  await user.type(box, ' Болит зуб слева ')
  expect(screen.getByText('17/300')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /Согласен/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await waitForSlow(() => expect(booked).toMatchObject({ comment: 'Болит зуб слева' }))
})

test('календарь: «Завтра» под датой, короткий день врача — «9–14»; над временем — «Завтра, …»; плашка-итог перед «Записаться»', async () => {
  fakeTelegram()
  backend(me({ doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }] }), () => HttpResponse.json({}))
  server.use(http.get('*/api/patient/short-days', () => HttpResponse.json([{ date: later, from: '09:00:00', to: '14:00:00' }] satisfies Schemas['BookingServiceShortDay'][])))
  const user = userEvent.setup()
  renderApp()
  await pickService(user, 'Хирургия', /Удаление зуба/)
  const tomorrowCell = await screen.findByRole('button', { name: dayLong('ru', tomorrow) })
  expect(tomorrowCell).toHaveTextContent('Завтра')
  const short = await screen.findByRole('button', { name: `${dayLong('ru', later)}, приём 9–14` })
  expect(short).toHaveTextContent('9–14')
  await user.click(tomorrowCell)
  expect(await screen.findByText(new RegExp(`^Завтра, ${dayLong('ru', tomorrow).toLowerCase()}`))).toBeInTheDocument()
  const grid = await screen.findByRole('group', { name: 'Свободное время' })
  await user.click(within(grid).getByRole('button', { name: '13:00' }))
  const plate = await screen.findByRole('note')
  expect(plate).toHaveTextContent(/^Удаление зуба · .+, 13:00 · Айгерим С\. — подтвердим в Telegram$/)
})
