import { act, render, screen, within } from '@testing-library/react'

import type { PlanTooth } from '../medical/PlanFormula'
import { toothWork } from '../medical/planKinds'
import { setTeethStatusForTest, toothArt } from '../medical/toothSprites'
import { translator } from '../patient/i18n'
import { PlanPanoChart } from './PlanPanoChart'

type Step = { tooth: number; title: string; doneAt?: string }

const chart = (teeth: PlanTooth[], steps: Step[], dentition: 'PERMANENT' | 'PRIMARY' = 'PERMANENT') =>
  render(<PlanPanoChart dentition={dentition} teeth={teeth} work={toothWork(steps)} t={translator('ru')} />)

/** Место зуба в ряду: середина коронки и единица рисунка в % ширины — из стиля. */
function placeOf(jaw: HTMLElement, n: number) {
  const box = within(jaw).getByLabelText(new RegExp(`^${n}( |$)`)).querySelector<HTMLElement>('.pano-tooth')!
  const unit = parseFloat(box.style.width) / 40
  return { x: parseFloat(box.style.left) + 20 * unit, unit }
}

const tooth = (n: number) => screen.getByLabelText(new RegExp(`^${n}( |$)`)).querySelector('.tooth-glyph')!

afterEach(() => act(() => setTeethStatusForTest('loading')))

test('у каждого места в ряду свой зуб: нижние резцы уже верхних, моляры шире; у молочных 4 и 5 — моляры', () => {
  const half = (n: number) => toothArt(n).hw * toothArt(n).scale
  expect(new Set([11, 12, 13, 14, 15, 16, 17, 18, 31, 32, 33, 34, 35, 36, 37, 38].map((n) => toothArt(n).url)).size).toBe(16)
  expect(half(31) / half(11)).toBeLessThan(0.7)
  expect(half(36)).toBeGreaterThan(half(35) * 1.4)
  expect(toothArt(11).url).toBe(toothArt(21).url)
  expect([54, 55, 84, 85].map((n) => toothArt(n).shape)).toEqual(['u6', 'u6', 'l6', 'l6'])
  expect(half(51)).toBeLessThan(half(11))
})

test('зубы стоят вплотную и не налезают друг на друга, оба ряда — одной ширины и в одном масштабе', () => {
  chart([], [])
  const rows = [
    { jaw: screen.getByRole('group', { name: 'Верхняя челюсть' }), numbers: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28] },
    { jaw: screen.getByRole('group', { name: 'Нижняя челюсть' }), numbers: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] },
  ].map(({ jaw, numbers }) => numbers.map((n) => ({ half: toothArt(n).hw, ...placeOf(jaw, n) })))
  for (const row of rows) {
    row.slice(1).forEach((t, i) => {
      const gap = (t.x - row[i]!.x) / t.unit - t.half - row[i]!.half
      expect(gap).toBeGreaterThan(-0.01)
      expect(gap).toBeLessThan(1.01)
    })
    // Середина ряда — между центральными резцами
    expect((row[7]!.x + row[8]!.x) / 2).toBeCloseTo(50, 1)
  }
  expect(rows[0]![0]!.unit).toBe(rows[1]![0]!.unit)
  const wide = (row: (typeof rows)[number]) => row[15]!.x + row[15]!.half * row[15]!.unit - row[0]!.x + row[0]!.half * row[0]!.unit
  expect(Math.abs(wide(rows[0]!) - wide(rows[1]!))).toBeLessThan(2)
})

test('номер зуба плана — плашкой цвета работы, двух работ — пополам; без плана и у сделанного — просто номер', () => {
  chart([{ number: 16, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 24, state: 'FILLING' }] as PlanTooth[], [
    { tooth: 16, title: 'Лечение каналов' }, { tooth: 16, title: 'Коронка' }, { tooth: 46, title: 'Имплант' }, { tooth: 36, title: 'Пломба', doneAt: '2026-11-01' },
  ])
  const place = (n: number) => screen.getByLabelText(new RegExp(`^${n}( |$)`))
  const plate = (n: number) => place(n).querySelector<HTMLElement>('.pano-num')!.style.background
  // Диктору — и что с зубом сейчас, и что сделаем
  expect(place(16)).toHaveAccessibleName('16 · кариес · Каналы · Коронка')
  expect(place(46)).toHaveAccessibleName('46 · нет зуба · Имплант')
  expect(plate(16)).toMatch(/--kind-endo.*--kind-crown/)
  expect(plate(46)).toBe('var(--kind-implant)')
  expect(place(16)).toHaveClass('planned')
  for (const n of [24, 26, 36]) {
    expect(plate(n)).toBe('')
    expect(place(n)).not.toHaveClass('planned')
  }
})

test('зуб рисуем «каким станет»: каналы, коронка, имплант, удаление, сделанное — с галочкой', () => {
  chart([{ number: 36, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 25, state: 'MISSING' }, { number: 18, state: 'MISSING' }, { number: 27, state: 'CARIES', surfaces: ['O'] }] as PlanTooth[], [
    { tooth: 16, title: 'Лечение каналов' }, { tooth: 16, title: 'Коронка' }, { tooth: 46, title: 'Имплант' }, { tooth: 38, title: 'Удаление зуба' },
    { tooth: 25, title: 'Мост' }, { tooth: 36, title: 'Пломба', doneAt: '2026-11-01' },
  ])
  const part = (n: number, name: string) => tooth(n).querySelector(`[data-part=${name}]`)
  expect(part(16, 'canals-filled')).not.toBeNull()
  expect(part(16, 'crown-cap')).not.toBeNull()
  expect(tooth(16)).toHaveAttribute('data-plan', 'crown endo')
  expect(part(46, 'implant')).not.toBeNull()
  expect(part(38, 'plan-extract')).not.toBeNull()
  // Мост на месте удалённого зуба — только коронка, без корня; пустое место — пунктир
  expect(part(25, 'tooth')).toHaveAttribute('clip-path')
  expect(part(16, 'tooth')).not.toHaveAttribute('clip-path')
  expect(part(18, 'missing')).not.toBeNull()
  expect(part(36, 'filling')).not.toBeNull()
  expect(part(36, 'done')).not.toBeNull()
  expect(tooth(36)).not.toHaveAttribute('data-plan')
  expect(part(27, 'surfaces')).not.toBeNull()
  expect(part(27, 'caries')).toBeNull()
})

test('картинки ряда не загрузились — рисуем схемой, лист остаётся целым', () => {
  chart([{ number: 16, state: 'CARIES' }] as PlanTooth[], [{ tooth: 16, title: 'Пломба' }], 'PERMANENT')
  expect(tooth(16)).toHaveClass('real')
  act(() => setTeethStatusForTest('failed'))
  expect(tooth(16)).not.toHaveClass('real')
    expect(document.querySelectorAll('.pano-tooth .tooth-glyph')).toHaveLength(32)
})

test('молочный прикус: 20 зубов, места не выходят за рамку', () => {
  chart([], [], 'PRIMARY')
  const places = document.querySelectorAll<HTMLElement>('.pano-tooth')
  expect(places).toHaveLength(20)
  places.forEach((p) => {
    expect(parseFloat(p.style.left)).toBeGreaterThan(0)
    expect(parseFloat(p.style.left) + parseFloat(p.style.width)).toBeLessThan(100)
  })
})
