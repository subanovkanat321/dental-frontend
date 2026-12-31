import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { pickSlot } from '../test/wizard'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import type { ClinicPage, DirectoryClinic, SiteProblem, WebBooked, WebBookingInfo } from './web'

/** Пациенты и клиника — вымышленные. */
const PAGE: ClinicPage = {
  name: 'Улыбка', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
  doctors: [{ fullName: 'Айгерим Садыкова' }, { fullName: 'Бакыт Маматов' }], services: [], bookingUrl: '/c/abc123#book', settingUp: false
}

const INFO: WebBookingInfo = {
  clinicName: 'Улыбка', legalName: 'ИП Садыкова', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', about: 'терапевт' }, { id: 2, fullName: 'Бакыт Маматов' }],
  services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60 }],
  doctorServices: [{ doctorId: 2, serviceTypeIds: [5] }],
  sources: [{ id: 11, emoji: '📱', title: 'Instagram', titleKy: 'Instagram' }],
  telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
}

/** На любой день: 10:00 свободно, 10:30 занято (Бишкек — UTC+6). */
function slotsOf(url: string): Schemas['BookingViewsSlots'] {
  const date = new URL(url).searchParams.get('date')!
  return { workingDay: true, starts: [`${date}T04:00:00Z`], taken: [`${date}T04:30:00Z`], breaks: [] }
}

/** Какие запросы сетки ушли (с врачом или «любой свободный») */
let slotQueries: string[] = []

function backend(post: (body: Record<string, unknown>, url: string) => Response | Promise<Response>, info: WebBookingInfo = INFO) {
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(PAGE)),
    http.get('*/web/booking', () => HttpResponse.json(info)),
    http.get('*/web/booking/slots', ({ request }) => {
      slotQueries.push(new URL(request.url).search)
      return HttpResponse.json(slotsOf(request.url))
    }),
    http.get('*/web/booking/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.post('*/web/booking', async ({ request }) => post(await request.json() as Record<string, unknown>, request.url)),
  )
}

/**
 * Форма записи на весь экран (/c/<код>#book — ссылки «Свободно сегодня», «Записаться к врачу», каталог): услуга → врач →
 * дата → время → имя, телефон (маска +996). Та же форма в первом экране страницы — clinicRich.test.tsx.
 */
async function fillForm(user: ReturnType<typeof userEvent.setup>, doctor: RegExp = /Бакыт Маматов/, onFirstStep?: () => void) {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#book`)
  render(<ClinicSite />)
  await screen.findByRole('button', { name: /^.?Консультация \/ осмотр/ })
  onFirstStep?.()
  // Первый шаг — «Что вас беспокоит?»: чип «Консультация / осмотр» сам выбирает «Осмотр и консультация»
  await user.click(await screen.findByRole('button', { name: /^.?Консультация \/ осмотр/ }))
  await user.click(await screen.findByRole('button', { name: doctor }))
  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  await user.type(screen.getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Телефон' }), '700112233')
  // Маска: цифры группами, как пишут номер
  expect(screen.getByRole('textbox', { name: 'Телефон' })).toHaveValue('700 112 233')
}

afterEach(() => {
  slotQueries = []
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('запись на сайте: врач, услуга, время, данные — заявка уходит, экран «Заявка отправлена» и подсказка про Telegram', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  let sent: Record<string, unknown> = {}
  let query = ''
  backend((body, url) => {
    sent = body
    query = new URL(url).search
    return HttpResponse.json({
      startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Бакыт Маматов', serviceName: 'Осмотр и консультация',
      clinicName: 'Улыбка', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
    } satisfies WebBooked, { status: 201 })
  })
  const user = userEvent.setup()
  await fillForm(user)
  // Плашка-итог над «Записаться»: что выбрано и как подтвердят (на сайте — звонком)
  expect(screen.getByRole('note')).toHaveTextContent(/^Консультация \/ осмотр · .+, 10:00 · Бакыт М\. — клиника подтвердит звонком$/)
  // Необязательное свёрнуто — раскрыть «Откуда вы о нас узнали?»
  await user.click(screen.getByRole('button', { name: '＋ Откуда вы о нас узнали?' }))
  await user.click(screen.getByRole('button', { name: /Instagram/ }))
  // Без согласия — не отправляем
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(screen.getByText('Нужно согласие на обработку данных')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  const done = await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(query).toBe('?code=abc123')
  expect(sent).toMatchObject({ doctorId: 2, serviceTypeId: 5, fullName: 'Айгуль Тестова', phone: '+996700112233', consent: true, sourceId: 11, website: '' })
  expect(String(sent.startAt)).toMatch(/T04:00:00\.000Z$/)
  expect(within(done).getByText(/Клиника позвонит вам/)).toBeInTheDocument()
  expect(within(done).getByText('Бакыт Маматов')).toBeInTheDocument()
  expect(within(done).getByText(/в 10:00/)).toBeInTheDocument()
  expect(within(done).getByRole('link', { name: /Позвонить \+996 555 000 111/ })).toHaveAttribute('href', 'tel:+996555000111')
  // Талон — сразу на экране, без имени и телефона пациента (2026-12-24: на сайте его не было)
  const ticket = within(done).getByRole('group', { name: 'Талон на приём' })
  expect(ticket).toHaveTextContent('Улыбка')
  expect(ticket).toHaveTextContent('клиника позвонит, чтобы подтвердить')
  expect(ticket).not.toHaveTextContent('Айгуль')
  expect(within(done).getByRole('button', { name: /Скачать талон/ })).toBeInTheDocument()
  // Записался без Telegram — «Подключите Telegram»: что даст бот и кнопка в бота этой клиники
  const perks = within(done).getByRole('complementary', { name: 'Подключите Telegram — так удобнее' })
  expect(perks).toHaveTextContent('накануне вечером и за 2 часа')
  expect(perks).toHaveTextContent('Перенос и отмена в один тап')
  expect(within(perks).getByRole('link', { name: 'Подключить Telegram' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
})

test('ошибки сервера: 422 — под полями, 409 «номер уже записан» — с телефоном клиники, 409 «время заняли» — выбрать заново', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  const answers: [number, SiteProblem][] = [
    [422, { errors: [{ field: 'phone', message: 'Номер в формате 0555 123 456' }, { field: 'consent', message: 'Нужно согласие' }] }],
    [409, { code: 'phone-booked', detail: 'На этот номер уже есть запись' }],
    [409, { code: 'time-taken', detail: 'Время занято' }],
  ]
  backend(() => {
    const [status, problem] = answers.shift()!
    return HttpResponse.json(problem, { status })
  })
  const user = userEvent.setup()
  await fillForm(user)
  await user.click(screen.getByRole('checkbox'))

  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByText('Номер в формате 0555 123 456')).toBeInTheDocument()
  expect(screen.getByText('Нужно согласие')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByText(/На этот номер уже есть запись в клинике.*позвоните: \+996555000111/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByText('Это время уже заняли — выберите другое')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'false')
})

test('форма закрывается — снова страница клиники; клиника настраивается — записи нет, только «позвоните»', async () => {
  window.history.replaceState(null, '', '/c/abc123#book')
  backend(() => HttpResponse.json({}), { ...INFO, available: false, unavailable: 'setting-up', doctors: [], services: [] })
  const user = userEvent.setup()
  render(<ClinicSite />)
  expect(await screen.findByText(/Клиника ещё настраивается.*Позвоните в клинику: \+996555000111/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Записаться' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '‹ К странице клиники' }))
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ })).toBeInTheDocument()
  expect(window.location.hash).toBe('')
})

test('каталог: рядом с «Записаться в Telegram» — «Без Telegram — записаться на сайте»', async () => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json([
    { name: 'Улыбка', pageUrl: '/c/abc123', telegramUrl: 'https://t.me/tish_bot?start=c_abc123', bookingUrl: '/c/abc123#book', doctors: [] },
    { name: 'Дент', pageUrl: '/c/dent', doctors: [] },
  ] satisfies DirectoryClinic[])))
  render(<Directory />)
  expect(await screen.findByRole('link', { name: /Без Telegram — записаться на сайте/ })).toHaveAttribute('href', '/c/abc123?from=tish#book')
  expect(screen.getAllByRole('link', { name: /записаться на сайте/ })).toHaveLength(1)
})

test('WhatsApp клиники: в форме «Удобнее в WhatsApp?», после заявки — «Отправить клинике в WhatsApp» с готовым текстом без имени и телефона', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  backend((body) => HttpResponse.json({
    startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Бакыт Маматов', serviceName: 'Осмотр и консультация',
    clinicName: 'Улыбка', phones: ['996555000111'], whatsapp: '996700000222',
  } satisfies WebBooked, { status: 201 }), { ...INFO, whatsapp: '996700000222' })
  const user = userEvent.setup()
  await fillForm(user, /Бакыт Маматов/, () => {
    expect(screen.getByRole('link', { name: 'Написать клинике' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/996700000222\?text=/)
  })
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  const done = await screen.findByRole('region', { name: 'Заявка отправлена' })
  const wa = within(done).getByRole('link', { name: /Отправить клинике в WhatsApp/ })
  const href = wa.getAttribute('href')!
  expect(href).toMatch(/^https:\/\/wa\.me\/996700000222\?text=/)
  const text = decodeURIComponent(href.split('text=')[1]!)
  expect(text).toMatch(/Записался\(-ась\) на приём: [а-я].*в 10:00, врач Бакыт Маматов, Осмотр и консультация/)
  expect(text).not.toMatch(/Айгуль|700/)
})

test('«Любой свободный врач» на сайте: сетка и заявка без врача, на экране — врач, которого назначила клиника', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  let sent: Record<string, unknown> = {}
  backend((body) => {
    sent = body
    return HttpResponse.json({
      startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Айгерим Садыкова', serviceName: 'Осмотр и консультация',
      clinicName: 'Улыбка', phones: ['996555000111'],
    } satisfies WebBooked, { status: 201 })
  })
  const user = userEvent.setup()
  await fillForm(user, /Любой свободный врач/)
  expect(slotQueries.every((q) => !q.includes('doctorId'))).toBe(true)
  expect(screen.getByRole('region', { name: 'Ваша запись' })).toHaveTextContent('Любой свободный')
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  const done = await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).not.toHaveProperty('doctorId')
  expect(sent).toMatchObject({ serviceTypeId: 5, phone: '+996700112233' })
  expect(within(done).getByText('Айгерим Садыкова')).toBeInTheDocument()
})

test('ссылка с меткой канала (?from=instagram): метка не теряется при переходе к форме и уходит с заявкой; ссылка в бота — с меткой', async () => {
  window.history.replaceState(null, '', '/c/abc123?from=instagram')
  let sent: Record<string, unknown> = {}
  backend((body) => {
    sent = body
    return HttpResponse.json({
      startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Бакыт Маматов', serviceName: 'Осмотр и консультация',
    } satisfies WebBooked, { status: 201 })
  })
  const user = userEvent.setup()
  await fillForm(user)
  expect(window.location.search).toBe('?from=instagram')
  expect(screen.getByRole('link', { name: /Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123_instagram')
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))

  await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).toMatchObject({ from: 'instagram', fullName: 'Айгуль Тестова' })
  // Имени и телефона в адресе нет — только метка канала
  expect(window.location.href).not.toMatch(/Айгуль|700112233/)
})

test('«Нет удобного времени? Подберите мне» на сайте: заявка в лист ожидания, «Заявка отправлена — это не запись»', async () => {
  backend(() => HttpResponse.json({}, { status: 500 }))
  let sent: Record<string, unknown> | null = null
  server.use(http.post('*/web/booking/time-request', async ({ request }) => {
    sent = await request.json() as Record<string, unknown>
    return HttpResponse.json({ serviceName: 'Осмотр и консультация', doctorName: 'Бакыт Маматов', part: 'MORNING', clinicName: 'Улыбка',
      phones: ['996555000111'] } satisfies Schemas['WebBookingServiceTimeRequested'], { status: 201 })
  }))
  const user = userEvent.setup()
  render(<ClinicSite />)
  await user.click(await screen.findByRole('button', { name: /Записаться на сайте — без Telegram/ }))
  await user.click(await screen.findByRole('button', { name: /^.?Консультация \/ осмотр/ }))
  await user.click(await screen.findByRole('button', { name: /Бакыт Маматов/ }))
  await user.click(await screen.findByRole('button', { name: /Нет удобного времени\? Подберите мне/ }))
  expect(await screen.findByRole('heading', { name: 'Подберём время' })).toBeInTheDocument()
  // День не выбирал — «Любой день»; часть дня — утром
  expect(screen.getByRole('button', { name: 'Любой день' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'утром (8–12)' }))
  await user.type(screen.getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Телефон' }), '700112233')
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  expect(await screen.findByText('Нужно согласие на обработку данных')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  const done = await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(within(done).getByText('Клиника подберёт время и подтвердит по телефону или в WhatsApp.')).toBeInTheDocument()
  expect(within(done).getByText('Любой день, утром (8–12)')).toBeInTheDocument()
  expect(sent).toEqual({ serviceTypeId: 5, doctorId: 2, part: 'MORNING', fullName: 'Айгуль Тестова', phone: '+996700112233', comment: '', consent: true,
    website: '' })
}, 60000)

test('«Подберите мне время» — самостоятельный компонент: страница клиники может показать его без мастера (услуга — здесь)', async () => {
  backend(() => HttpResponse.json({}))
  const { WebTimeRequest } = await import('./TimeRequest')
  let sent: Record<string, unknown> | null = null
  server.use(http.post('*/web/booking/time-request', async ({ request }) => {
    sent = await request.json() as Record<string, unknown>
    return HttpResponse.json({ serviceName: 'Чистка', part: 'ANY', phones: ['996555000111'] } satisfies Schemas['WebBookingServiceTimeRequested'], { status: 201 })
  }))
  const user = userEvent.setup()
  render(<WebTimeRequest code="abc123" lang="ky" />)
  await user.click(await screen.findByRole('button', { name: 'Өтүнмө жөнөтүү' }))
  expect(screen.getByText('Кызматты тандаңыз', { selector: '.error' })).toBeInTheDocument()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Кызмат' }), 'Чистка')
  await user.type(screen.getByRole('textbox', { name: 'Бейтаптын аты' }), 'Айгуль')
  await user.type(screen.getByRole('textbox', { name: /Телефон/ }), '700112233')
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Өтүнмө жөнөтүү' }))
  expect(await screen.findByRole('region', { name: 'Өтүнмө жөнөтүлдү' })).toBeInTheDocument()
  expect(sent).toMatchObject({ serviceTypeId: 6, part: 'ANY' })
}, 60000)

test('«Подберите мне время» за ребёнка на сайте: галочка «Записываю ребёнка», имя и возраст уходят с заявкой', async () => {
  backend(() => HttpResponse.json({}), { ...INFO, audience: 'MIXED' })
  const { WebTimeRequest } = await import('./TimeRequest')
  let sent: Record<string, unknown> | null = null
  server.use(http.post('*/web/booking/time-request', async ({ request }) => {
    sent = await request.json() as Record<string, unknown>
    return HttpResponse.json({ serviceName: 'Чистка', part: 'ANY', phones: [] } satisfies Schemas['WebBookingServiceTimeRequested'], { status: 201 })
  }))
  const user = userEvent.setup()
  render(<WebTimeRequest code="abc123" lang="ru" serviceId={6} />)
  await user.click(await screen.findByRole('checkbox', { name: 'Записываю ребёнка' }))
  await user.type(screen.getByRole('textbox', { name: 'Ваше имя (родителя)' }), 'Гульнара Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Ваш телефон' }), '700112233')
  await user.click(screen.getByRole('checkbox', { name: /Согласен/ }))
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  expect(screen.getByText('Укажите имя ребёнка')).toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: 'Имя ребёнка' }), 'Айсулуу 6')
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  expect(screen.getByText('В имени не должно быть цифр')).toBeInTheDocument()
  await user.clear(screen.getByRole('textbox', { name: 'Имя ребёнка' }))
  await user.type(screen.getByRole('textbox', { name: 'Имя ребёнка' }), 'Айсулуу')
  await user.type(screen.getByRole('textbox', { name: 'Возраст, лет' }), '6')
  await user.click(screen.getByRole('button', { name: 'Отправить заявку' }))
  expect(await screen.findByRole('region', { name: 'Заявка отправлена' })).toBeInTheDocument()
  expect(sent).toMatchObject({ serviceTypeId: 6, fullName: 'Гульнара Тестова', childName: 'Айсулуу', childAge: 6 })
}, 60000)

test('детская клиника: «Первый осмотр», имя и возраст ребёнка, имя и телефон родителя — уходят в заявке', async () => {
  window.history.replaceState(null, '', '/c/kids01#book')
  let sent: Record<string, unknown> = {}
  const info: WebBookingInfo = {
    ...INFO, clinicName: 'Тиш-Бала Тест', audience: 'KIDS',
    services: [{ id: 5, name: 'Осмотр ребёнка', durationMinutes: 30, priceSom: 400 }, { id: 6, name: 'Адаптационный визит', durationMinutes: 30, priceSom: 500 },
      { id: 7, name: 'Покрытие фторлаком', durationMinutes: 15 }],
    doctorServices: [],
  }
  backend((body) => {
    sent = body
    return HttpResponse.json({ startAt: body.startAt as string, endAt: body.startAt as string, doctorName: 'Бакыт Маматов', serviceName: 'Адаптационный визит',
      clinicName: 'Тиш-Бала Тест' } satisfies WebBooked, { status: 201 })
  }, info)
  const user = userEvent.setup()
  render(<ClinicSite />)
  expect(await screen.findByRole('button', { name: /Профилактика \(фтор, герметизация\)/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Ребёнку/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: /Первый осмотр/ }))
  await user.click(await screen.findByRole('button', { name: /Бакыт Маматов/ }))
  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  const kid = screen.getByRole('group', { name: 'Кого записываем' })
  expect(screen.queryByRole('checkbox', { name: 'Записываю ребёнка' })).toBeNull()
  await user.type(within(kid).getByRole('textbox', { name: 'Имя ребёнка' }), 'Айсулуу')
  await user.type(screen.getByRole('textbox', { name: 'Ваше имя (родителя)' }), 'Гульнара Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Ваш телефон' }), '700112233')
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  expect(screen.getByText('Укажите возраст ребёнка или дату рождения')).toBeInTheDocument()
  await user.type(within(kid).getByRole('textbox', { name: 'Возраст, лет' }), '6')
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).toMatchObject({ serviceTypeId: 6, fullName: 'Гульнара Тестова', childName: 'Айсулуу', childAge: 6, phone: '+996700112233' })
  expect(sent).not.toHaveProperty('childBirthDate')
})

test('смешанная клиника: «Записываю ребёнка» по галочке; взрослая — галочки нет', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  backend(() => HttpResponse.json({}, { status: 500 }), { ...INFO, audience: 'MIXED' })
  const user = userEvent.setup()
  const app = render(<ClinicSite />)
  await user.click(await screen.findByRole('button', { name: /^.?Консультация \/ осмотр/ }))
  await user.click(await screen.findByRole('button', { name: /Бакыт Маматов/ }))
  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  expect(screen.queryByRole('textbox', { name: 'Имя ребёнка' })).toBeNull()
  await user.click(screen.getByRole('checkbox', { name: 'Записываю ребёнка' }))
  expect(screen.getByRole('textbox', { name: 'Имя ребёнка' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Ваше имя (родителя)' })).toBeInTheDocument()
  app.unmount()
})
