import { daysOf, materialOf, pricesFor, totalOf } from './labPriceList'
import type { WorkDraft } from './workDraft'

/** Прайс лаборатории в наряде клиники: что подходит к виду работы, материал, сумма и срок. */
const prices = [
  { name: 'Коронка циркониевая', priceSom: 9000, days: 5 }, { name: 'Коронка E-max', priceSom: 11000, days: 6 }, { name: 'Винир E-max', priceSom: 12000, days: 7 },
  { name: 'Мост металлокерамический', priceSom: 5500 }, { name: 'Хирургический шаблон', priceSom: 6000, days: 3 },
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
  expect(totalOf([work({ priced: { name: 'Коронка' } })])).toBeNull()
  expect(daysOf([work({ priced: zirconia }), work({ priced: emax })])).toBe(6)
  expect(daysOf([work({ priced: bridge }), work({})])).toBeNull()
})
