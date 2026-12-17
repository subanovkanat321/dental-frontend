import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { mouthsOf } from './mouths'

// В jsdom нет WebGL — включаем вручную; сама 3D-сцена — заглушка: проверяем кнопку и шаги «Как это было»
const gl = vi.hoisted(() => ({ on: false }))
vi.mock('../../atlas/webgl', () => ({ hasWebGL: () => gl.on }))
// «Все зубы в 3D»: холст челюсти — кнопка «нажать место 36 на модели»
vi.mock('../../jaw3d/JawViewer', () => ({
  default: ({ onPick }: { onPick: (slot: number) => void }) => <button type="button" onClick={() => onPick(36)}>модель: место 36</button>,
}))
vi.mock('../../tooth3d/ToothViewer', () => ({
  default: ({ number, look, story }: { number: number; look: { state?: string | null }; story?: { steps: string[] } }) => (
    <div data-testid="viewer" data-number={number} data-state={look.state} data-steps={story?.steps.join(' ')} />
  ),
}))

/** «🦷 Мои зубы»: формула по визитам и плану, история зуба, свои и ребёнка. Люди и клиники вымышленные. */
type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']
type Plan = Schemas['PlanOffersPatientPlan']

function fakeTelegram() {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
}

afterEach(() => {
  delete window.Telegram
  gl.on = false
})

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова', phone: '996700000001',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false,
}

const smile: Smile = {
  reminders: false, checkups: [],
  clinics: [
    { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [], visits: [
      { id: 2, canRate: false, startAt: '2026-10-05T05:00:00Z', serviceName: 'Пломба', doctorName: 'Айгерим Тестова', patientName: 'Жылдыз Тестова', self: true,
        teeth: [{ number: 36, state: 'FILLING' }] },
      { id: 3, canRate: false, startAt: '2026-10-06T05:00:00Z', serviceName: 'Осмотр ребёнка', doctorName: 'Айгерим Тестова', patientName: 'Айсулуу Тестова', self: false,
        teeth: [{ number: 54, state: 'CARIES' }] },
    ] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: true, upcoming: [], visits: [
      { id: 1, canRate: false, startAt: '2026-03-01T05:00:00Z', serviceName: 'Лечение кариеса', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
        teeth: [{ number: 36, state: 'TREATING' }, { number: 11, state: 'FILLING' }] },
    ] },
  ],
}

const plan: Plan = {
  id: 7, clinicName: 'Стоматология «Тест»', sentAt: '2026-10-05T06:00:00Z', totalSom: 9000,
  stages: [{ stage: 1, totalSom: 9000, items: [{ tooth: 46, title: 'Лечение каналов', priceSom: 9000 }] }],
  chart: { dentition: 'PERMANENT', teeth: [{ number: 46, state: 'CARIES', surfaces: [], stages: [1] }] },
}

test('mouthsOf: свои зубы первыми, история новыми первыми, план — к своим', () => {
  const mouths = mouthsOf(smile, [plan])
  expect(mouths.map((m) => m.name)).toEqual([null, 'Айсулуу Тестова'])
  expect(mouths[0]!.history.get(36)!.map((e) => e.state)).toEqual(['FILLING', 'TREATING'])
  expect(mouths[0]!.plan?.id).toBe(7)
  expect(mouths[1]!.plan).toBeUndefined()
})

test('из «Моей улыбки» — «Мои зубы»: нажал на зуб — его история и план', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  expect(await screen.findByRole('heading', { name: 'Мои зубы' })).toBeInTheDocument()
  expect(screen.getByText('Пломбы: 2')).toBeInTheDocument()
  expect(screen.getByText('В плане: 1')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /^36 · пломба/ }))
  const card = screen.getByRole('region', { name: /^36 — первый моляр, низ слева/ })
  expect(within(card).getByText('Сейчас: пломба')).toBeInTheDocument()
  const rows = within(card).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('5 октября 2026')
  expect(rows[1]).toHaveTextContent('лечится')
  expect(rows[1]).toHaveTextContent('Улыбка Б')

  // Зуб в плане: этап и «Открыть план»
  await user.click(screen.getByRole('button', { name: /^46 · кариес/ }))
  const planned = screen.getByRole('region', { name: /^46 —/ })
  expect(within(planned).getByText('Лечение каналов')).toBeInTheDocument()
  expect(within(planned).getByText('Визитов с этим зубом ещё не было.')).toBeInTheDocument()

  // Ребёнок — своим чипом, молочный зуб
  await user.click(screen.getByRole('button', { name: 'Айсулуу Тестова' }))
  await user.click(screen.getByRole('button', { name: /^54 · кариес/ }))
  expect(screen.getByRole('region', { name: 'Зуб 54 (молочный)' })).toBeInTheDocument()
})

test('зубов ещё нет — входа «Мои зубы» нет', async () => {
  fakeTelegram()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json({ ...smile, clinics: [{ ...smile.clinics![1]!, visits: [{ ...smile.clinics![1]!.visits![0]!, teeth: [] }] }] })),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  expect(await screen.findByText('🏥 Улыбка Б')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Мои зубы/ })).not.toBeInTheDocument()
})

test('«Как это было»: у вылеченного зуба — 3D по шагам в прошедшем времени; у зуба с кариесом и без WebGL — кнопки нет', async () => {
  fakeTelegram()
  gl.on = true
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  await user.click(await screen.findByRole('button', { name: /^36 · пломба/ }))
  const card = screen.getByRole('region', { name: /^36 —/ })
  await user.click(within(card).getByRole('button', { name: '3D: как это было' }))
  const viewer = await within(card).findByTestId('viewer')
  expect(viewer).toHaveAttribute('data-state', 'FILLING')
  expect(within(card).getByRole('button', { name: '▶ Как лечили' })).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: '▶ Как лечили' }))
  expect(viewer.dataset.steps).toBe('caries clean fill')
  expect(within(card).getByRole('button', { name: 'Скрыть 3D' })).toBeInTheDocument()

  // Кариес (в плане, ещё не лечили) — показывать «как было» нечего
  await user.click(screen.getByRole('button', { name: /^46 · кариес/ }))
  expect(within(screen.getByRole('region', { name: /^46 —/ })).queryByRole('button', { name: '3D: как это было' })).toBeNull()
  // …зато «Зачем лечить каналы» — по работе плана на этом зубе
  expect(within(screen.getByRole('region', { name: /^46 —/ })).getByRole('heading', { name: 'Зачем лечить каналы' })).toBeInTheDocument()
})

test('удалённый зуб мудрости: «Как это было» — «зуб удалили» в 3D и «Почему удаляют зуб мудрости»', async () => {
  fakeTelegram()
  gl.on = true
  const removed: Smile = { ...smile, clinics: [{ ...smile.clinics![0]!, visits: [
    { id: 9, canRate: false, startAt: '2026-11-05T05:00:00Z', serviceName: 'Удаление зуба', doctorName: 'Айгерим Тестова', patientName: 'Жылдыз Тестова', self: true,
      teeth: [{ number: 48, state: 'MISSING' }] },
  ] }] }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(removed)),
    http.get('*/api/patient/plans', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  await user.click(await screen.findByRole('button', { name: /^48 · / }))
  const card = screen.getByRole('region', { name: /^48 —/ })
  expect(within(card).getByRole('region', { name: 'Почему удаляют зуб мудрости' })).toHaveTextContent('точно о вашем зубе скажет врач')
  await user.click(within(card).getByRole('button', { name: '3D: как это было' }))
  await user.click(within(card).getByRole('button', { name: '▶ Как лечили' }))
  expect((await within(card).findByTestId('viewer')).dataset.steps).toBe('extract')
})

test('«🦷 Все зубы в 3D»: челюсть цветом по записям, нажал зуб — когда и кто, «История зуба»', async () => {
  fakeTelegram()
  gl.on = true
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([plan])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  await user.click(await screen.findByRole('button', { name: '🦷 Все зубы в 3D' }))
  const dialog = screen.getByRole('dialog', { name: 'Мои зубы в 3D' })
  // У пациента белый зуб — «Без отметок»: врачи могли его не отмечать
  const legend = within(dialog).getByRole('list', { name: 'Цвета зубов' })
  expect(legend).toHaveTextContent('Пломба, каналы · 2')
  expect(legend).toHaveTextContent('Кариес · 1')
  expect(legend).toHaveTextContent('Без отметок · 29')
  await user.click(await within(dialog).findByRole('button', { name: 'модель: место 36' }))
  const card = within(dialog).getByRole('region', { name: /^36 —/ })
  expect(card).toHaveTextContent('Айгерим Тестова')
  await user.click(within(card).getByRole('button', { name: 'История зуба' }))
  expect(screen.queryByRole('dialog', { name: 'Мои зубы в 3D' })).toBeNull()
  expect(screen.getByRole('region', { name: /^36 —/ })).toBeInTheDocument()
})

test('протез на всю дугу (All-on-4) в «Моих зубах»: строка под рисунком, в карточке зуба — «опора протеза», на Дуге — полоса и понтики', async () => {
  fakeTelegram()
  const allOn: Plan = {
    id: 8, clinicName: 'Стоматология «Тест»', sentAt: '2026-12-12T06:00:00Z', totalSom: 0,
    stages: [{ stage: 1, totalSom: 0, items: [{ tooth: 42, title: 'Установка импланта', priceSom: 0 }, { tooth: 32, title: 'Установка импланта', priceSom: 0 }] }],
    chart: {
      dentition: 'PERMANENT', teeth: [42, 32].map((number) => ({ number, state: 'IMPLANT' as const, surfaces: [], stages: [1] })),
      prostheses: [{ kind: 'FIXED_PERMANENT', bar: true, teeth: [45, 44, 43, 42, 41, 31, 32, 33, 34, 35], supports: [45, 42, 32, 35], pontics: [44, 43, 41, 31, 33, 34] }],
    },
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, checkups: [], clinics: [] } satisfies Smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([allOn])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  const row = await screen.findByRole('region', { name: 'Протез на имплантах' })
  expect(row).toHaveTextContent('Постоянный несъёмный протез на имплантах, на балке · зубы 45–35, опоры: 45, 42, 32, 35')
  expect(row).toHaveTextContent('П — искусственный зуб протеза')
  await user.click(screen.getByRole('button', { name: /^42 · имплант/ }))
  expect(screen.getByRole('region', { name: /^42 —/ })).toHaveTextContent('Постоянный несъёмный протез на имплантах, на балке: опора протеза')
  await user.click(screen.getByRole('button', { name: 'Дуга' }))
  const arch = await screen.findByRole('region', { name: 'Зубная формула' })
  expect(arch.querySelector('[data-part="prosthesis"][data-prosthesis="FIXED_PERMANENT"]')).not.toBeNull()
  expect(arch.querySelectorAll('[data-part="pontic"]')).toHaveLength(6)
  expect(within(arch).getByRole('button', { name: /^42 .*опора протеза/ })).toBeInTheDocument()
})
