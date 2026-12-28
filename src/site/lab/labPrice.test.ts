import type { Own } from './labData'
import { labOrder, labPrice } from '../../test/lab'
import { priceRow, unitPrices } from './labPrice'

/** Какую цену подставить в новый заказ: из прайса или прошлую этой клинике. */
const own = (over: Partial<Own>): Own => ({ labName: 'Проба-Лаб', clients: [], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [], prices: [], ...over })
const before = '2026-11-01T06:00:00Z', after = '2026-11-20T06:00:00Z'

test('Работа прайса находится без оглядки на регистр и пробелы', () => {
  const lab = own({ prices: [labPrice('Коронка циркониевая', 9000, 5)] })
  expect(priceRow(lab, ' коронка Циркониевая ')?.days).toBe(5)
  expect(priceRow(lab, 'Коронка')).toBeUndefined()
})

test('Есть только прайс или только прошлый заказ — одна цена; ни того ни другого — пусто', () => {
  expect(unitPrices(own({ prices: [labPrice('Коронка', 9000)] }), 3, 'Коронка')).toEqual([{ from: 'price', each: 9000 }])
  // Прошлый мост из двух единиц за 14 000 — единица 7 000
  expect(unitPrices(own({ orders: [labOrder({ work: 'Мост', teeth: '35, 36', priceSom: 14000 })] }), 3, 'мост')).toEqual([{ from: 'client', each: 7000 }])
  expect(unitPrices(own({ prices: [labPrice('Коронка')] }), 3, 'Коронка')).toEqual([])
})

test('Прошлая цена — из расшифровки заказа: у каждой работы своя; без цены — смотрим заказ раньше', () => {
  const crowns = { work: 'Коронка', teeth: '36, 46', units: 2, unitSom: 6000 }
  const lab = own({ orders: [labOrder({ id: 9, works: [crowns, { work: 'Винир', units: 1, unitSom: 8000 }], priceSom: 20000 }), labOrder({ id: 10, works: [{ work: 'Винир', units: 1 }], priceSom: undefined })] })
  expect(unitPrices(lab, 3, 'Коронка')).toEqual([{ from: 'client', each: 6000 }])
  expect(unitPrices(lab, 3, 'винир')).toEqual([{ from: 'client', each: 8000 }])
})

test('Прайс и прошлая цена расходятся: первой — названная позже; чужая клиника не считается', () => {
  const lab = (since: string) => own({ prices: [labPrice('Коронка', 9000, 5, since)], orders: [labOrder({ priceSom: 6000, createdAt: '2026-11-10T05:00:00Z' })] })
  expect(unitPrices(lab(before), 3, 'Коронка').map((p) => p.from)).toEqual(['client', 'price'])
  expect(unitPrices(lab(after), 3, 'Коронка').map((p) => p.from)).toEqual(['price', 'client'])
  expect(unitPrices(lab(before), 4, 'Коронка')).toEqual([{ from: 'price', each: 9000 }])
  // Совпали — второй кнопки не нужно
  expect(unitPrices({ ...lab(before), orders: [labOrder({ priceSom: 9000 })] }, 3, 'Коронка')).toEqual([{ from: 'price', each: 9000 }])
})
