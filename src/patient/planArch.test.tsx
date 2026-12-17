import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { resetTeethViewForTest } from '../medical/teethView'
import { PlanPage } from '../site/PlanPage'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']
type Plan = Schemas['PlanOffersPatientPlan']

/**
 * «Дуга» в плане пациента и в «Моих зубах» (2026-12-03): зубы сверху, как у врача, только просмотр. Вымышленный план:
 * 36 — каналы (этап 1) и коронка (этап 2), 46 — имплант (этап 2), профчистка без зуба.
 */
const PLAN: Plan = {
  id: 5, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Тестова', sentAt: '2026-11-03T05:00:00Z', validUntil: '2026-12-03',
  totalSom: 55500, phones: ['996555000111'],
  stages: [
    { stage: 1, totalSom: 10500, items: [{ tooth: 36, title: 'Лечение каналов', priceSom: 8000 }, { title: 'Профчистка', priceSom: 2500 }] },
    { stage: 2, totalSom: 45000, items: [{ tooth: 36, title: 'Коронка', priceSom: 15000, discountSom: 1500 }, { tooth: 46, title: 'Имплант', priceSom: 30000 }] },
  ],
  chart: {
    dentition: 'PERMANENT', permanent: [],
    teeth: [
      { number: 36, state: 'CARIES', surfaces: ['M', 'O'], stages: [1, 2] },
      { number: 46, state: 'MISSING', surfaces: [], stages: [2] },
    ],
  },
}

const TOKEN = 'C'.repeat(43)

beforeEach(() => resetTeethViewForTest(null))

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})

function openPlan(plan: Plan = PLAN) {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(plan)))
  return render(<PlanPage />)
}

const badge = (el: Element) => el.querySelector('.arch-count-badge text')?.textContent ?? null

test('/plan: по умолчанию дуга с челюстью, где зубы плана; зуб плана выделен номером этапа, остальные не нажимаются', async () => {
  openPlan()
  const chart = await screen.findByRole('region', { name: 'Зубы в плане' })
  expect(chart.querySelector('.tooth-arch')).not.toBeNull()
  expect(screen.getByRole('button', { name: 'Дуга' })).toHaveAttribute('aria-pressed', 'true')
  // Оба зуба плана внизу — сразу нижняя челюсть
  expect(within(chart).getByRole('button', { name: 'Нижняя' })).toHaveAttribute('aria-pressed', 'true')
  const t36 = within(chart).getByRole('button', { name: 'Зуб 36 · в плане лечения · этап 1, этап 2' })
  const t46 = within(chart).getByRole('button', { name: 'Зуб 46 · в плане лечения · этап 2' })
  expect(t36).toHaveClass('planned')
  expect(badge(t36)).toBe('1')
  expect(badge(t46)).toBe('2')
  // Зуб нарисован «каким станет»: кариес (МО) под будущей коронкой — коронка
  expect(t36.querySelector('[data-part=crown]')).not.toBeNull()
  // Здоровый зуб не в плане — приглушён и не нажимается
  const t41 = within(chart).getByRole('button', { name: 'Зуб 41' })
  expect(t41).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(t41)
  expect(screen.queryByRole('region', { name: 'Зуб 41' })).not.toBeInTheDocument()
  expect(chart).toHaveTextContent('цифра на зубе — этап лечения')
})

test('/plan: зубы нарисованы по лечению — 36 каналы и коронка, 46 имплант вместо отсутствующего; легенда только с этими видами', async () => {
  openPlan()
  const chart = await screen.findByRole('region', { name: 'Зубы в плане' })
  const glyph = (name: RegExp) => within(chart).getByRole('button', { name }).querySelector('.arch-glyph')!
  const g36 = glyph(/^Зуб 36 ·/)
  expect(g36).toHaveAttribute('data-state', 'CROWN')
  expect(g36).toHaveAttribute('data-plan', 'crown endo')
  expect(g36.querySelector('[data-part=crown]')).not.toBeNull()
  expect(g36.querySelector('[data-part=canals-filled]')).not.toBeNull()
  const g46 = glyph(/^Зуб 46 ·/)
  expect(g46).toHaveAttribute('data-state', 'IMPLANT')
  expect(g46).toHaveAttribute('data-plan', 'implant')
  // Имплант сверху — винт (тело, резьба, головка), а не кружок
  const screw = g46.querySelector('[data-part=implant]')!
  expect(screw.querySelectorAll('.arch-screw')).toHaveLength(2)
  expect(screw.querySelector('.arch-thread')).not.toBeNull()
  expect(screw.querySelector('circle')).toBeNull()
  // Квадратиков плана больше нет — сам зуб показывает лечение
  expect(chart.querySelector('.arch-plan')).toBeNull()
  const legend = within(chart).getByTestId('plan-work-legend')
  expect([...legend.querySelectorAll('.plan-work-key')].map((k) => k.textContent)).toEqual(['Каналы', 'Коронка', 'Имплант'])
  // Пациенту — только несделанное: «сделано» не показываем
  expect(legend).not.toHaveTextContent('сделано')
  // «Ряды» — тот же рисунок по лечению
  await userEvent.click(screen.getByRole('button', { name: 'Ряды' }))
  const rows = screen.getByRole('region', { name: 'Зубы в плане' })
  expect(within(rows).getByRole('button', { name: /^46 ·/ }).querySelector('svg.tooth-glyph')).toHaveAttribute('data-plan', 'implant')
  expect(within(rows).getByTestId('plan-work-legend')).toHaveTextContent('Имплант')
})

test('/plan: нажал зуб на дуге — карточка: процедуры, этапы, цены (со скидкой); строки плана подсвечены; «Закрыть»', async () => {
  openPlan()
  const chart = await screen.findByRole('region', { name: 'Зубы в плане' })
  await userEvent.click(within(chart).getByRole('button', { name: /^Зуб 36 ·/ }))
  expect(within(chart).getByRole('button', { name: /^Зуб 36 ·/ })).toHaveAttribute('aria-pressed', 'true')
  const card = screen.getByRole('region', { name: 'Зуб 36' })
  // Первый список — процедуры по зубу (ниже — «Зачем лечить каналы», «Зачем коронка»)
  const rows = within(within(card).getAllByRole('list')[0]!).getAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent(/Лечение каналов · этап 1\s*8\s000 сом/)
  expect(rows[1]).toHaveTextContent('Коронка · этап 2')
  expect(rows[1]).toHaveTextContent(/15\s000 сом\s*13\s500 сом/)
  expect(card).not.toHaveTextContent('Профчистка')
  expect([...document.querySelectorAll('.plan-view li.selected')].map((li) => li.textContent))
    .toEqual([expect.stringContaining('Лечение каналов'), expect.stringContaining('Коронка')])
  // Без кнопок правки — только просмотр
  expect(within(card).getAllByRole('button')).toHaveLength(1)
  await userEvent.click(within(card).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('region', { name: 'Зуб 36' })).not.toBeInTheDocument()
  expect(document.querySelectorAll('.plan-view li.selected')).toHaveLength(0)
})

test('/plan кыргызча: подписи дуги, зуб и карточка; «Катарлар» — ряды, выбор помнится отдельно от врачебного', async () => {
  openPlan()
  await screen.findByRole('region', { name: 'Зубы в плане' })
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  const chart = screen.getByRole('region', { name: 'Пландагы тиштер' })
  expect(screen.getByRole('group', { name: 'Тиштердин көрүнүшү' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Жаа' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(chart).getByRole('group', { name: 'Жаак' })).toBeInTheDocument()
  expect(within(chart).getByRole('button', { name: 'Астыңкы' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(chart).getByRole('group', { name: 'Астыңкы жаак' })).toBeInTheDocument()
  expect(chart).toHaveTextContent('Белгиленген тишти басыңыз')
  expect(chart).toHaveTextContent('тиштеги сан — дарылоо этабы')
  expect(within(chart).getByTestId('plan-work-legend')).toHaveTextContent(/Каналдар.*Таажы.*Имплант/)
  await userEvent.click(within(chart).getByRole('button', { name: '46-тиш · дарылоо планында · 2-этап' }))
  const card = screen.getByRole('region', { name: '46-тиш' })
  expect(card).toHaveTextContent('Имплант · 2-этап')
  expect(within(card).getByRole('button', { name: 'Жабуу' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Катарлар' }))
  const rows = screen.getByRole('region', { name: 'Пландагы тиштер' })
  expect(rows.querySelector('.tooth-arch')).toBeNull()
  expect(within(rows).getByRole('button', { name: '46 · тиш жок · дарылоо планында · 2-этап' })).toBeInTheDocument()
  // Настройка экрана, не данные пациента: только вид, своим ключом; врачебный не трогаем
  expect(localStorage.getItem('tish.patientTeethView')).toBe('rows')
  expect(localStorage.getItem('tish.teethView')).toBeNull()
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/36|46|Имплант/)
})

test('/plan ребёнку: сменный прикус на дуге, один этап — без цифры, зуб нарисован по лечению', async () => {
  openPlan({
    ...PLAN,
    stages: [{ stage: 1, totalSom: 3000, items: [{ tooth: 85, title: 'Лечение кариеса', priceSom: 3000 }, { tooth: 54, title: 'Герметизация', priceSom: 1500 }] }],
    chart: { dentition: 'MIXED', permanent: [11, 21], teeth: [
      { number: 85, state: 'CARIES', surfaces: [], stages: [1] },
      { number: 54, state: 'HEALTHY', surfaces: [], stages: [1] },
    ] },
  })
  const chart = await screen.findByRole('region', { name: 'Зубы в плане' })
  // Зубы плана сверху и снизу — обе челюсти
  expect(within(chart).getByRole('button', { name: 'Обе' })).toHaveAttribute('aria-pressed', 'true')
  const t85 = within(chart).getByRole('button', { name: 'Зуб 85 · в плане лечения · этап 1' })
  expect(t85).toHaveClass('planned')
  expect(badge(t85)).toBeNull()
  // Лечение кариеса — пломба цветом плана; герметизация — «другое лечение» меткой
  expect(t85.querySelector('.arch-glyph')).toHaveAttribute('data-plan', 'filling')
  expect(within(chart).getByRole('button', { name: /^Зуб 54 ·/ }).querySelector('[data-part=plan-other]')).not.toBeNull()
  // Пришли постоянные 11, 21 — на их месте не молочные; 52 ещё молочный; моляры 6 — постоянные
  expect(within(chart).getByRole('button', { name: 'Зуб 11' })).toBeInTheDocument()
  expect(within(chart).queryByRole('button', { name: 'Зуб 51' })).not.toBeInTheDocument()
  expect(within(chart).getByRole('button', { name: 'Зуб 52' })).toBeInTheDocument()
  expect(within(chart).getByRole('button', { name: 'Зуб 16' })).toBeInTheDocument()
  expect(within(chart).getByTestId('plan-work-legend')).toHaveTextContent(/Пломба.*Другое лечение/)
  await userEvent.click(t85)
  expect(screen.getByRole('region', { name: 'Зуб 85' })).toHaveTextContent('Лечение кариеса')
  expect(screen.getByRole('region', { name: 'Зуб 85' })).not.toHaveTextContent('этап')
})

const me: Me = {
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова',
  doctors: [{ id: 1, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Осмотр', durationMinutes: 30, active: true }],
  clinic: { brandName: 'Стоматология «Тест»', independentDoctors: false, listed: true, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6 },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false,
}

const smile: Smile = {
  reminders: false, checkups: [],
  clinics: [{ clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, upcoming: [], visits: [
    { id: 2, canRate: false, startAt: '2026-10-05T05:00:00Z', serviceName: 'Пломба', doctorName: 'Айгерим Тестова', patientName: 'Жылдыз Тестова', self: true,
      teeth: [{ number: 16, state: 'FILLING' }] },
  ] }],
}

test('«Мои зубы»: дуга — зуб с историей отмечен точкой, зуб плана выделен; нажал — карточка зуба', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {} } }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json([PLAN])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Моя улыбка' }))
  await user.click(await screen.findByRole('button', { name: /Мои зубы/ }))
  const chart = await screen.findByRole('region', { name: 'Зубная формула' })
  expect(chart.querySelector('.tooth-arch')).not.toBeNull()
  // 16 сверху, 36 и 46 снизу — обе челюсти
  expect(within(chart).getByRole('button', { name: 'Обе' })).toHaveAttribute('aria-pressed', 'true')
  const t16 = within(chart).getByRole('button', { name: /^16 — .* · пломба$/ })
  expect(t16.querySelector('.arch-records')).not.toBeNull()
  const t36 = within(chart).getByRole('button', { name: /^36 — .* · кариес · в плане лечения · этап 1, этап 2$/ })
  expect(badge(t36)).toBe('1')
  expect(within(chart).getByRole('button', { name: /^11 — / })).toHaveAttribute('aria-disabled', 'true')
  await user.click(t16)
  expect(screen.getByRole('region', { name: /^16 — / })).toHaveTextContent('Сейчас: пломба')
  await user.click(t36)
  expect(screen.getByRole('region', { name: /^36 — / })).toHaveTextContent('Лечение каналов')
})
