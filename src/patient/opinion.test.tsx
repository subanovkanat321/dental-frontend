import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/**
 * «Спросить клиники города» в Mini App (п. 8): запрос только с согласием, фото — с собой в multipart, предложения
 * дешёвые первыми, «Записаться» — выбор клиники на сервере и запись к врачу из предложения; кыргызский. Всё вымышленное.
 */
type Me = Schemas['BookingViewsMe']
type View = Schemas['OpinionsPatientView']

vi.mock('../medical/thumb', () => ({ resizePhoto: (b: Blob) => Promise.resolve(b) }))

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

const TOMORROW = addDays(todayIn(), 1)
const AT = `${TOMORROW}T04:00:00Z`

const me = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Бакыт Маматов', active: true, telegramLinked: false }, { id: 2, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Консультация', durationMinutes: 30, priceSom: 500, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', code: 'test01', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

const OPEN: View = {
  cities: ['Бишкек', 'Ош'], maxOpen: 2,
  requests: [{ id: 7, kind: 'IMPLANT', details: 'Нет шестого зуба сверху', city: 'Бишкек', status: 'OPEN', createdAt: '2026-11-30T05:00:00Z',
    expiresAt: '2026-12-14T05:00:00Z', photoIds: [],
    offers: [
      { id: 21, clinicId: 4, clinicName: 'Ак-Тиш', priceFromSom: 38000, duration: '4 месяца', createdAt: '2026-11-30T06:00:00Z', chosen: false },
      { id: 22, clinicId: 1, clinicName: 'Стоматология «Тест»', address: 'Бишкек, ул. Тестовая 1', priceFromSom: 45000, priceToSom: 60000,
        duration: '2 визита, 3 месяца', comment: 'Имплант и коронка под ключ', doctorId: 2, doctorName: 'Айгерим Садыкова',
        createdAt: '2026-11-30T07:00:00Z', chosen: false },
      { id: 23, clinicId: 5, clinicName: 'Дент-Проба', comment: 'Сначала снимок, зуб можно сохранить', createdAt: '2026-11-30T08:00:00Z', chosen: false },
    ] }],
}

function backend(view: View) {
  const sent: FormData[] = []
  const chosen: number[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me())),
    http.get('*/api/patient/clinics', () => HttpResponse.json([])),
    http.get('*/web/clinics', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
    http.get('*/api/patient/opinions', () => HttpResponse.json(view)),
    http.post('*/api/patient/opinions', async ({ request }) => {
      sent.push(await request.formData())
      return HttpResponse.json(view.requests![0]!)
    }),
    http.post('*/api/patient/opinions/offers/:id/choose', ({ params }) => {
      chosen.push(Number(params.id))
      return HttpResponse.json({ clinicId: 1, doctorId: 2 } satisfies Schemas['OpinionsChosen'])
    }),
    http.get('*/api/patient/free-days', () => HttpResponse.json([TOMORROW])),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [AT], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])),
  )
  return { sent, chosen }
}

test('из «Найти врача»: новый запрос — без согласия не уходит; с согласием — тип, город, текст и фото', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=find')
  const { sent } = backend({ cities: ['Бишкек', 'Ош'], maxOpen: 2, requests: [] })
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: /Спросить клиники города/ }))
  const form = await screen.findByRole('form', { name: 'Новый запрос' })
  await user.click(within(form).getByRole('button', { name: 'Брекеты' }))
  await user.click(within(form).getByRole('button', { name: 'Ош' }))
  await user.type(within(form).getByRole('textbox', { name: 'Подробнее' }), 'Кривые зубы снизу')
  const photo = new File(['x'], 'plan.jpg', { type: 'image/jpeg' })
  await user.upload(form.querySelector('input[type=file]') as HTMLInputElement, photo)
  expect(within(form).getByRole('button', { name: 'Убрать фото 1' })).toBeInTheDocument()

  await user.click(within(form).getByRole('button', { name: 'Отправить запрос' }))
  expect(within(form).getByRole('alert')).toHaveTextContent('Без согласия запрос не отправить')
  expect(sent).toHaveLength(0)

  await user.click(within(form).getByRole('checkbox', { name: /Показать мой запрос клиникам Tish в моём городе/ }))
  await user.click(within(form).getByRole('button', { name: 'Отправить запрос' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]!.get('kind')).toBe('BRACES')
  expect(sent[0]!.get('city')).toBe('Ош')
  expect(sent[0]!.get('consent')).toBe('true')
  expect(sent[0]!.get('details')).toBe('Кривые зубы снизу')
  expect(sent[0]!.getAll('photos')).toHaveLength(1)
  expect(await screen.findByText('Запрос отправлен — ответы придут сообщением в бот')).toBeInTheDocument()
  // Медданные — не в localStorage
  expect(JSON.stringify({ ...localStorage })).not.toContain('Кривые')
})

test('предложения: дешёвое первым, «Записаться» — клиника выбрана и запись к врачу из предложения', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=opinion')
  const { chosen } = backend(OPEN)
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Спросить клиники города' })).toBeInTheDocument()
  const list = (await screen.findByText('Ответы клиник')).nextElementSibling as HTMLElement
  const items = within(list).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('Ак-Тиш')
  expect(items[0]).toHaveTextContent(/от 38\s000 сом/)
  expect(items[1]).toHaveTextContent(/45\s000 – 60\s000 сом/)
  expect(items[1]).toHaveTextContent('Врач: Айгерим Садыкова')
  // Ответили словами, без цены: спрашивают не только цену
  expect(items[2]).toHaveTextContent('Дент-Проба')
  expect(items[2]).toHaveTextContent('Сначала снимок, зуб можно сохранить')
  expect(items[2]).not.toHaveTextContent('сом')
  expect(screen.queryByText('Ждём ответов от клиник — пришлём сообщение в бот.')).not.toBeInTheDocument()
  // Под предложениями — чек-лист вопросов к клинике для импланта (свёрнут)
  await user.click(screen.getByText('✅ Что уточнить, когда сравниваете цены'))
  expect(screen.getByText('Входят ли в цену абатмент (формирователь) и коронка — или это только сам имплант')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Записаться: Стоматология «Тест»' }))
  await waitForSlow(() => expect(chosen).toEqual([22]))
  // Мастер записи — к Айгерим Садыковой
  expect(await screen.findByText(/Айгерим Садыкова/)).toBeInTheDocument()
})

test('кыргызча: экран и согласие на кыргызском', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=opinion')
  backend({ ...OPEN, requests: [] })
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me({ lang: 'ky' }))))
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Шаардагы клиникалардан суроо' })).toBeInTheDocument()
  expect(await screen.findByRole('checkbox', { name: /Суроомду өз шаарымдагы Tish клиникаларына көрсөтүү/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Тиш жулдуруу' })).toBeInTheDocument()
})
