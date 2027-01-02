import { labOrder, labPrice } from '../../test/lab'
import type { Own } from './labData'
import { counted, emptyLine, likeLines, totalOf, wasLines, workDraft, type Line } from './labLines'

/** Работы в форме заказа: сколько единиц, почём и что уйдёт серверу. */
const own = (over: Partial<Own> = {}): Own => ({ labName: 'Проба-Лаб', clients: [], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [],
  prices: [labPrice('Коронка', 6000), labPrice('Бюгель', 15000, undefined, undefined, { per: 'JAW' }), labPrice('Мост под ключ', 30000, undefined, undefined, { per: 'WORK' })], ...over })
const line = (over: Partial<Line>): Line => ({ ...emptyLine(0), ...over })
const sum = (l: Partial<Line>, lab = own()) => { const c = counted(lab, 3, line(l)); return [c.units, c.each, c.som] }

test('Количество — по зубам, челюстям или одно за всю работу; своё важнее', () => {
  expect(sum({ work: 'коронка', teeth: '36, 46' })).toEqual([2, 6000, 12000])
  expect(sum({ work: 'Бюгель', teeth: 'обе челюсти' })).toEqual([2, 15000, 30000])
  expect(sum({ work: 'Мост под ключ', teeth: '35, 36, 37' })).toEqual([1, 30000, 30000])
  expect(sum({ work: 'Коронка', teeth: '36, 46', units: '1', som: '10000' })).toEqual([1, 10000, 10000])
  // Стёрли, чтобы вписать другое, — пока считаем по зубам; цену стёрли — её ещё не назвали
  expect(sum({ work: 'Коронка', teeth: '36, 46', units: '', som: '' })).toEqual([2, null, null])
  expect(sum({ work: 'Капа' })).toEqual([1, null, null])
})

test('Итог — из работ с ценой; ни одной цены — суммы нет', () => {
  expect(totalOf([{ som: 12000 }, { som: null }, { som: 8000 }])).toBe(20000)
  expect(totalOf([{ som: null }])).toBeNull()
})

test('Правка: количество по зубам остаётся живым, своё — как вписали; серверу уходит, какой работа была', () => {
  const o = labOrder({ works: [{ work: 'Коронка', teeth: '36, 46', units: 2, unitSom: 5500 }, { work: 'Капа', units: 3 }] })
  const [crown, guard] = wasLines(own(), o)
  expect(crown).toMatchObject({ line: 0, units: null, som: '5500' })
  expect(guard).toMatchObject({ line: 1, units: '3', som: '' })
  const more = { ...crown!, teeth: '36, 46, 47' }
  expect(workDraft(more, counted(own(), 3, more))).toEqual({ line: 0, work: 'Коронка', teeth: '36, 46, 47', shade: undefined, units: 3, unitSom: 5500 })
})

test('Зубы вписали руками без запятых — в заказ уходит «11, 12»; слова и диапазоны остаются, как написаны', () => {
  const sent = (teeth: string) => { const l = { ...wasLines(own(), labOrder({ works: [{ work: 'Коронка', teeth: '36', units: 1, unitSom: 5500 }] }))[0]!, teeth }; return workDraft(l, counted(own(), 3, l)).teeth }
  expect(sent('11 12')).toBe('11, 12')
  expect(sent(' 11,12;21. ')).toBe('11, 12, 21')
  expect(sent('36, 46')).toBe('36, 46')
  expect(sent('с 13 по 23')).toBe('с 13 по 23')
  expect(sent('36-37')).toBe('36-37')
  expect(sent('верх')).toBe('верх')
  expect(sent('11 99')).toBe('11 99')
  expect(sent('36')).toBe('36')
  expect(sent('  ')).toBeUndefined()
})

test('Старый заказ без расшифровки: сумма делится на зубы — это их цена, не делится — одна работа за эти деньги', () => {
  const was = (priceSom?: number) => wasLines(own(), labOrder({ teeth: '36, 46', priceSom }))[0]
  expect(was(12000)).toMatchObject({ units: null, som: '6000' })
  expect(was(12001)).toMatchObject({ units: '1', som: '12001' })
  expect(was()).toMatchObject({ units: null, som: '' })
})

test('Повторить заказ: те же работы и цвет, без зубов и прежней цены', () => {
  expect(likeLines(labOrder({ works: [{ work: 'Коронка', teeth: '36', shade: 'A2', units: 1, unitSom: 1 }, { work: 'Винир', teeth: '11' }] })))
    .toEqual([{ ...emptyLine(0), work: 'Коронка', shade: 'A2' }, { ...emptyLine(1), work: 'Винир' }])
})
