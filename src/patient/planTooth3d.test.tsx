import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { planStory } from '../medical/bigToothText'
import { resetTeethViewForTest } from '../medical/teethView'
import { PlanPage } from '../site/PlanPage'
import { server } from '../test/server'
import { withSheet } from '../test/planSheet'

// В jsdom нет WebGL — включаем вручную; сама 3D-сцена — заглушка: проверяем кнопку, шаги и подписи
const gl = vi.hoisted(() => ({ on: true }))
vi.mock('../atlas/webgl', () => ({ hasWebGL: () => gl.on }))
vi.mock('../tooth3d/ToothViewer', () => ({
  default: ({ number, look, story }: { number: number; look: { state?: string | null }; story?: { steps: string[] } }) => (
    <div data-testid="viewer" data-number={number} data-state={look.state} data-steps={story?.steps.join(' ')} />
  ),
}))

type Plan = Schemas['PlanOffersPatientPlan']

/** Вымышленный план: 36 — кариес, каналы и коронка; 46 — нет зуба, имплант; 11 — только чистка (шагов нет). */
const PLAN: Plan = withSheet({
  id: 5, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Тестова', sentAt: '2026-11-03T05:00:00Z', validUntil: '2026-12-03',
  totalSom: 56000, phones: ['996555000111'],
  stages: [
    { stage: 1, totalSom: 8000, items: [{ tooth: 36, title: 'Лечение каналов', priceSom: 8000 }] },
    { stage: 2, totalSom: 48000, items: [
      { tooth: 36, title: 'Коронка', priceSom: 15000 }, { tooth: 46, title: 'Имплант', priceSom: 30000 },
      { tooth: 11, title: 'Отбеливание', priceSom: 3000 },
    ] },
  ],
  chart: { dentition: 'PERMANENT', permanent: [], teeth: [
    { number: 36, state: 'CARIES', surfaces: ['M', 'O'], stages: [1, 2] },
    { number: 46, state: 'MISSING', surfaces: [], stages: [2] },
    { number: 11, state: 'HEALTHY', surfaces: [], stages: [2] },
  ] },
})
const TOKEN = 'D'.repeat(43)

beforeEach(() => { gl.on = true; resetTeethViewForTest(null) })
afterEach(() => { window.history.replaceState(null, '', '/'); window.localStorage.clear() })

async function openTooth(name: RegExp) {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)))
  render(<PlanPage />)
  const chart = await screen.findByRole('region', { name: /Зубы в плане|Пландагы тиштер/ })
  await userEvent.click(within(chart).getByRole('button', { name }))
}

test('planStory: шаги «как будем лечить» по зубу сейчас и работам плана', () => {
  expect(planStory({ state: 'CARIES', surfaces: ['O'] }, ['FILLING'])).toEqual({
    steps: ['caries', 'clean', 'fill'], look: { state: 'FILLING', surfaces: ['O'], endo: null },
  })
  const crown = planStory({ state: 'CARIES', surfaces: ['M'] }, ['ENDO', 'CROWN'])
  expect(crown.steps).toEqual(['caries', 'clean', 'pulpitis', 'nerve', 'canals', 'prep', 'crown'])
  expect(crown.look).toMatchObject({ state: 'CROWN', endo: 'CANALS_FILLED' })
  expect(planStory({ state: 'HEALTHY' }, ['CROWN']).steps).toEqual(['prep', 'crown'])
  expect(planStory({ state: 'MISSING' }, ['IMPLANT'])).toMatchObject({ steps: ['socket', 'implant', 'implantCrown'], look: { state: 'IMPLANT' } })
  expect(planStory({ state: 'CARIES' }, ['IMPLANT']).steps).toEqual(['extract', 'implant', 'implantCrown'])
  expect(planStory({ state: 'CARIES' }, ['EXTRACTION'])).toMatchObject({ steps: ['extract'], look: { state: 'MISSING', endo: null } })
  // Непонятное лечение — без рассказа
  expect(planStory({ state: 'HEALTHY' }, ['OTHER']).steps).toEqual([])
})

test('/plan: у зуба плана «3D: как будем лечить» — зуб каким станет и шаги; «Скрыть 3D»', async () => {
  await openTooth(/^Зуб 36 ·/)
  const card = screen.getByRole('region', { name: 'Зуб 36' })
  await userEvent.click(within(card).getByRole('button', { name: '3D: как будем лечить' }))
  const viewer = await within(card).findByTestId('viewer')
  expect(viewer).toHaveAttribute('data-state', 'CROWN')
  expect(within(card).getByText('Нажмите — покажем по шагам, что будем делать с зубом')).toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: '▶ Как будем лечить' }))
  expect(within(card).getByTestId('viewer').dataset.steps).toBe('caries clean pulpitis nerve canals prep crown')
  // Пациенту легенда врача («Что на зубе») не нужна — только рассказ
  expect(within(card).queryByRole('list', { name: 'Что на зубе' })).not.toBeInTheDocument()
  await userEvent.click(within(card).getByRole('button', { name: 'Скрыть 3D' }))
  expect(within(card).queryByTestId('viewer')).not.toBeInTheDocument()
})

test('/plan: нечего показать (отбеливание) или нет WebGL — кнопки 3D нет', async () => {
  await openTooth(/^Зуб 11 ·/)
  expect(within(screen.getByRole('region', { name: 'Зуб 11' })).queryByRole('button', { name: /3D/ })).not.toBeInTheDocument()
  gl.on = false
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 46 ·/ }))
  expect(within(screen.getByRole('region', { name: 'Зуб 46' })).queryByRole('button', { name: /3D/ })).not.toBeInTheDocument()
})

test('/plan кыргызча: кнопка и подписи 3D на кыргызском, имплант вместо отсутствующего', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)))
  render(<PlanPage />)
  await screen.findByRole('region', { name: 'Зубы в плане' })
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  await userEvent.click(screen.getByRole('button', { name: /^46-тиш ·/ }))
  const card = screen.getByRole('region', { name: '46-тиш' })
  await userEvent.click(within(card).getByRole('button', { name: '3D: кантип дарылайбыз' }))
  expect(await within(card).findByTestId('viewer')).toHaveAttribute('data-state', 'IMPLANT')
  expect(within(card).getByRole('button', { name: '▶ Кантип дарылайбыз' })).toBeInTheDocument()
  expect(card).toHaveTextContent('Манжаңыз менен буруңуз')
})

test('/plan: у зуба плана — «Зачем лечить каналы» и «Зачем коронка»; у чистки (отбеливание) — ничего', async () => {
  await openTooth(/^Зуб 36 ·/)
  const card = screen.getByRole('region', { name: 'Зуб 36' })
  expect(within(card).getByRole('heading', { name: 'Зачем лечить каналы' })).toBeInTheDocument()
  expect(within(card).getByRole('heading', { name: 'Зачем коронка' })).toBeInTheDocument()
  expect(card).toHaveTextContent('точно о вашем зубе скажет врач')
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 11 ·/ }))
  expect(within(screen.getByRole('region', { name: 'Зуб 11' })).queryByText(/Зачем/)).not.toBeInTheDocument()
})

test('/plan кыргызча: «Зачем имплант» — на кыргызском (черновик перевода)', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)))
  render(<PlanPage />)
  await screen.findByRole('region', { name: 'Зубы в плане' })
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  await userEvent.click(screen.getByRole('button', { name: /^46-тиш ·/ }))
  const card = screen.getByRole('region', { name: '46-тиш' })
  expect(within(card).getByRole('heading', { name: 'Имплант эмне үчүн керек' })).toBeInTheDocument()
  expect(card).toHaveTextContent('тишиңиз тууралуу так врач айтат')
})
