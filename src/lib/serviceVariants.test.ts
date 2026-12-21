import { expect, test } from 'vitest'

import { collapseVariants } from './serviceVariants'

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

test('подсказка руководителю: какие услуги прайса — варианты одной', async () => {
  const { variantGroups } = await import('./serviceVariants')
  expect(variantGroups([s(1, 'Лечение каналов (1)', 1), s(2, 'Лечение каналов (2)', 2), s(3, 'Осмотр', 0), s(4, 'Брекеты (металл)', 5)]))
    .toEqual([{ base: 'Лечение каналов', count: 2 }])
  expect(variantGroups([s(1, 'Осмотр', 0)])).toEqual([])
})
