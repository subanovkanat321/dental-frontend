import { render } from '@testing-library/react'

import type { Schemas } from '../api/client'
import { afterPlan, planKind, toothWork } from './planKinds'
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
