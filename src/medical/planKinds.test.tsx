import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { afterPlan, planKind, suggestedState, toothWork } from './planKinds'
import { PlanTeethPicker } from './PlanTeethPicker'
import { resetTeethViewForTest } from './teethView'
import { PlanWorkLegend } from './PlanWorkLegend'
import { ToothGlyph } from './ToothGlyph'

type Step = Schemas['TreatmentStepView']
type Service = Schemas['ServiceTypeView']

test.each([
  ['Пломба светоотверждаемая', 'FILLING'],
  ['Лечение кариеса', 'FILLING'],
  ['Художественная реставрация', 'FILLING'],
  ['Лечение каналов', 'ENDO'],
  ['Эндодонтия моляра', 'ENDO'],
  ['Лечение пульпита', 'ENDO'],
  ['Удаление нерва', 'ENDO'],
  ['Периодонтит, перелечивание', 'ENDO'],
  ['Коронка металлокерамика', 'CROWN'],
  ['Коронка на имплант', 'CROWN'],
  ['Винир E-max', 'CROWN'],
  ['Культевая вкладка', 'CROWN'],
  ['Таажы', 'CROWN'],
  ['Имплантация Osstem', 'IMPLANT'],
  ['Удаление зуба', 'EXTRACTION'],
  ['Сложное удаление 8-ки', 'EXTRACTION'],
  ['Экстракция', 'EXTRACTION'],
  ['Тиш жулуу', 'EXTRACTION'],
  ['Мостовидный протез', 'BRIDGE'],
  ['Профчистка', 'OTHER'],
  ['', 'OTHER'],
  ['Удаление зубного камня', 'OTHER'],
  ['Удаление зубных отложений', 'OTHER'],
  ['Удаление коронки', 'OTHER'],
  ['Удаление импланта', 'OTHER'],
  ['Снятие коронки', 'OTHER'],
  ['Закрытие периодонтальных карманов', 'OTHER'],
  ['Кюретаж', 'OTHER'],
  ['Реставрация коронковой части зуба', 'FILLING'],
] as const)('вид работы: «%s» → %s', (title, kind) => {
  expect(planKind({ title })).toBe(kind)
})

test('вид работы по услуге: за канал / работа с каналами, число каналов этапа, категория и группа прайса', () => {
  const svc = (x: Partial<Service>): Service => ({ id: 1, name: 'Лечение', durationMinutes: 60, active: true, ...x })
  expect(planKind({ title: 'Лечение', service: svc({ perCanal: true }) })).toBe('ENDO')
  expect(planKind({ title: 'Лечение', service: svc({ canalWork: true }) })).toBe('ENDO')
  expect(planKind({ title: 'Лечение', canals: 3 })).toBe('ENDO')
  expect(planKind({ title: 'Этап 2', service: svc({ name: 'Ортопедия', category: 'Коронки' }) })).toBe('CROWN')
  expect(planKind({ title: 'Формирователь десны', service: svc({ group: 'IMPLANTS' }) })).toBe('IMPLANT')
})

const step = (id: number, tooth: number | undefined, title: string, done = false, extra: Partial<Step> = {}): Step =>
  ({ id, tooth, title, stage: 1, doneAt: done ? '2026-12-01T05:00:00Z' : undefined, ...extra })

test('работа по зубам: этапы одного зуба вместе, сделанное отдельно, без зуба — пропуск', () => {
  const work = toothWork([step(1, 46, 'Лечение каналов'), step(2, 46, 'Коронка'), step(3, 45, 'Пломба', true), step(4, undefined, 'Профчистка'),
    step(5, 36, 'Лечение', false, { serviceTypeId: 7 })], (id) => (id === 7 ? { name: 'Имплантация' } : undefined))
  expect(work.get(46)).toEqual({ plan: ['ENDO', 'CROWN'], done: [] })
  expect(work.get(45)).toEqual({ plan: [], done: ['FILLING'] })
  expect(work.get(36)).toEqual({ plan: ['IMPLANT'], done: [] })
  expect(work.size).toBe(3)
})

test('каким станет зуб: каналы + коронка, имплант вместо отсутствующего, удаление, сделанная пломба', () => {
  expect(afterPlan('CARIES', null, { plan: ['ENDO', 'CROWN'], done: [] })).toEqual({ state: 'CROWN', endo: 'CANALS_FILLED', parts: ['crown', 'endo'], done: false })
  expect(afterPlan('MISSING', null, { plan: ['IMPLANT'], done: [] })).toMatchObject({ state: 'IMPLANT', parts: ['implant'] })
  expect(afterPlan('HEALTHY', null, { plan: ['EXTRACTION'], done: [] })).toMatchObject({ state: 'HEALTHY', parts: ['extract'] })
  expect(afterPlan('HEALTHY', null, { plan: [], done: ['EXTRACTION'] })).toMatchObject({ state: 'MISSING', parts: [], done: true })
  expect(afterPlan('CARIES', null, { plan: [], done: ['FILLING'] })).toMatchObject({ state: 'FILLING', parts: [], done: true })
  expect(afterPlan('HEALTHY', null, { plan: ['OTHER'], done: [] })).toMatchObject({ parts: ['other'] })
})

test('рисунок зуба по плану: имплант винтом, коронка и каналы красным; сделанное — обычными цветами и ✓', () => {
  const { container: implant } = render(<ToothGlyph number={36} state="MISSING" work={{ plan: ['IMPLANT'], done: [] }} />)
  const g1 = implant.querySelector('svg.tooth-glyph')!
  expect(g1).toHaveAttribute('data-state', 'IMPLANT')
  expect(g1).toHaveAttribute('data-plan', 'implant')
  expect(g1.querySelector('[data-part=implant]')).not.toBeNull()

  const { container: crown } = render(<ToothGlyph number={46} state="CARIES" work={{ plan: ['ENDO', 'CROWN'], done: [] }} />)
  const g2 = crown.querySelector('svg.tooth-glyph')!
  expect(g2).toHaveAttribute('data-plan', 'crown endo')
  expect(g2.querySelector('[data-part=crown-cap]')).not.toBeNull()
  expect(g2.querySelector('[data-part=canals-filled]')).not.toBeNull()
  expect(g2.querySelector('[data-part=done]')).toBeNull()

  const { container: extract } = render(<ToothGlyph number={38} work={{ plan: ['EXTRACTION'], done: [] }} />)
  expect(extract.querySelector('[data-part=plan-extract]')).not.toBeNull()

  const { container: done } = render(<ToothGlyph number={45} state="CARIES" work={{ plan: [], done: ['FILLING'] }} />)
  const g4 = done.querySelector('svg.tooth-glyph')!
  expect(g4).toHaveAttribute('data-state', 'FILLING')
  expect(g4).not.toHaveAttribute('data-plan')
  expect(g4.querySelector('[data-part=filling]')).not.toBeNull()
  expect(g4.querySelector('[data-part=done]')).not.toBeNull()
})

test('легенда: только виды работы из плана и «сделано», если что-то сделано; пустой план — без легенды', () => {
  const { container, rerender } = render(<PlanWorkLegend work={new Map([[46, { plan: ['ENDO', 'CROWN'], done: [] }], [36, { plan: ['IMPLANT'], done: [] }]])} />)
  const keys = () => [...container.querySelectorAll('.plan-work-key')].map((k) => k.textContent)
  expect(keys()).toEqual(['Каналы', 'Коронка', 'Имплант'])
  rerender(<PlanWorkLegend work={new Map([[45, { plan: [], done: ['FILLING'] }], [38, { plan: ['EXTRACTION'], done: [] }]])} />)
  expect(keys()).toEqual(['Удаление', 'сделано'])
  rerender(<PlanWorkLegend work={new Map()} />)
  expect(container.querySelector('.plan-work-legend')).toBeNull()
})

// План лечения в медкарте (2026-12-10, владелец: «зубы в плане не такие, как на листе»): выбор зубов над этапами рисует
// работу так же — красным, с легендой «По плану:», не теряя выбора, числа этапов и выбора нескольких. Пациент вымышленный
const PATIENT: Schemas['PatientView'] = { id: 7, fullName: 'Вымышленный Эмир', birthDate: '1990-04-12', telegram: false }
const PLAN_STEPS: Step[] = [step(1, 46, 'Лечение каналов'), step(2, 46, 'Коронка'), step(3, 36, 'Лечение', false, { serviceTypeId: 9 }),
  step(4, 45, 'Пломба', true)]

function picker(view: 'rows' | 'arch', picked: number[] = []) {
  resetTeethViewForTest(view)
  server.use(
    http.get('*/api/patients/7/teeth', () => HttpResponse.json([{ number: 46, state: 'CARIES' }, { number: 36, state: 'MISSING' }, { number: 45, state: 'CARIES' }])),
    http.get('*/api/service-types', () => HttpResponse.json([{ id: 9, name: 'Имплантация', active: true }])),
  )
  const picks: number[][] = []
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <PlanTeethPicker patient={PATIENT} steps={PLAN_STEPS} picked={picked} onPick={(p) => picks.push(p)} onWhat={() => {}}
      onGeneral={() => {}} onTemplate={() => {}} readOnly={false} />
  </QueryClientProvider>)
  return picks
}

test('план лечения, «Ряды»: зубы нарисованы по лечению, число этапов и выбор на месте, легенда «По плану:»', async () => {
  const picks = picker('rows', [16])
  const t46 = await screen.findByRole('button', { name: /^Зуб 46:/ })
  expect(t46.querySelector('svg.tooth-glyph')).toHaveAttribute('data-plan', 'crown endo')
  expect(t46).toHaveClass('planned')
  expect(t46.querySelector('.tooth-plan-count')).toHaveTextContent('2')
  // Услуга из прайса: «Лечение» по услуге «Имплантация» — винт
  expect(await screen.findByRole('button', { name: /^Зуб 36:/ })).toSatisfy((b: HTMLElement) =>
    b.querySelector('svg.tooth-glyph')?.getAttribute('data-plan') === 'implant')
  // Сделанное — обычным цветом и ✓
  const t45 = screen.getByRole('button', { name: /^Зуб 45:/ })
  expect(t45.querySelector('svg.tooth-glyph')).not.toHaveAttribute('data-plan')
  expect(t45.querySelector('[data-part=done]')).not.toBeNull()
  expect(screen.getByTestId('plan-work-legend')).toHaveTextContent('По плану:КаналыКоронкаИмплантсделано')
  // Выбор нескольких — как раньше
  expect(screen.getByRole('button', { name: /^Зуб 16:/ })).toHaveAttribute('aria-pressed', 'true')
  screen.getByRole('button', { name: /^Зуб 46:/ }).click()
  expect(picks.at(-1)).toEqual([16, 46])
})

test('план лечения, «Дуга»: тот же рисунок по лечению и номер этапов на зубе', async () => {
  picker('arch')
  await screen.findByRole('button', { name: /^Нижняя$/ }).then((b) => b.click())
  const t46 = await screen.findByRole('button', { name: /^Зуб 46:/ })
  expect(t46.querySelector('.arch-glyph')).toHaveAttribute('data-plan', 'crown endo')
  expect(t46.querySelector('.arch-count-badge')).toHaveTextContent('2')
  expect(screen.getByRole('button', { name: /^Зуб 36:/ }).querySelector('.arch-glyph')).toHaveAttribute('data-plan', 'implant')
})

test('подсказка состояния зуба по работе: каналы — «Лечится», периодонтит — тоже каналы', () => {
  expect(suggestedState(undefined)).toBeNull()
  expect(suggestedState([])).toBeNull()
  expect(suggestedState([planKind({ title: 'Лечение периодонтита' })])).toBe('TREATING')
  expect(suggestedState(['ENDO', 'CROWN'])).toBe('TREATING')
  expect(suggestedState(['CROWN', 'FILLING'])).toBe('CROWN')
  expect(suggestedState(['FILLING'])).toBe('FILLING')
  expect(suggestedState(['IMPLANT', 'ENDO'])).toBe('IMPLANT')
  expect(suggestedState(['EXTRACTION', 'CROWN'])).toBe('MISSING')
  expect(suggestedState(['BRIDGE'])).toBeNull()
  expect(suggestedState(['OTHER'])).toBeNull()
})
