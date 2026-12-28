import type { LabPrice } from '../lib/labSite'
import { daysOf, materialOf, pricesFor, totalOf } from './labPriceList'
import type { WorkDraft } from './workDraft'

/** Прайс лаборатории в наряде клиники: что подходит к виду работы, материал, сумма и срок. */
const price = (name: string, priceSom?: number, days?: number, per: LabPrice['per'] = 'UNIT'): LabPrice => ({ name, priceSom, days, per })
const prices = [
  price('Коронка циркониевая', 9000, 5), price('Коронка E-max', 11000, 6), price('Винир E-max', 12000, 7), price('Мост металлокерамический', 5500), price('Хирургический шаблон', 6000, 3),
]
const work = (over: Partial<WorkDraft>): WorkDraft => ({ key: 1, kind: 'CROWN', kindNote: '', teeth: '36, 46', shade: '', qty: null, ...over })

test('К виду работы — свои строки прайса; к мосту — и коронки; к «Другому» — что ни на что не похоже', () => {
  const names = (kind: WorkDraft['kind']) => pricesFor(kind, prices).map((p) => p.name)
  expect(names('CROWN')).toEqual(['Коронка циркониевая', 'Коронка E-max'])
  expect(names('BRIDGE')).toEqual(['Коронка циркониевая', 'Коронка E-max', 'Мост металлокерамический'])
  expect(names('OTHER')).toEqual(['Хирургический шаблон'])
  expect(names('SPLINT')).toEqual([])
})

test('Материал — название без слова вида; одно слово — материала нет', () => {
  expect(materialOf('CROWN', 'Коронка циркониевая')).toBe('циркониевая')
  expect(materialOf('CROWN', 'Коронка E-max')).toBe('E-max')
  expect(materialOf('VENEER', 'Винир')).toBe('')
  expect(materialOf('OTHER', 'Хирургический шаблон')).toBe('Хирургический шаблон')
})

test('Сумма — цена на количество по всем работам; хоть одна без цены — не подставляем; срок — самый долгий', () => {
  const [zirconia, emax, , bridge] = prices
  expect(totalOf([work({ priced: zirconia }), work({ key: 2, priced: emax, qty: 1 })])).toBe(29000)
  expect(totalOf([work({ priced: zirconia }), work({ key: 2 })])).toBeNull()
  expect(totalOf([work({ priced: price('Коронка') })])).toBeNull()
  expect(daysOf([work({ priced: zirconia }), work({ priced: emax })])).toBe(6)
  expect(daysOf([work({ priced: bridge }), work({})])).toBeNull()
})

test('Цена «за работу» и «за челюсть» на число зубов не умножается; две капы — две цены', () => {
  expect(totalOf([work({ kind: 'BRIDGE', teeth: '35, 36, 37', priced: price('Мост на балке', 20000, 9, 'WORK') })])).toBe(20000)
  expect(totalOf([work({ kind: 'CROWN', teeth: '16, 26, 36', priced: price('Коронка временная', 3000, 1, 'JAW') })])).toBe(6000)
  expect(totalOf([work({ kind: 'SPLINT', teeth: '', priced: price('Капа', 2500, 2, 'JAW') })])).toBe(2500)
  expect(totalOf([work({ kind: 'SPLINT', teeth: '', qty: 2, priced: price('Капа', 2500, 2, 'WORK') })])).toBe(5000)
})
