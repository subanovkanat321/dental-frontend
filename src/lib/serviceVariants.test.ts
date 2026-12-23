import { expect, test } from 'vitest'

import { collapseVariants, countVariants, looseLabel, looseVariants, priceRows } from './serviceVariants'

const s = (id: number, name: string, priceSom: number | null, durationMinutes = 60) => ({ id, name, priceSom, durationMinutes })

test('«Лечение каналов (1)…(4)» — одна строка: простейший вариант, название без числа, порядок сохранён', () => {
  const { list, variantsOf } = collapseVariants([
    s(1, 'Чистка', 1500),
    s(2, 'Лечение каналов (1)', 2000), s(3, 'Лечение каналов (2)', 4000), s(4, 'Лечение каналов( 3)', 6000), s(5, 'Лечение каналов (4)', 8000, 90),
    s(6, 'Лечение кариеса', 4000),
    s(7, 'Перелечивание каналов (1)', 2000), s(8, 'перелечивание каналов (2)', 4000),
  ])
  expect(list.map((x) => [x.id, x.name, x.priceSom])).toEqual([
    [1, 'Чистка', 1500], [2, 'Лечение каналов', 2000], [6, 'Лечение кариеса', 4000], [7, 'Перелечивание каналов', 2000],
  ])
  expect(variantsOf(4).map((x) => x.id)).toEqual([2, 3, 4, 5])
  expect(variantsOf(6).map((x) => x.id)).toEqual([6])
})

test('одна услуга с числом в скобках или без — не трогаем', () => {
  const items = [s(1, 'Брекеты (металл)', 50000), s(2, 'Лечение каналов (1)', 2000), s(3, 'Осмотр', null)]
  expect(collapseVariants(items).list.map((x) => x.name)).toEqual(['Брекеты (металл)', 'Лечение каналов (1)', 'Осмотр'])
})

test('цены нет у части вариантов: берём тот, у которого цена есть', () => {
  const { list } = collapseVariants([s(1, 'Протез (1)', null), s(2, 'Протез (2)', 9000)])
  expect(list).toEqual([{ id: 2, name: 'Протез', priceSom: 9000, durationMinutes: 60 }])
})

test('прайс руководителю: что собрать в одну услугу и как подписать', () => {
  const loose = looseVariants([s(1, 'Лечение каналов (1)', 1), s(2, 'Лечение каналов (2)', 2), s(3, 'Осмотр', 0), s(4, 'Брекеты (металл)', 5)])
  expect(loose.map((g) => [g.base, g.items.map((x) => x.id)])).toEqual([['Лечение каналов', [1, 2]]])
  expect(looseVariants([s(1, 'Осмотр', 0)])).toEqual([])
  // Перелечивание — своя услуга со своими каналами, даже если строки заведены с разной буквы
  const again = looseVariants([s(1, 'Лечение каналов (1)', 1), s(5, 'перелечивание каналов (1)', 3), s(2, 'Лечение каналов (2)', 2), s(6, 'Перелечивание каналов( 2)', 4)])
  expect(again.map((g) => [g.base, g.items.map((x) => looseLabel(x.name))])).toEqual([['Лечение каналов', ['1 канал', '2 канала']], ['Перелечивание каналов', ['1 канал', '2 канала']]])
  expect(['Лечение каналов (1)', 'Лечение каналов( 3)', 'Протез (2)', 'Осмотр'].map(looseLabel)).toEqual(['1 канал', '3 канала', '2', ''])
})

test('заданные руководителем варианты: одна строка прайса от дешёвого, пациенту — тоже одной', () => {
  const v = (id: number, variant: string, price: number) => ({ ...s(id, `Удаление (${variant})`, price), variantOf: 'Удаление' })
  const items = [v(1, 'сложное', 5000), s(2, 'Осмотр', 0), v(3, 'простое', 2000)]
  expect(priceRows(items).map((r) => [r.base, r.variants.map((x) => x.id)])).toEqual([['Удаление', [3, 1]], [null, [2]]])
  expect(looseVariants(items)).toEqual([])
  expect(collapseVariants(items).list.map((x) => [x.id, x.name])).toEqual([[3, 'Удаление'], [2, 'Осмотр']])
})

test('варианты по количеству: по возрастанию числа; сложность и разные слова — нет', () => {
  const v = (...labels: string[]) => labels.map((variant, i) => ({ ...s(i, variant, 1), variant }))
  expect(countVariants(v('3 канала', '1 канал', '5 каналов'))?.map((x) => x.variant)).toEqual(['1 канал', '3 канала', '5 каналов'])
  expect(countVariants(v('простой', 'сложный'))).toBeNull()
  expect(countVariants(v('1 канал', '2 канала', 'повторное'))).toBeNull()
  expect(countVariants(v('1 канал', '1 корень'))).toBeNull()
})
