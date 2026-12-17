import type { Schemas } from '../api/client'
import { totalsOf } from '../medical/stepDiscount'
import { alikeCards } from './planCards'

type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']

const caries = (id: number, tooth: number, extra: Partial<Step> = {}): Step =>
  ({ id, tooth, title: 'Лечение кариеса', priceSom: 4000, stage: 1, ...extra })
const chart = (teeth: number[], state: Tooth['state'] = 'CARIES') => new Map(teeth.map((n) => [n, { number: n, state } as Tooth]))

test('одинаковые зубы — одна карточка на месте первого зуба, процедуры всех зубов — для суммы', () => {
  const steps = [caries(1, 36), caries(2, 11), caries(3, 26), caries(4, 15), caries(5, 16), { id: 6, title: 'Профчистка', priceSom: 2500, stage: 1 }]
  const cards = alikeCards(steps, chart([11, 15, 16, 26, 36]), true, false)
  expect(cards.map((c) => c.teeth)).toEqual([[11, 15, 16, 26, 36], []])
  expect(cards[0]?.items).toHaveLength(1)
  expect(totalsOf(cards[0]?.all ?? []).pay).toBe(20000)
  // Итог плана тот же: процедуры всех карточек — это все несделанные процедуры
  expect(cards.flatMap((c) => c.all)).toHaveLength(steps.length)
  expect(totalsOf(cards.flatMap((c) => c.all)).pay).toBe(totalsOf(steps).pay)
})

test('хоть что-то иначе — своя карточка: ещё процедура, этап, цена, скидка, каналы, состояние зуба', () => {
  const steps = [
    caries(1, 11), caries(2, 12),
    caries(3, 24), { id: 4, tooth: 24, title: 'Лечение каналов', priceSom: 9000, stage: 1, canals: 2 },
    caries(5, 46, { stage: 2 }),
    caries(6, 47, { priceSom: 3500 }),
    caries(7, 45, { discountSom: 400, netSom: 3600 }),
    caries(8, 34, { title: 'Пломба' }),
    caries(9, 21),
  ]
  const teeth = chart([11, 12, 24, 34, 45, 46, 47])
  teeth.set(21, { number: 21, state: 'FILLING' })
  const cards = alikeCards(steps, teeth, true, true)
  expect(cards.map((c) => c.teeth)).toEqual([[11, 12], [21], [24], [34], [45], [46], [47]])
})

test('без цен (ассистент) и в одном этапе цена и этап не разделяют карточки', () => {
  const steps = [caries(1, 11), caries(2, 12, { priceSom: 3500 })]
  expect(alikeCards(steps, chart([11, 12]), false, false).map((c) => c.teeth)).toEqual([[11, 12]])
  expect(alikeCards(steps, chart([11, 12]), true, false).map((c) => c.teeth)).toEqual([[11], [12]])
})
