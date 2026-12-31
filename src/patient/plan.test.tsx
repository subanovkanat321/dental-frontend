import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { PlanPage } from '../site/PlanPage'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { stageCard, withSheet } from '../test/planSheet'

type Me = Schemas['BookingViewsMe']
type Plan = Schemas['PlanOffersPatientPlan']

/** Вымышленный план: два этапа, без имени пациента (как отдаёт страница по ссылке). */
const PLAN: Plan = withSheet({
  id: 5, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Садыкова', sentAt: '2026-11-03T05:00:00Z', validUntil: '2026-12-03',
  duration: '2 месяца', totalSom: 25500, phones: ['996555000111'],
  stages: [
    { stage: 1, totalSom: 10500, items: [{ tooth: 36, title: 'Лечение каналов', priceSom: 8000 }, { title: 'Профчистка', priceSom: 2500 }] },
    { stage: 2, totalSom: 15000, items: [{ tooth: 36, title: 'Коронка', priceSom: 15000 }] },
  ],
})

const TOKEN = 'A'.repeat(43)

const patient = (extra: Partial<Me> = {}): Me => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Айгуль',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  admin: false, reception: false, owner: false, canChangeClinic: false, waiting: false, hasReception: false, hasCard: false, maxRelatives: 6, platformPasswordShort: false,
  ...extra,
})

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

test('Mini App: кнопка бота «Открыть план» — этапы, цены, итоги; «Согласен» → согласован, «Записаться на 1-й этап»', async () => {
  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=plan')
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient())),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [], taken: [], breaks: [] })),
    http.get('*/api/patient/plans', () => HttpResponse.json([PLAN])),
    http.post('*/api/patient/plans/5/agree', () => {
      calls.push('agree')
      return HttpResponse.json({ ...PLAN, agreedAt: '2026-11-04T05:00:00Z' })
    }),
  )
  renderApp()
  expect(await screen.findByRole('heading', { name: 'План лечения' })).toBeInTheDocument()
  // Подсвечено «Ещё» — там «Лечение» с планами и зубами, а не «Главная» (находка обхода 2026-12-20)
  expect(screen.getByRole('link', { name: 'Ещё' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('region', { name: 'Лечение по этапам' })).toContainElement(stageCard('Этап 1'))
  expect(stageCard('Этап 1')).toHaveTextContent(/Этап 110\s500 сом.*Лечение каналов\s*36.*8\s000 сом.*Профчистка.*2\s500 сом/)
  expect(screen.getByText(/Всего:/)).toHaveTextContent(/25\s500 сом/)
  expect(screen.getByText('Цены действительны до 03.12.2026')).toBeInTheDocument()
  expect(screen.getByText('Срок лечения: ориентировочно 2 месяца')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Согласен с планом' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Вы согласились с планом 04.11.2026')
  expect(calls).toEqual(['agree'])
  expect(screen.queryByRole('button', { name: 'Согласен с планом' })).not.toBeInTheDocument()
  // «Следующий шаг»: с чего начать — и живая кнопка записи
  const next = screen.getByRole('region', { name: 'Следующий шаг' })
  expect(next).toHaveTextContent('Запишитесь на этап 1')
  await userEvent.click(within(next).getByRole('button', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
})

test('Mini App на кыргызском: план ждёт решения — открыть с главной; «Есть вопрос» — клиника перезвонит', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient({ lang: 'ky' }))),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [], taken: [], breaks: [] })),
    http.get('*/api/patient/plans', () => HttpResponse.json([PLAN])),
    http.post('*/api/patient/plans/5/question', () => HttpResponse.json({ ...PLAN, questionAt: '2026-11-04T05:00:00Z' })),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('link', { name: 'Башкы бет' }))
  await userEvent.click(await screen.findByRole('button', { name: /Дарылоо планы/ }))
  expect(await screen.findByRole('heading', { name: 'Дарылоо планы' })).toBeInTheDocument()
  expect(stageCard('2-этап')).toHaveTextContent(/Коронка\s*36/)
  expect(screen.getByRole('region', { name: 'Кийинки кадам' })).toHaveTextContent('1-этапка жазылыңыз')
  expect(screen.getByText('Баалар 03.12.2026 чейин жарактуу')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Суроом бар — мага чалыңыз' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Клиника план боюнча сизге чалат.')
})

test('страница по ссылке из WhatsApp: план по секрету из фрагмента, «Согласен»; кыргызский', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  let agreed = false
  server.use(
    http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)),
    http.post(`*/web/plan/${TOKEN}/agree`, () => {
      agreed = true
      return HttpResponse.json({ ...PLAN, agreedAt: '2026-11-04T05:00:00Z' })
    }),
  )
  render(<PlanPage />)
  expect(await screen.findByRole('heading', { name: 'План лечения' })).toBeInTheDocument()
  // Онлайн-записи у клиники нет — только согласие, вопрос и звонок
  expect(within(screen.getByRole('region', { name: 'Следующий шаг' })).queryByRole('link')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Согласен с планом' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Вы согласились с планом')
  expect(agreed).toBe(true)
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('heading', { name: 'Дарылоо планы' })).toBeInTheDocument()
  window.localStorage.clear()
})

test('страница по ссылке: чужой или истёкший секрет — «не найден»', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  const first = render(<PlanPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('План не найден или уже не действует')
  first.unmount()
  // Не похоже на секрет — без запроса
  window.history.replaceState(null, '', '/plan#short')
  render(<PlanPage />)
  expect(screen.getByRole('alert')).toHaveTextContent('План не найден')
})

test('PDF планировщика к этапу: по ссылке — «Открыть PDF» с секретом плана; в Mini App — через вход приложения', async () => {
  const files: Plan['files'] = [{ id: 41, stage: 1, title: 'All-on-4: 4 импланта', sizeBytes: 120000 }]
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json({ ...PLAN, files })))
  const { unmount } = render(<PlanPage />)
  const block = await screen.findByRole('region', { name: 'Файлы к плану' })
  expect(block).toHaveTextContent('Этап 1 · All-on-4: 4 импланта')
  expect(screen.getByRole('link', { name: 'Открыть PDF' })).toHaveAttribute('href', `/web/plan/${TOKEN}/files/41`)
  unmount()

  fakeTelegram()
  window.history.replaceState(null, '', '/?screen=plan')
  const opened: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(patient())),
    http.get('*/api/patient/slots', () => HttpResponse.json({ workingDay: true, starts: [], taken: [], breaks: [] })),
    http.get('*/api/patient/plans', () => HttpResponse.json([{ ...PLAN, files }])),
    http.get('*/api/patient/plans/5/files/41', ({ request }) => {
      opened.push(request.headers.get('Authorization') ?? '')
      return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })
    }),
  )
  URL.createObjectURL = vi.fn(() => 'blob:plan')
  URL.revokeObjectURL = vi.fn()
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Открыть PDF' }))
  await waitFor(() => expect(opened).toHaveLength(1))
  expect(opened[0]).toMatch(/^tma /)
})
